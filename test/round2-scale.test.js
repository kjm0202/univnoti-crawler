import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runPipeline, validateSources } from '../src/pipeline.js';

const fixture = (name) => JSON.parse(readFileSync(new URL('./fixtures/' + name + '.json', import.meta.url)));
const channel = (id) => ({ id, label: '공지사항', category: '일반', campus: null });
const postSource = (id, university, host, board, menu) => ({
  id, university_id: university, label: '공지사항', adapter: 'json',
  url: `https://${host}/bbs/ajax/boardList.do`,
  board_url: `https://${host}/bbs/board.do?bsIdx=${board}&menuId=${menu}`,
  allowed_hosts: [host], channels: [channel(id)],
  request: { method: 'POST', encoding: 'form', fields: {
    menuId: menu, bsIdx: board, page: '1', bcIdx: '0',
    searchCondition: 'SUBJECT', searchKeyword: '', categoryAllYn: 'Y',
  } },
});

// This models the database RPC contract, while exercising the real request,
// policy, parser, collection and notification code. PostgreSQL constraints and
// concurrency are covered separately by the database integration suite.
function environment() {
  const tw = postSource('tw_main', '동원대학교', 'www.tw.ac.kr', '8', '933');
  const baewha = postSource('baewha_main', '배화여자대학교', 'www.baewha.ac.kr', '707', '2804');
  const ssc = {
    id: 'ssc_main', university_id: '수원과학대학교', label: '공지사항', adapter: 'json',
    url: 'https://www.ssc.ac.kr/board/templetList/search?page=1&pageSize=10&boardId=SSC_NOTICE&postNo=&searchDiv=&searchWord=',
    board_url: 'https://www.ssc.ac.kr/plaza/sub040701', allowed_hosts: ['www.ssc.ac.kr'],
    channels: [channel('ssc_main')],
  };
  const secondary = {
    id: 'tw_synthetic_board', university_id: tw.university_id, label: '합성 두 번째 게시판', adapter: 'html',
    url: 'https://www.tw.ac.kr/synthetic-public-board', allowed_hosts: tw.allowed_hosts,
    channels: [channel('tw_synthetic_board')],
  };
  const legacy = Array.from({ length: 356 }, (_, index) => {
    const id = 'scale_' + index, host = `scale${index}.ac.kr`;
    return { id, university_id: '합성대학교 ' + index, label: '공지사항', adapter: 'rss',
      url: `https://${host}/rss`, allowed_hosts: [host], channels: [channel(id)] };
  });
  const sources = [...legacy, ssc, tw, secondary, baewha];
  const states = new Map(sources.map(source => [source.id, {
    id: source.id, url: source.url, board_url: source.board_url,
    allowed_hosts: structuredClone(source.allowed_hosts),
    request_config: structuredClone(source.request ?? null),
  }]));
  const sourceByURL = new Map(sources.map(source => [source.url, source]));
  const sourceById = new Map(sources.map(source => [source.id, source]));
  const notices = new Map(), pending = new Map(), messages = [], requests = [], logs = [];
  const data = { tw: fixture('tw_main'), baewha: fixture('baewha_main'), ssc: fixture('ssc_main') };
  const runtime = { limited: false, twVersion: 1, active: 0, peak: 0, activeHosts: new Set() };
  let nextId = 0;
  const db = {
    from(table) {
      assert.equal(table, 'crawl_sources');
      return {
        select(fields) { assert.ok(fields.includes('request_config') && fields.includes('board_url')); return this; },
        eq(key, value) { assert.equal(key, 'active'); assert.equal(value, true); return this; },
        order(key) { assert.equal(key, 'id'); return this; },
        range(start, end) { return { data: [...states.values()].slice(start, end + 1) }; },
      };
    },
    async rpc(name, args) {
      if (name === 'acquire_crawler_lease') return { data: true };
      if (name === 'heartbeat_crawler_lease') return { data: {retry_ms: null} };
      if (name === 'release_crawler_lease') return { data: null };
      if (name === 'pending_notifications') return { data: [...pending.values()].map(record => ({
        notice_id: record.id, title: record.item.title, school_name: record.university,
        board_name: '공지사항', channel_ids: record.item.channel_ids,
      })) };
      if (name === 'finish_notification') {
        assert.equal(args.p_error, null);
        pending.delete(args.p_notice_id);
        return { data: null };
      }
      const state = states.get(args.p_source_id);
      assert.ok(state);
      if (name === 'report_source_failure') {
        state.last_error = args.p_reason;
        state.retry_at = new Date(Date.now() + 120_000).toISOString();
        return { data: null };
      }
      if (name === 'mark_source_unchanged') {
        state.last_checked_at = new Date().toISOString();
        return { data: null };
      }
      assert.equal(name, 'ingest_source');
      const source = sourceById.get(state.id), baseline = !state.last_success_at;
      let created = 0;
      for (const item of args.p_items) {
        assert.deepEqual(Object.keys(item).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
        const key = source.university_id + ':' + item.canonical_key;
        let record = notices.get(key);
        if (record) record.item.channel_ids = [...new Set([...record.item.channel_ids, ...item.channel_ids])];
        else {
          record = { id: ++nextId, university: source.university_id, item: structuredClone(item) };
          notices.set(key, record);
          if (!baseline) { pending.set(record.id, record); created++; }
        }
      }
      Object.assign(state, { last_success_at: new Date().toISOString(), last_checked_at: new Date().toISOString(),
        last_error: null, retry_at: null, etag: args.p_etag, last_modified: args.p_last_modified });
      return { data: created };
    },
    functions: { async invoke(name) { assert.equal(name, 'sync-topics'); return { data: { ok: true, failed: 0 } }; } },
  };
  const fetcher = async (url, options = {}) => {
    const parsed = new URL(url), host = parsed.hostname;
    assert.ok(!runtime.activeHosts.has(host), 'boards on the same school host must be serialized');
    runtime.activeHosts.add(host);
    runtime.peak = Math.max(runtime.peak, ++runtime.active);
    try {
      await new Promise(resolve => setImmediate(resolve));
      if (parsed.pathname === '/robots.txt') return new Response(null, { status: 404 });
      const source = sourceByURL.get(url);
      assert.ok(source, 'the test must never issue an unregistered request');
      const headers = new Headers(options.headers);
      requests.push({ id: source.id, method: options.method ?? 'GET', headers });
      if (source.request) {
        assert.equal(options.method, 'POST');
        const fields = new URLSearchParams(options.body);
        assert.equal(fields.size, Object.keys(source.request.fields).length);
        assert.deepEqual(Object.fromEntries(fields), source.request.fields);
        assert.equal(headers.get('referer'), source.board_url);
        assert.equal(headers.get('origin'), new URL(source.board_url).origin);
        assert.equal(headers.get('x-requested-with'), 'XMLHttpRequest');
        assert.equal(headers.get('cookie'), null);
        assert.equal(headers.get('if-none-match'), null);
        assert.equal(headers.get('if-modified-since'), null);
        if (source.id === tw.id && runtime.limited) return new Response('', { status: 429, headers: { 'Retry-After': '120' } });
      }
      const etag = source.id === secondary.id ? `"tw-${runtime.twVersion}"` : '"baseline"';
      if (!source.request && headers.get('if-none-match') === etag) return new Response(null, { status: 304 });
      let body, contentType;
      if (source.adapter === 'json') {
        body = JSON.stringify(source.id === tw.id ? data.tw : source.id === baewha.id ? data.baewha : data.ssc);
        contentType = 'application/json; charset=utf-8';
      } else if (source.id === secondary.id) {
        const rows = data.tw.resultList.filter(row => row.DEL_YN === 'N' && row.SECRET_YN !== 'Y');
        body = '<html><body><table><thead><tr><th>번호</th><th>제목</th><th>작성일</th></tr></thead><tbody>' +
          rows.map(row => `<tr><td>${row.B_IDX}</td><td><a href="/bbs/boardView.do?bsIdx=8&amp;bIdx=${row.B_IDX}&amp;page=1&amp;menuId=933&amp;bcIdx=0&amp;searchCondition=SUBJECT&amp;searchKeyword=">${row.SUBJECT}</a></td><td>${row.WRITE_DATE2}</td></tr>`).join('') +
          '</tbody></table></body></html>';
        contentType = 'text/html; charset=utf-8';
      } else {
        body = `<rss version="2.0"><channel><item><title>합성 공지</title><link>https://${host}/notice/1</link><pubDate>2026-12-14</pubDate></item></channel></rss>`;
        contentType = 'application/rss+xml; charset=utf-8';
      }
      return new Response(body, { headers: { 'Content-Type': contentType, ETag: etag } });
    } finally { runtime.active--; runtime.activeHosts.delete(host); }
  };
  return { sources, states, notices, pending, messages, requests, logs, data, runtime, tw, baewha, ssc, secondary,
    db, fetcher, messaging: { async sendEach(batch) {
      messages.push(...batch); return { responses: batch.map(() => ({ success: true })) };
    } }, wait: async () => {}, log: entry => logs.push(entry) };
}

test('359 universities mix GET JSON, POST JSON and legacy lists through approval, failure, recovery and deduplication', async () => {
  const env = environment();
  assert.equal(new Set(env.sources.map(source => source.university_id)).size, 359);
  assert.deepEqual(validateSources(env.sources), { sources: 360, channels: 360 });
  const baseline = await runPipeline(env);
  assert.deepEqual(baseline, { checked: 360, queued: 0, sent: 0, failed: 0 }, JSON.stringify(env.logs.filter(entry => entry.reason)));
  assert.equal(env.messages.length, 0);
  assert.ok(env.runtime.peak > 1 && env.runtime.peak <= 6);
  assert.equal(env.states.get(env.tw.id).etag, null, 'POST validators must not be persisted');
  assert.equal(env.states.get(env.ssc.id).etag, '"baseline"');

  // An approved URL is insufficient if the POST board fields changed. A GET
  // endpoint mismatch must likewise stop before either list is contacted.
  env.states.get(env.tw.id).request_config.fields.bsIdx = '9';
  env.states.get(env.ssc.id).url += '&old=1';
  env.requests.length = 0;
  assert.deepEqual(await runPipeline(env), { checked: 358, queued: 0, sent: 0, failed: 2 });
  assert.ok(!env.requests.some(request => [env.tw.id, env.ssc.id].includes(request.id)));
  assert.equal(env.logs.filter(entry => entry.reason === 'source_mismatch').length, 2);
  env.states.get(env.tw.id).request_config = structuredClone(env.tw.request);
  env.states.get(env.ssc.id).url = env.ssc.url;

  env.data.tw.resultList.unshift({ BS_IDX: '8', B_IDX: '7003', SUBJECT: '신규 합성 공지',
    WRITE_DATE2: '2026-12-14', DEL_YN: 'N', SECRET_YN: 'N', REMARK: '저장 금지 합성 본문' });
  env.data.baewha.resultList.unshift({ BS_IDX: '707', B_IDX: '8003', SUBJECT: '별도 학교 신규 합성 공지',
    WRITE_DATE2: '2026-12-14', DEL_YN: 'N', SECRET_YN: 'N' });
  env.runtime.twVersion++;
  env.runtime.limited = true;
  env.requests.length = 0;
  assert.deepEqual(await runPipeline(env), { checked: 358, queued: 1, sent: 1, failed: 1 });
  assert.ok(!env.requests.some(request => request.id === env.secondary.id));
  assert.equal(env.messages[0].topic, 'univ_baewha_main');

  // The failed POST pauses its host, including another board on that host.
  // Other universities still collect and drain their outbox.
  env.runtime.limited = false;
  env.requests.length = 0;
  assert.deepEqual(await runPipeline(env), { checked: 358, queued: 0, sent: 0, failed: 0 });
  assert.ok(!env.requests.some(request => [env.tw.id, env.secondary.id].includes(request.id)));
  env.states.get(env.tw.id).retry_at = null;
  env.states.get(env.tw.id).last_error = null;

  assert.deepEqual(await runPipeline(env), { checked: 360, queued: 1, sent: 1, failed: 0 });
  assert.equal(env.messages[1].condition, "'univ_tw_main' in topics || 'univ_tw_synthetic_board' in topics");
  assert.equal(env.messages[1].topic, undefined);
  assert.deepEqual(await runPipeline(env), { checked: 360, queued: 0, sent: 0, failed: 0 });
  assert.equal(env.messages.length, 2, 'repeated snapshots must not enqueue or send duplicate notices');
  assert.equal(env.pending.size, 0);
  const retained = JSON.stringify([...env.notices.values()]);
  for (const forbidden of ['REMARK', 'MOD_DATE', 'IP_ADDR', '저장 금지 합성 본문', '비공개 합성 글', '삭제된 합성 글']) {
    assert.ok(!retained.includes(forbidden));
  }
});
