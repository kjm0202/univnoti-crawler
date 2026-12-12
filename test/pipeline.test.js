import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../sources.json' with { type: 'json' };
import { buildMessage, collect, deliver, runPipeline } from '../src/pipeline.js';

const rss = readFileSync(new URL('./fixtures/rss.xml', import.meta.url), 'utf8');
const html = readFileSync(new URL('./fixtures/categories.html', import.meta.url), 'utf8');
const gachon = catalog[0],
  ajou = catalog.find((s) => s.id === 'ajou_main');
const sample = {
  notice_id: 8,
  school_name: '대학',
  board_name: '기숙사',
  title: '입사 신청',
  channel_ids: ['gachon_dorm_global'],
  attempt: 0,
};

function mocks(sources = [gachon], pending = []) {
  const events = [],
    logs = [],
    requests = [],
    messages = [];
  const states = sources.map(({ id, url, allowed_hosts }) => ({ id, url, allowed_hosts }));
  const db = {
    from(table) {
      assert.equal(table, 'crawl_sources');
      return {
        select(fields) {
          assert.ok(fields.includes('etag'));
          return this;
        },
        eq(field, value) {
          assert.equal(field, 'active');
          assert.equal(value, true);
          return this;
        },
        order(field) {
          assert.equal(field, 'id');
          return this;
        },
        range(start, end) {
          return { data: states.slice(start, end + 1) };
        },
      };
    },
    async rpc(name, args) {
      events.push([name, args]);
      if (name === 'acquire_crawler_lease') return { data: true };
      if (name === 'pending_notifications') return { data: pending };
      if (name === 'ingest_source') return { data: 0 }; // first baseline
      return { data: null };
    },
    functions: {
      async invoke(name) {
        events.push([name]);
        return { data: { ok: true, processed: 0, failed: 0 } };
      },
    },
  };
  const messaging = {
    async sendEach(batch) {
      messages.push(...batch);
      return { responses: batch.map(() => ({ success: true })) };
    },
  };
  const fetcher = async (url) => {
    requests.push(url);
    return new Response(url === ajou.url ? html : rss, { headers: { ETag: '"ok"' } });
  };
  return {
    sources,
    db,
    fetcher,
    states,
    messaging,
    events,
    logs,
    requests,
    messages,
    wait: async () => {},
    log: (x) => logs.push(x),
  };
}

test('baseline is one metadata-only snapshot per list before sync and outbox drain', async () => {
  const env = mocks();
  const stats = await runPipeline(env);
  assert.deepEqual(stats, { checked: 1, queued: 0, sent: 0, failed: 0 });
  assert.deepEqual(
    env.events.map(([name]) => name),
    [
      'acquire_crawler_lease',
      'ingest_source',
      'sync-topics',
      'pending_notifications',
      'release_crawler_lease',
    ]
  );
  const args = env.events[1][1];
  assert.equal(args.p_source_id, gachon.id);
  assert.equal(args.p_etag, '"ok"');
  assert.equal(args.p_items.length, 2);
  assert.deepEqual(Object.keys(args.p_items[0]).sort(), [
    'canonical_key',
    'channel_ids',
    'original_url',
    'published_at',
    'title',
  ]);
  assert.equal(env.events[0][1].p_owner, env.events.at(-1)[1].p_owner);
  assert.equal(env.messages.length, 0);
});

test('a held lease blocks all requests and delivery; losing topic sync leaves the outbox intact', async () => {
  const locked = mocks();
  locked.db.rpc = async (name) => {
    assert.equal(name, 'acquire_crawler_lease');
    return { data: false };
  };
  assert.equal((await runPipeline(locked)).skipped, true);
  assert.deepEqual(locked.requests, []);
  const env = mocks([gachon], [sample]);
  env.db.functions.invoke = async () => ({ error: new Error('offline') });
  await assert.rejects(runPipeline(env), /topic_sync_failed/);
  assert.equal(env.messages.length, 0);
  assert.equal(env.events.at(-1)[0], 'release_crawler_lease');
});

test('offline proxy stops all campus requests but pending notifications still dispatch', async () => {
  const env = mocks([gachon], [sample]);
  env.fetcher = null;
  const result = await runPipeline(env);
  assert.equal(result.failed, 1);
  assert.equal(result.sent, 1);
  assert.deepEqual(env.requests, []);
  assert.equal(env.messages[0].topic, 'univ_gachon_dorm_global');
  assert.deepEqual(env.messages[0].data, { notice_id: '8' });
  assert.deepEqual(env.events.at(-2), ['finish_notification', { p_notice_id: 8, p_error: null }]);
});

test('a blocked host is not retried or visited again, other schools continue', async () => {
  const env = mocks([gachon, catalog[1], ajou]);
  const original = env.fetcher;
  env.fetcher = async (url) => {
    if (url === gachon.url) {
      env.requests.push(url);
      return new Response('PRIVATE', { status: 403 });
    }
    return original(url);
  };
  const result = await collect(env);
  assert.equal(result.failed, 1);
  assert.equal(result.checked, 1);
  assert.deepEqual(env.requests, [gachon.url, ajou.url]);
  assert.deepEqual(env.events.find(([op]) => op === 'report_source_failure')[1], {
    p_source_id: gachon.id,
    p_reason: 'blocked',
  });
  assert.ok(!JSON.stringify(env.logs).includes('PRIVATE'));
});

test('only approved, due and configuration-matching sources are requested', async () => {
  const env = mocks([gachon, catalog[1], catalog[2], ajou]);
  env.states[0].retry_at = new Date(Date.now() + 60000).toISOString();
  env.states[1].url = 'https://www.gachon.ac.kr/old';
  env.states[2].allowed_hosts = ['another.ac.kr'];
  env.states.pop();
  const stats = await collect(env);
  assert.deepEqual(stats, { failed: 2, checked: 0, queued: 0 });
  assert.deepEqual(env.requests, []);
});

test('304 refreshes health without inserting an empty snapshot', async () => {
  const env = mocks();
  env.states[0].etag = '"prev"';
  env.fetcher = async () => new Response(null, { status: 304 });
  assert.equal((await collect(env)).checked, 1);
  assert.deepEqual(env.events, [['mark_source_unchanged', { p_source_id: gachon.id }]]);
});

test('a slow collection never consumes the time reserved for delivery', async () => {
  const env = mocks([gachon, ajou], [sample]);
  const result = await runPipeline({ ...env, collectUntil: 0 });
  assert.deepEqual(result, { checked: 0, queued: 0, sent: 1, failed: 1 });
  assert.deepEqual(env.requests, []);
  assert.deepEqual(env.logs, [{ reason: 'collection_budget_exhausted' }]);
  assert.equal(env.events.at(-1)[0], 'release_crawler_lease');
});

test('oldest checks take priority and same-host lists run in sequence', async () => {
  const env = mocks(catalog.slice(0, 3));
  env.states[0].last_checked_at = '2026-12-09T11:01:00Z';
  env.states[1].last_checked_at = '2026-12-09T10:30:00Z';
  let active = false;
  const fetcher = env.fetcher;
  env.fetcher = async (url) => {
    assert.equal(active, false);
    active = true;
    const response = await fetcher(url);
    active = false;
    return response;
  };
  const result = await collect(env);
  assert.equal(result.checked, 3);
  assert.deepEqual(env.requests, [catalog[2].url, catalog[1].url, catalog[0].url]);
});

test('rate limited and database failures remain opaque; stage failed lists individually', async () => {
  const env = mocks([gachon, ajou]);
  const rpc = env.db.rpc;
  env.db.rpc = (name, args) =>
    name === 'ingest_source' ? { error: { message: 'PRIVATE SQL' } } : rpc(name, args);
  const original = env.fetcher;
  env.fetcher = (url) => (url === gachon.url ? new Response('PRIVATE', { status: 429 }) : original(url));
  assert.equal((await collect(env)).failed, 2);
  assert.deepEqual(env.events.map(([, args]) => args.p_reason).sort(), ['ingest_failed', 'rate_limited']);
  assert.ok(!JSON.stringify(env.logs).includes('PRIVATE'));
});

test('overlapping campus subscriptions use a single condition and a stable alert ID', () => {
  const both = buildMessage({ ...sample, channel_ids: ['a', 'b', 'a'] });
  assert.equal(both.condition, "'univ_a' in topics || 'univ_b' in topics");
  assert.equal(both.android.notification.tag, both.apns.headers['apns-collapse-id']);
  assert.equal(both.notification.body, sample.title);
  assert.equal(both.apns.headers['apns-push-type'], 'alert');
  assert.throws(() => buildMessage({ ...sample, channel_ids: ['a', 'b', 'c', 'd', 'e', 'f'] }), /bad_target/);
  assert.throws(() => buildMessage({ ...sample, channel_ids: ["c' invalid"] }), /bad_target/);
  const masked = buildMessage({ ...sample, title: '학번 12345678 안내' });
  assert.ok(!JSON.stringify(masked).includes('12345678'));
  const long = buildMessage({ ...sample, title: '💡'.repeat(800) });
  assert.ok(Buffer.byteLength(JSON.stringify(long)) < 2048);
});

test('ack retry never repeats a successful send, individual FCM failures retry through SQL', async () => {
  const env = mocks([gachon], [sample, { ...sample, notice_id: 9 }]);
  const rpc = env.db.rpc;
  let retries = 0;
  env.db.rpc = (name, args) =>
    name === 'finish_notification' && args.p_notice_id === 8 && retries++ === 0
      ? { error: { message: 'interrupted' } }
      : rpc(name, args);
  env.messaging.sendEach = async (msgs) => {
    env.messages.push(...msgs);
    return { responses: [{ success: true }, { success: false, error: { message: 'PRIVATE' } }] };
  };
  assert.deepEqual(await deliver(env), { sent: 1, failed: 1 });
  assert.equal(retries, 2);
  assert.equal(env.messages.length, 2);
  assert.deepEqual(
    env.events
      .slice(1)
      .map(([, x]) => x)
      .sort((a, b) => a.p_notice_id - b.p_notice_id),
    [
      { p_notice_id: 8, p_error: null },
      { p_notice_id: 9, p_error: 'fcm_error' },
    ]
  );
});

test('bad targets and a failed FCM batch are recorded separately', async () => {
  const env = mocks([], [sample, { ...sample, notice_id: 9, channel_ids: [] }]);
  env.messaging.sendEach = async () => {
    throw new Error('PRIVATE');
  };
  assert.deepEqual(await deliver(env), { failed: 2, sent: 0 });
  assert.deepEqual(
    env.events
      .slice(1)
      .map(([, x]) => x.p_error)
      .sort(),
    ['bad_message', 'fcm_error']
  );
});

test('359 synthetic universities with two boards each respect paging, host isolation and worker limits', async () => {
  const sources = Array.from({ length: 359 * 2 }, (_, i) => {
    const school = Math.floor(i / 2);
    const id = 'sample_' + i;
    const host = 'sample' + school + '.ac.kr';
    return {
      id,
      university_id: '학교 ' + school,
      label: '모의 목록',
      url: 'https://' + host + '/list/' + i,
      adapter: 'html',
      allowed_hosts: [host],
      channels: [{ id, label: '모의 공지', category: '일반' }],
    };
  });
  const env = mocks(sources);
  const activeHosts = new Set();
  let peak = 0,
    overlapping = false;
  const body =
    '<table><thead><tr><th>제목</th><th>게시일</th></tr></thead>' +
    '<tbody><tr><td><a href="?id=1">모의 공지</a></td><td>2026.12.11</td></tr></tbody></table>';
  env.fetcher = async (url) => {
    const host = new URL(url).hostname;
    if (activeHosts.has(host)) overlapping = true;
    activeHosts.add(host);
    peak = Math.max(peak, activeHosts.size);
    await new Promise((resolve) => setImmediate(resolve));
    activeHosts.delete(host);
    return new Response(body);
  };
  const result = await runPipeline(env);
  assert.deepEqual(result, { checked: sources.length, failed: 0, queued: 0, sent: 0 });
  assert.equal(peak, 6);
  assert.equal(overlapping, false);
  assert.equal(env.messages.length, 0);
  const ingested = env.events
    .filter(([event]) => event === 'ingest_source')
    .map(([, args]) => args.p_source_id);
  assert.deepEqual(new Set(ingested), new Set(sources.map((s) => s.id)));
});
