import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliver } from '../src/pipeline.js';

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

test('drains 535 eligible notices in three head reads, each with a single receipt', async () => {
  const env = queue(535);
  assert.deepEqual(await deliver(env), { sent: 535, failed: 0 });
  assert.equal(env.reads(), 3);
  assert.deepEqual(env.sent, Array.from({length: 535}, (_, i) => i + 1));
  assert.deepEqual(env.receipts, env.sent);
  assert.equal(env.pending.size, 0);
});

test('stale full page does not repeat a send or loop forever', async () => {
  const env = queue(200, true);
  assert.deepEqual(await deliver(env), { sent: 200, failed: 0, deferred: true });
  assert.equal(env.reads(), 2);
  assert.equal(env.sent.length, 200);
});

test('stops at the soft deadline after recording the entire accepted batch', async () => {
  const env = queue(535);
  assert.deepEqual(await deliver({ ...env, deliverUntil: 1, now: () => env.sent.length }),
    { sent: 25, failed: 0, deferred: true });
  assert.deepEqual(env.receipts, env.sent);
  assert.equal(env.pending.size, 510);
  assert.deepEqual(await deliver(env), { sent: 510, failed: 0 });
  assert.equal(new Set(env.sent).size, 535);
});

test('sustained backlog leaves work for the next lease', async () => {
  const env = queue(2035);
  assert.deepEqual(await deliver(env), { sent: 2000, failed: 0, deferred: true });
  assert.equal(env.pending.size, 35);
});
