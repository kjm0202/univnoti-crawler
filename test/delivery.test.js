import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliver, runPipeline } from '../src/pipeline.js';

function queue(size, stale = false) {
  const pending = new Map(Array.from({ length: size }, (_, n) => [n + 1, {
    notice_id: n + 1, title: '학교 공지', school_name: '대학', board_name: '일반', channel_ids: ['academic'],
  }]));
  const sent = [], receipts = [];
  let reads = 0;
  const db = {
    async rpc(op, args) {
      if (op === 'pending_notifications') {
        reads++;
        return { data: [...pending.values()].slice(0, args.p_limit) };
      }
      assert.equal(op, 'finish_notification');
      receipts.push(args.p_notice_id);
      if (!stale) pending.delete(args.p_notice_id);
      return { data: null };
    },
  };
  const messaging = {
    async sendEach(batch) {
      assert.ok(batch.length <= 25);
      sent.push(...batch.map(message => Number(message.data.notice_id)));
      return { responses: batch.map(() => ({ success: true })) };
    },
  };
  return { db, messaging, sent, receipts, pending, reads: () => reads };
}

test('drains 535 eligible notices in three pages and confirms an empty queue', async () => {
  const env = queue(535);
  assert.deepEqual(await deliver(env), { sent: 535, failed: 0 });
  assert.equal(env.reads(), 4);
  assert.deepEqual(env.sent, Array.from({length: 535}, (_, i) => i + 1));
  assert.deepEqual(env.receipts, env.sent);
  assert.equal(env.pending.size, 0);
});

test('stale full page does not repeat a send or loop forever', async () => {
  const env = queue(200, true);
  await assert.rejects(deliver(env), /delivery_stalled/);
  assert.equal(env.reads(), 2);
  assert.equal(env.sent.length, 200);
});

test('no page cap: all 4,035 receipts are persisted, including the short last page', async () => {
  const env = queue(4035);
  assert.deepEqual(await deliver(env), { sent: 4035, failed: 0 });
  assert.equal(env.pending.size, 0);
  assert.equal(new Set(env.sent).size, 4035);
  assert.deepEqual(env.receipts, env.sent);
  assert.equal(env.reads(), 22);
});

test('a row queued during the last short page is also delivered', async () => {
  const env = queue(1);
  const first = env.pending.get(1);
  const rpc = env.db.rpc;
  env.db.rpc = async (op, args) => {
    const result = await rpc(op, args);
    if (op === 'finish_notification' && args.p_notice_id === 1) env.pending.set(2, {...first,notice_id:2});
    return result;
  };
  assert.deepEqual(await deliver(env), { sent: 2, failed: 0 });
  assert.deepEqual(env.receipts, [1, 2]);
});

function running(size) {
  const env = queue(size);
  const real = env.db.rpc;
  let owner, expires, clock = 0;
  const events = [];
  const tick = ms => { clock += ms; };
  const controls = {
    lost: false, backoff: () => null, events, tick,
    now: () => clock, wait: async ms => tick(ms), log: () => {},
    fetcher: async () => assert.fail('no sources'),
    sources: [],
  };
  env.db.functions = { invoke: async () => ({ data: { ok: true } }) };
  env.db.from = () => ({
    select() { return this; }, eq() { return this; }, order() { return this; },
    range() { return {data:[]}; },
  });
  env.db.rpc = async (op, args) => {
    events.push(op);
    if (op === 'acquire_crawler_lease') {
      owner = args.p_owner;
      expires = clock + 20 * 60_000;
      return {data: true};
    }
    if (op === 'heartbeat_crawler_lease') {
      assert.equal(args.p_owner, owner);
      if (controls.lost || clock >= expires) return {data: null};
      expires = clock + 20 * 60_000;
      return {data: {retry_ms: args.p_check_queue ? controls.backoff() : null}};
    }
    if (op === 'release_crawler_lease') {
      assert.equal(args.p_owner, owner);
      owner = null;
      return {data:null};
    }
    return real(op,args);
  };
  return Object.assign(controls,env);
}

test('a 45-minute delivery run renews its lease without restarting collection', async () => {
  const env = running(225);
  const send = env.messaging.sendEach;
  env.messaging.sendEach = batch => {
    env.tick(5 * 60_000);
    return send(batch);
  };
  const stats = await runPipeline(env);
  assert.deepEqual(stats, { checked: 0, queued: 0, sent: 225, failed: 0 });
  assert.equal(env.now(), 45 * 60_000);
  assert.equal(env.events.filter(op => op === 'acquire_crawler_lease').length, 1);
  assert.ok(env.events.filter(op => op === 'heartbeat_crawler_lease').length >= 9);
  assert.equal(env.events.at(-1), 'release_crawler_lease');
});

test('the action waits for both FCM and the last asynchronous receipt', async () => {
  const env = running(1);
  const accepted = Promise.withResolvers(), entered = Promise.withResolvers();
  const writing = Promise.withResolvers(), stored = Promise.withResolvers();
  const rpc = env.db.rpc;
  env.messaging.sendEach = async () => {
    entered.resolve();
    await accepted.promise;
    return {responses: [{success:true}]};
  };
  env.db.rpc = async (op, args) => {
    if (op === 'finish_notification') {
      writing.resolve();
      await stored.promise;
    }
    return rpc(op,args);
  };
  const result = runPipeline(env);
  await entered.promise;
  assert.ok(!env.events.includes('release_crawler_lease'));
  accepted.resolve();
  await writing.promise;
  assert.ok(!env.events.includes('release_crawler_lease'));
  stored.resolve();
  assert.equal((await result).sent, 1);
  assert.deepEqual(env.events.slice(-4), ['finish_notification','pending_notifications','heartbeat_crawler_lease','release_crawler_lease']);
});

test('transient failure waits through an hour of SQL backoff and retries only the failed ID', async () => {
  const env = running(3);
  const row = env.pending.get(2);
  const errors = [];
  const rpc = env.db.rpc;
  env.db.rpc = (op,args) => {
    if (op === 'finish_notification') errors.push([args.p_notice_id, args.p_error]);
    return rpc(op,args);
  };
  let scheduled = false;
  env.backoff = () => {
    if (scheduled) return null;
    scheduled = true;
    return 60 * 60_000;
  };
  env.wait = async ms => {
    env.tick(ms);
    if (env.now() === 60 * 60_000) env.pending.set(2, { ...row, attempt: 7 });
  };
  const send = env.messaging.sendEach;
  env.messaging.sendEach = async batch => {
    const result = await send(batch);
    if (batch.length === 3) result.responses[1] = {success:false, error:{code:'messaging/server-unavailable'}};
    return result;
  };
  assert.deepEqual(await runPipeline(env), {sent: 3, failed: 0, checked: 0, queued: 0});
  assert.deepEqual(env.sent,[1,2,3,2]);
  assert.deepEqual(errors,[[1,null],[2,'fcm_error'],[3,null],[2,null]]);
  assert.equal(env.now(),60*60_000);
  assert.equal(env.events.at(-1),'release_crawler_lease');
});

test('an expired owner finishes accepted receipts and never starts another send', async () => {
  const env = running(28);
  const send = env.messaging.sendEach;
  env.messaging.sendEach = batch => {
    env.tick(21 * 60_000);
    return send(batch);
  };
  await assert.rejects(runPipeline(env),/crawler_lease_lost/);
  assert.equal(env.sent.length,25);
  assert.deepEqual(env.receipts,env.sent);
  assert.equal(env.events.at(-1),'release_crawler_lease');
});

test('invalid credentials are recorded, with no unbounded retry', async () => {
  const env = running(1);
  const rpc = env.db.rpc;
  let error;
  env.db.rpc = async (op,args) => {
    if (op === 'finish_notification') error = args.p_error;
    return rpc(op,args);
  };
  env.messaging.sendEach = async () => { throw Object.assign(new Error('private'), {code:'app/invalid-credential'}); };
  const result = await runPipeline(env);
  assert.equal(error,'fcm_rejected');
  assert.equal(result.failed,1);
  assert.equal(env.events.at(-1),'release_crawler_lease');
});

test('the heartbeat continues while a single FCM call is still outstanding', async t => {
  t.mock.timers.enable({apis:['setInterval']});
  const env = running(1);
  const started = Promise.withResolvers(), done = Promise.withResolvers();
  env.messaging.sendEach = async () => {
    started.resolve();
    await done.promise;
    return {responses:[{success:true}]};
  };
  const result = runPipeline(env);
  await started.promise;
  try {
    for (let i = 0; i < 8; i++) {
      env.tick(4 * 60_000);
      t.mock.timers.tick(4 * 60_000);
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.equal(env.events.filter(op => op === 'heartbeat_crawler_lease').length,8);
    assert.equal(env.events.includes('release_crawler_lease'),false);
  } finally {
    done.resolve();
  }
  assert.equal((await result).sent,1);
  env.tick(5 * 60_000);
  t.mock.timers.tick(5 * 60_000);
  assert.equal(env.events.at(-1),'release_crawler_lease');
});

test('finish all full topic pages before delivering to the newly ready channel', async () => {
  const env = running(2);
  const pages = [500, 500, 2];
  const sent = env.messaging.sendEach;
  env.db.functions.invoke = async name => {
    assert.equal(name, 'sync-topics');
    const processed = pages.shift();
    assert.ok(processed);
    env.tick(240_000);
    return {data: {ok: true, processed, failed: processed === 2 ? 1 : 0}};
  };
  env.messaging.sendEach = batch => {
    assert.equal(pages.length, 0);
    return sent(batch);
  };
  let counts;
  env.report = result => { counts = result; };
  const stats = await runPipeline(env);
  assert.equal(stats.failed, 1);
  assert.equal(env.sent.length, 2);
  assert.deepEqual(counts, {
    collected: 0, queued: 0, sourceErrors: 0,
    topics: 1002, topicRetries: 1, accepted: 2, rejected: 0,
  });
  assert.equal(env.events.at(-1), 'release_crawler_lease');
});

test('a full topic page followed by a sync failure never sends to a stale audience', async () => {
  const env = running(1);
  let calls = 0;
  env.db.functions.invoke = async () => ++calls === 1
    ? {data: {ok: true, processed: 500, failed: 0}}
    : {error: new Error('private')};
  await assert.rejects(runPipeline(env), /topic_sync_failed/);
  assert.equal(calls, 2);
  assert.equal(env.sent.length, 0);
  assert.equal(env.events.at(-1), 'release_crawler_lease');
});

test('page the topic queue only for valid counts and verify an exact multiple', async () => {
  const env = running(1);
  let calls = 0;
  env.db.functions.invoke = async () => ({data: {ok:true, processed: ++calls === 1 ? 500 : 0}});
  assert.equal((await runPipeline(env)).sent, 1);
  assert.equal(calls, 2);
  for (const invalid of [501, '500', -1, .5]) {
    env.db.functions.invoke = async () => ({data: {ok: true, processed: invalid}});
    await assert.rejects(runPipeline(env), /topic_sync_failed/);
  }
});
