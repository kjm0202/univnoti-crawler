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
    robotsRequests = [],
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
      if (name === 'heartbeat_crawler_lease') return { data: {retry_ms: null} };
      if (name === 'pending_notifications') return { data: [...pending] };
      if (name === 'finish_notification') pending = pending.filter(row => row.notice_id !== args.p_notice_id);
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
    if (new URL(url).pathname === '/robots.txt') {
      robotsRequests.push(url);
      return new Response(null, { status: 404 });
    }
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
    robotsRequests,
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
      'heartbeat_crawler_lease',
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
  assert.deepEqual(env.events.slice(-4), [
    ['finish_notification', { p_notice_id: 8, p_error: null }],
    ['pending_notifications', { p_limit: 200 }],
    ['heartbeat_crawler_lease', { p_owner: env.events[0][1].p_owner, p_check_queue: true }],
    ['release_crawler_lease', { p_owner: env.events[0][1].p_owner }],
  ]);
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
  const fetcher = env.fetcher;
  env.fetcher = async (url) => url === gachon.url ? new Response(null, { status: 304 }) : fetcher(url);
  assert.equal((await collect(env)).checked, 1);
  assert.deepEqual(env.events, [['mark_source_unchanged', { p_source_id: gachon.id }]]);
});

test('a slow collection never consumes the time reserved for delivery', async () => {
  const env = mocks([gachon, ajou], [sample]);
  const result = await runPipeline({ ...env, collectUntil: 0 });
  assert.deepEqual(result, { checked: 0, queued: 0, sent: 1, failed: 1 });
  assert.deepEqual(env.requests, []);
  assert.deepEqual(env.logs, [
    { reason: 'collection_budget_exhausted' },
    { delivery: 'page_recorded', sent: 1, failed: 0 },
  ]);
  assert.equal(env.events.at(-1)[0], 'release_crawler_lease');
});

test('oldest checks take priority and same-host lists run in sequence', async () => {
  const env = mocks(catalog.slice(0, 3));
  env.states[0].last_checked_at = '2026-12-09T11:01:00Z';
  env.states[1].last_checked_at = '2026-12-09T10:30:00Z';
  let active = false;
  const fetcher = env.fetcher;
  env.fetcher = async (url) => {
    if (new URL(url).pathname === '/robots.txt') return fetcher(url);
    assert.equal(active, false);
    active = true;
    const response = await fetcher(url);
    active = false;
    return response;
  };
  const result = await collect(env);
  assert.equal(result.checked, 3);
  assert.deepEqual(env.requests, [catalog[2].url, catalog[1].url, catalog[0].url]);
  assert.equal(env.robotsRequests.length, 0);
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

test('rate-limit backoff applies to other boards on that host across runs', async () => {
  const env = mocks([gachon, catalog[1], ajou]);
  env.states[0].last_error = 'rate_limited';
  env.states[0].retry_at = new Date(Date.now() + 60_000).toISOString();
  const result = await collect(env);
  assert.deepEqual(result, { failed: 0, checked: 1, queued: 0 });
  assert.deepEqual(env.requests, [ajou.url]);
  assert.deepEqual(env.robotsRequests, []);
});

test('robots rules apply to the exact approved URL and keep allowed boards collectable', async () => {
  const second = catalog[1];
  const env = mocks([gachon, second]);
  const original = env.fetcher;
  const delays = [];
  env.wait = async (ms) => delays.push(ms);
  env.fetcher = (url, options) => {
    if (url === new URL('/robots.txt', gachon.url).href) {
      env.robotsRequests.push(url);
      assert.equal(options.redirect, 'manual');
      const listPath = (url) => new URL(url).pathname + new URL(url).search;
      return new Response('User-agent: *\nDisallow: /\nAllow: ' + listPath(second.url) + '$\nCrawl-delay: 2\n');
    }
    return original(url, options);
  };
  assert.deepEqual(await collect({ ...env, respectRobots: true }), { failed: 1, checked: 1, queued: 0 });
  assert.deepEqual(env.requests, [second.url]);
  assert.equal(env.robotsRequests.length, 1);
  assert.equal(env.events[0][1].p_reason, 'robots_disallowed');
  assert.ok(delays[0] > 1000 && delays[0] <= 2000);
});

test('unavailable robots rules and redirects leave school lists untouched', async () => {
  for (const response of [new Response('not a policy'), new Response(null, { status: 302 }),
    new Response(null, { status: 403 }), new Response(null, { status: 503 })]) {
    const env = mocks([gachon, catalog[1]]);
    env.fetcher = (url) => {
      assert.equal(url, new URL('/robots.txt', gachon.url).href);
      env.robotsRequests.push(url);
      return response;
    };
    assert.deepEqual(await collect({ ...env, respectRobots: true }), { failed: 2, checked: 0, queued: 0 });
    assert.equal(env.robotsRequests.length, 1);
    assert.ok(env.events.every(([op, args]) => op === 'report_source_failure' && args.p_reason === 'robots_unavailable'));
  }
});

function paginatedBoard(firstPage, pages = {}, policy = null) {
  const url = 'https://notices.ac.kr/board?section=academic';
  const pageUrl = (page) => url + '&page=' + page;
  const source = {
    id: 'sample_pages',
    university_id: '모의 대학교',
    label: '학사 공지',
    url,
    adapter: 'html',
    allowed_hosts: ['notices.ac.kr'],
    pagination: { container: '.pager', next: 'a[rel=next]', parameter: 'page', first: 1, step: 1 },
    channels: [{ id: 'sample_pages', label: '학사 공지', category: '학사' }],
  };
  const env = mocks([source]);
  env.states[0].last_success_at = '2026-12-11T15:00:00Z';
  env.states[0].etag = '"first-page"';
  env.fetcher = async (requested, options) => {
    if (requested === 'https://notices.ac.kr/robots.txt')
      return policy ? new Response(policy) : new Response(null, { status: 404 });
    env.requests.push(requested);
    assert.equal(options.headers['If-None-Match'], undefined);
    const page = requested === url ? firstPage : pages[Number(new URL(requested).searchParams.get('page'))];
    if (page instanceof Response) return page;
    const [rows, next] = page;
    const table = rows.map(([id, date]) =>
      '<tr><td><a href="/notice/' + id + '">모의 공지 ' + id + '</a></td><td>' + date + '</td></tr>'
    ).join('');
    const link = next ? '<a rel="next" href="' + (typeof next === 'number' ? pageUrl(next) : next) + '">다음</a>' : '';
    return new Response('<table><thead><tr><th>제목</th><th>작성일</th></tr></thead><tbody>' +
      table + '</tbody></table><nav class="pager">' + link + '</nav>');
  };
  return { ...env, pageUrl, respectRobots: policy !== null };
}

test('verified pagination crosses pinned rows and the last successful Seoul day as one snapshot', async () => {
  const env = paginatedBoard([[[1, '2026.10.01'], [2, '2026.12.12']], 2], {
    2: [[[1, '2026.10.01'], [3, '2026.12.12']], 3],
    3: [[[1, '2026.10.01'], [4, '2026.12.11']], 4],
  });
  assert.deepEqual(await collect(env), { failed: 0, checked: 1, queued: 0 });
  assert.deepEqual(env.requests, [env.sources[0].url, env.pageUrl(2), env.pageUrl(3)]);
  const [[op, snapshot]] = env.events;
  assert.equal(op, 'ingest_source');
  assert.equal(snapshot.p_etag, null);
  assert.deepEqual(snapshot.p_items.map(({ title }) => title), [1, 2, 3, 4].map((id) => '모의 공지 ' + id));
});

test('pagination makes no partial snapshot or follow-up request to an unverified route', async () => {
  const rows = [[1, '2026.12.12']];
  for (const [next, pages, policy, reason, count] of [
    ['https://otro.ac.kr/board?section=academic&page=2', {}, null, 'untrusted_url', 1],
    ['/notice/123?page=2', {}, null, 'bad_page_url', 1],
    ['?section=academic&page=2&page=2', {}, null, 'bad_page_url', 1],
    ['?section=academic&page=2&sid=x', {}, null, 'use_public_permanent_url', 1],
    [3, {}, null, 'bad_page_url', 1],
    [2, { 2: [rows, 3] }, null, 'repeated_list_page', 2],
    [2, { 2: new Response(null, { status: 403 }) }, null, 'blocked', 2],
    [2, {}, 'User-agent: *\nDisallow: /*page=2$\n', 'robots_disallowed', 1],
    [2, Object.fromEntries([2, 3, 4, 5].map((i) => [i, [[[i, '2026.12.12']], i + 1]])), null, 'pagination_limit', 5],
  ]) {
    const env = paginatedBoard([rows, next], pages, policy);
    assert.deepEqual(await collect(env), { failed: 1, checked: 0, queued: 0 }, reason);
    assert.deepEqual(env.events.map(([op, args]) => [op, args.p_reason]), [['report_source_failure', reason]]);
    assert.equal(env.requests.length, count);
  }
});

test('a pagination baseline and an explicit final page ingest the first page alone', async () => {
  for (const baseline of [true, false]) {
    const env = paginatedBoard([[[1, '2026.12.12']], baseline ? 2 : null]);
    if (baseline) env.states[0].last_success_at = null;
    assert.deepEqual(await collect(env), { failed: 0, checked: 1, queued: 0 });
    assert.deepEqual(env.requests, [env.sources[0].url]);
    assert.equal(env.events[0][1].p_items.length, 1);
  }
});

test('overlapping campus subscriptions use a single condition and a stable alert ID', () => {
  const now = Date.parse('2026-12-12T00:00:00Z');
  const both = buildMessage({ ...sample, channel_ids: ['a', 'b', 'a'] }, now);
  assert.equal(both.condition, "'univ_a' in topics || 'univ_b' in topics");
  assert.equal(both.android.notification.tag, both.apns.headers['apns-collapse-id']);
  assert.equal(both.notification.body, sample.title);
  assert.equal(both.apns.headers['apns-push-type'], 'alert');
  assert.equal(both.android.ttl, 3_600_000);
  assert.equal(both.apns.headers['apns-expiration'], String(now / 1000 + 3600));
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
      .filter(([op]) => op === 'finish_notification')
      .map(([, x]) => x)
      .sort((a, b) => a.p_notice_id - b.p_notice_id),
    [
      { p_notice_id: 8, p_error: null },
      { p_notice_id: 9, p_error: 'fcm_error' },
    ]
  );
});

test('an exhausted receipt retry still records the rest of the accepted batch before stopping', async () => {
  const pending = Array.from({ length: 30 }, (_, i) => ({ ...sample, notice_id: 100 + i }));
  const env = mocks([], pending);
  const rpc = env.db.rpc;
  const attempts = new Map();
  env.db.rpc = (name, args) => {
    if (name === 'finish_notification') {
      attempts.set(args.p_notice_id, (attempts.get(args.p_notice_id) ?? 0) + 1);
      if (args.p_notice_id === 100) return { error: { message: 'interrupted receipt' } };
    }
    return rpc(name, args);
  };
  await assert.rejects(deliver(env), /ack_failed/);
  assert.equal(env.messages.length, 25);
  assert.equal(attempts.get(100), 3);
  assert.equal(attempts.size, 25);
  const receipts = env.events.filter(([name]) => name === 'finish_notification');
  assert.equal(receipts.length, 24);
  assert.deepEqual(receipts.map(([, args]) => args.p_notice_id).sort((a, b) => a - b),
    Array.from({ length: 24 }, (_, i) => 101 + i));
  assert.ok(receipts.every(([, args]) => args.p_error === null));
  assert.equal(attempts.has(125), false);
});

test('bad targets and a failed FCM batch are recorded separately', async () => {
  const env = mocks([], [sample, { ...sample, notice_id: 9, channel_ids: [] }]);
  env.messaging.sendEach = async () => {
    throw new Error('PRIVATE');
  };
  assert.deepEqual(await deliver(env), { failed: 2, sent: 0 });
  assert.deepEqual(
    env.events
      .filter(([op]) => op === 'finish_notification')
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
    if (new URL(url).pathname === '/robots.txt') return new Response(null, { status: 404 });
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
