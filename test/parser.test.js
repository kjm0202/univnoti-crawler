import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sources from '../sources.json' with { type: 'json' };
import examples from '../examples/notices.json' with { type: 'json' };
import { parseList, parsePage, publicationDate, schoolURL } from '../src/parser.js';
import { readSource } from '../src/fetch.js';
import { validateSources } from '../src/pipeline.js';

const fixture = (name) => readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8');
const source = (id) => sources.find((s) => s.id === id);
const ajou = source('ajou_main'),
  rss = source('gachon_academic');

test('sources, user-facing examples and allowlists agree', () => {
  validateSources(sources);
  for (const item of examples) {
    const school = sources.find((s) => s.channels.some((c) => c.id === item.board_id));
    assert.ok(school);
    assert.ok(schoolURL(school, item.original_url));
    assert.equal(publicationDate(item.published_at), item.published_at);
    assert.deepEqual(Object.keys(item).sort(), ['board_id', 'original_url', 'published_at', 'title']);
  }
  assert.throws(() => validateSources([...sources, ajou]), /bad_source/);
  assert.throws(() => validateSources([ajou, { ...ajou, id: 'different' }]), /bad_channel/);
});

test('dates preserve day precision, handle Korean midnight, and never infer a year', () => {
  assert.equal(publicationDate(null), null);
  assert.equal(publicationDate('08-31'), null);
  assert.equal(publicationDate('2026.1.2'), '2026-01-02');
  assert.equal(publicationDate('2026. 1. 2.'), '2026-01-02');
  assert.equal(publicationDate('2026년 1월 2일'), '2026-01-02');
  assert.equal(publicationDate('2026/02/03 00:10:12'), '2026-02-03');
  assert.equal(publicationDate('2026-12-31T15:00:00Z'), '2027-01-01');
  assert.equal(publicationDate('10 Dec 26 10:00 EST'), '2026-12-11');
  assert.throws(() => publicationDate('31 Feb 2026 16:20:00 GMT'), /bad_date/);
  assert.throws(() => publicationDate('2026-02-29'), /bad_date/);
  assert.throws(() => publicationDate('2026-01-02T45:00:01'), /bad_date/);
});

test('only title, day, source URL and routing keys survive RSS parsing', () => {
  const xml = fixture('rss.xml').replace(
    '</item>',
    '<description>PRIVATE</description><author>PRIVATE</author><enclosure url="PRIVATE"/></item>'
  );
  const items = parseList(rss, xml);
  assert.equal(items.length, 2);
  assert.deepEqual(Object.keys(items[0]).sort(), [
    'canonical_key',
    'channel_ids',
    'original_url',
    'published_at',
    'title',
  ]);
  assert.equal(items[0].title, '시험 장학금 "1차" 신청');
  assert.equal(items[0].published_at, '2026-12-11');
  assert.equal(items[1].published_at, null);
  assert.ok(items[0].original_url.endsWith('?menu=12&page=2'));
  assert.match(items[0].canonical_key, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(items).includes('PRIVATE'));
  for (const malformed of ['<rss>', '<!DOCTYPE rss><rss/>', '<rss><channel/></rss>', '<html>login</html>']) {
    assert.throws(() => parseList(rss, malformed));
  }
});

test('pinned posts do not hide newer rows and duplicate positions map to a single URL', () => {
  const rows = parseList(ajou, fixture('categories.html'));
  assert.deepEqual(
    rows.map((r) => r.channel_ids[0]),
    ['ajou_academic', 'ajou_job', 'ajou_other']
  );
  assert.equal(rows[0].title, '수강 신청');
  assert.equal(rows[1].title, '겨울방학 인턴십');
  for (const dateHeader of ['게시일', '게시일자', '작성일시', '등록일자']) {
    const html = fixture('categories.html').replace('작성일', dateHeader).replace('분류', '구분');
    assert.equal(parseList(ajou, html)[1].published_at, '2026-12-11');
  }
  assert.equal(rows[1].original_url, 'https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=3');
  assert.throws(
    () => parseList(ajou, fixture('categories.html').replace('분류', '삭제')),
    /missing_category/
  );
});

test('title fields exclude mobile authors, dates, view counts and new badges', () => {
  for (const [id, titles] of [
    ['hit_academic', ['모의 학사 공지']],
    ['kau_main', ['모의 일반공지 102', '모의 일반공지 101']],
    ['hannam_main', ['모의 공지']],
  ]) {
    const body = fixture(id + '.html');
    const items = parseList(source(id), body);
    assert.deepEqual(items.map(({ title }) => title), titles);
    assert.ok(items.every(({ published_at }) => /^2026-12-1[12]$/.test(published_at)));
  }
  const hannam = fixture('hannam_main.html').replace('모의 공지<span', 'NEW 모의 공지<span');
  assert.equal(parseList(source('hannam_main'), hannam)[0].title, 'NEW 모의 공지');
});

test('numbered pagination accepts only the next page with the observed fixed query', () => {
  const config = {
    ...ajou,
    url: ajou.url + '?mode=list',
    pagination: { container: '.pages', next: 'a', parameter: 'article.offset', first: 0, step: 10, numbered: true },
  };
  validateSources([config]);
  const pager = '<nav class="pages"><a href="?mode=list&amp;article.offset=10">2</a>' +
    '<a href="?mode=list&amp;article.offset=20">3</a></nav>';
  const html = fixture('categories.html') + pager;
  assert.equal(parsePage(config, html).nextUrl, config.url + '&article.offset=10');
  assert.throws(() => parsePage(config, html.replace(pager, pager.replace('offset=10', 'offset=100'))), /bad_page_url/);
  assert.throws(() => parsePage(config, html.replace('pages', 'another')), /pagination_changed/);
  assert.throws(() => validateSources([{ ...config, pagination: { ...config.pagination, parameter: 'mode' } }]), /bad_pagination/);
});

test('one campus notice can target two topics and common is independently selectable', () => {
  const list = parseList(source('kangwon_main'), fixture('campuses.html'));
  assert.deepEqual(
    list.map((i) => i.channel_ids),
    [['kangwon_chuncheon', 'kangwon_samcheok'], ['kangwon_common']]
  );
  assert.throws(
    () => parseList(source('kangwon_main'), fixture('campuses.html').replace('춘천', '이전')),
    /unknown_campus/
  );
});

test('Chungbuk and Gyeongbuk public list routes strip badges and preserve publication dates', () => {
  const paths = {
    ok_general: '/www/selectBbsNttView.do?key=5164&bbsNo=32&nttNo=123&pageIndex=1',
    postech_main: '/kor/newscenter/notice.do?mode=view&articleNo=123&article.offset=0&articleLimit=10',
    handong_main: '/kor/square/notice/bbs/college/?mode=view&id=123&group=0',
    wise_general: '/article/generalnotice/detail/123',
  };
  for (const [id, path] of Object.entries(paths)) {
    const [item] = parseList(source(id), fixture(id + '.html'));
    assert.equal(item.original_url, new URL(path, source(id).url).href);
    assert.equal(item.published_at, '2026-12-10');
    assert.equal(item.title, id.endsWith('_main') ? '모의 대학공지' : '모의 일반공지');
    assert.deepEqual(item.channel_ids, [id]);
  }
  for (const id of ['handong_main', 'wise_general']) {
    assert.throws(
      () => parseList(source(id), fixture(id + '.html').replace('123', 'script()')),
      /missing_id/
    );
  }
});

test('temporary Java guest sessions cannot leak or create duplicate notices', () => {
  const sourceConfig = source('ok_general');
  const html = fixture('ok_general.html');
  const [item] = parseList(sourceConfig, html);
  for (const suffix of [';jsessionid=ANOTHER.node0', '']) {
    assert.deepEqual(parseList(sourceConfig, html.replace(';jsessionid=MOCK1', suffix)), [item]);
  }
  for (const key of ['token', 'access_token', 'session_id', 'jsessionid', 'auth', 'password', '%73id']) {
    assert.throws(
      () => parseList(sourceConfig, html.replace('?key=', '?' + key + '=')),
      /use_public_permanent_url/
    );
  }
  assert.throws(
    () => validateSources([{ ...sourceConfig, url: sourceConfig.url.replace('?', ';jsessionid=MOCK?') }]),
    /use_public_permanent_url/
  );
});

function table(anchor, meta = '') {
  return (
    '<table><thead><tr><th>분류</th><th>제목</th><th>등록일</th></tr></thead>' +
    '<tbody><tr><td>취업</td><td>' +
    anchor +
    meta +
    '</td><td>2026.12.02</td></tr></tbody></table>'
  );
}

test('script-only university links are reconstructed from fixed routes without executing any JS', () => {
  const cases = [
    ['gnu_main', '<a data-id="123">제목</a>', 'nttSn=123'],
    ['knu_main', `<a onclick="doRead('133', '000', '1', 'row'); return false;">제목</a>`, 'btin.doc_no=133'],
    [
      'hanbat_main',
      `<a href="#view" onclick="javascript: fn_search_detail('B1234');">제목</a>`,
      'view.do?nttId=B1234',
    ],
    [
      'khu_main',
      `<a href="javascript:view('123','');"><span class="txtBox01">서울</span>제목</a>`,
      'boardId=123',
    ],
    ['jbnu_main', `<a onclick="pf_DetailMove('123')">제목</a>`, '/123/detailView.do'],
  ];
  for (const [id, anchor, key] of cases) {
    const [notice] = parseList(source(id), table(anchor, '<ul class="etc-list"><li>2026.12.02</li></ul>'));
    assert.ok(notice.original_url.startsWith('https://') && notice.original_url.includes(key));
    assert.equal(notice.title, '제목');
    assert.equal(notice.published_at, '2026-12-02');
  }
  assert.throws(() => parseList(source('gnu_main'), table('<a data-id="file/">x</a>')), /missing_id/);
  for (const [id, anchor] of [
    ['knu_main', `<a onclick="doRead('133','000','1','row'); logout();">제목</a>`],
    ['hanbat_main', `<a onclick="fn_search_detail('B1234'); download();">제목</a>`],
    ['khu_main', `<a href="javascript:view('123','x');"><span class="txtBox01">서울</span>제목</a>`],
    ['jbnu_main', `<a onclick="fn_delete(); pf_DetailMove('123')">제목</a>`],
  ]) {
    assert.throws(() => parseList(source(id), table(anchor)), /missing_id/, id);
  }
});

test('reject external destinations, attachment URLs, credentials and unsupported transports', () => {
  for (const link of [
    'http://www.ajou.ac.kr/notice',
    '//malformed.org/post',
    'https://user@www.ajou.ac.kr/post',
    'https://www.ajou.ac.kr:8080/x',
    'javascript:alert(1)',
    'data:foo',
    '#view',
    '/read/document.hwp',
    '/download.do?id=123',
    '?mode=fdn&id=3',
    '?mode=view&MODE=delete&id=3',
    '?mode=login&id=3',
    '/a%2epdf',
    '?page=2',
  ]) {
    assert.throws(() => parseList(ajou, table('<a href="' + link + '">제목</a>')), undefined, link);
  }
});

test('conditional requests avoid resaving an unchanged list, redirects and block pages fail closed', async () => {
  let calls = 0;
  const result = await readSource(
    ajou,
    { etag: '"x"', last_modified: 'Wed, 09 Dec 2026 22:00:00 GMT' },
    async (url, init) => {
      calls++;
      assert.equal(url, ajou.url);
      assert.equal(init.redirect, 'manual');
      assert.equal(init.headers['If-None-Match'], '"x"');
      assert.ok(init.headers['If-Modified-Since']);
      return new Response(null, { status: 304 });
    }
  );
  assert.equal(result.unchanged, true);
  assert.equal(calls, 1);
  for (const [status, body, expected] of [
    [200, 'contrary to the Web firewall', /blocked/],
    [200, '보안정책에 의해 차단', /blocked/],
    [200, '보안 정책에 의해 접근이 거부 되었습니다.', /blocked/],
    [200, '<html>bad template</html>', /missing_table/],
    [403, '', /blocked/],
    [429, '', /rate_limited/],
    [301, '', /http_301/],
    [200, 'x'.repeat(2000001), /too_large/],
  ]) {
    let attempts = 0;
    await assert.rejects(
      readSource(ajou, {}, async () => {
        attempts++;
        return new Response(body, { status });
      }),
      expected
    );
    assert.equal(attempts, 1);
  }
});

test('unexpected binary and attachment responses are cancelled before reading', async () => {
  for (const headers of [
    { 'content-type': 'application/pdf' },
    { 'content-disposition': 'attachment; filename="file.bin"' },
  ]) {
    let cancelled = false;
    const response = {
      status: 200,
      headers: new Headers(headers),
      body: {
        cancel() {
          cancelled = true;
        },
      },
    };
    await assert.rejects(
      readSource(ajou, {}, async () => response),
      /unsupported_content_type/
    );
    assert.equal(cancelled, true);
  }
});

test('a transient failure retries once; response validators and decoded size are bounded', async () => {
  let calls = 0;
  const html = fixture('categories.html');
  const result = await readSource(
    ajou,
    {},
    async () =>
      ++calls === 1
        ? new Response('', { status: 503 })
        : new Response(html, { headers: { ETag: '"v1"', 'Last-Modified': 'x'.repeat(300) } }),
    async () => {}
  );
  assert.equal(calls, 2);
  assert.equal(result.bytes, Buffer.byteLength(html));
  assert.equal(result.etag, '"v1"');
  assert.equal(result.last_modified, null);
  await assert.rejects(
    readSource(ajou, {}, async () => new Response('', { status: 503, headers: { 'Retry-After': '300' } })),
    /rate_limited/
  );
});

test('non-table list adapters read only official classifications, titles, dates and detail routes', () => {
  const paths = {
    mirae_main: '/bbs/wj/111/100/artclView.do',
    yonsei_main: '/bbs/sc/111/100/artclView.do',
    kookmin_main: '/user/kmuNews/notice/1/100/view.do?currentPageNo=1',
    skku_main: '/skku/campus/skk_comm/notice01.do?mode=view&articleNo=100&article.offset=0&articleLimit=10',
    dongguk_main: '/article/GENERALNOTICES/detail/100',
  };
  for (const [id, path] of Object.entries(paths)) {
    const config = source(id);
    const rows = parseList(config, fixture(id + '.html'));
    assert.equal(rows[0].original_url, new URL(path, config.url).href);
    assert.deepEqual(
      rows.flatMap((row) => row.channel_ids),
      config.channels.map((channel) => channel.id)
    );
    for (const [index, row] of rows.entries()) {
      assert.equal(row.published_at, '2026-12-11');
      assert.equal(row.title, '모의 공지 ' + (100 + index));
    }
  }
  const kookmin = source('kookmin_main');
  const html = fixture('kookmin_main.html');
  const rows = parseList(kookmin, html.replace('모의 공지 101', '기숙사 취업 채용'));
  assert.deepEqual(rows[1].channel_ids, ['kookmin_academic']);
  assert.deepEqual(rows[3].channel_ids, ['kookmin_dorm']);
  assert.deepEqual(rows[4].channel_ids, ['kookmin_external_job']);
  assert.deepEqual(rows[5].channel_ids, ['kookmin_internal_job']);
  const next = parseList(kookmin, html.replace('currentPageNo=1', 'currentPageNo=2'));
  assert.equal(next[0].canonical_key, rows[0].canonical_key);
});

test('Yonsei main and Mirae only accept the path for their campus and keep new labels in other', () => {
  const seoul = source('yonsei_main');
  const mirae = source('mirae_main');
  const html = fixture('yonsei_main.html');
  const rows = parseList(seoul, html);
  assert.deepEqual(rows[0].channel_ids, ['yonsei_other']);
  assert.deepEqual(rows[1].channel_ids, ['yonsei_recruitment']);
  assert.deepEqual(rows[2].channel_ids, ['yonsei_academic']);
  assert.deepEqual(rows[3].channel_ids, ['yonsei_scholarship']);
  assert.deepEqual(rows[4].channel_ids, ['yonsei_sinchon']);
  assert.throws(() => parseList(mirae, html), /bad_detail_url/);
  assert.throws(() => parseList(seoul, fixture('mirae_main.html')), /bad_detail_url/);
  const duplicate = html.replace('</ul>', html.match(/<li class="board-noti">[\s\S]+?<\/li>/)[0] + '</ul>');
  assert.deepEqual(parseList(seoul, duplicate), rows);
});

test('template changes cannot silently replace card links, dates, or classification with unrelated fields', () => {
  const cases = [
    ['mirae_main', 'class="typeCl"', 'class="removed"', /missing_category/],
    ['mirae_main', '/artclView.do', '/download.do', /bad_detail_url/],
    ['kookmin_main', 'class="board_etc"', 'class="removed"', /missing_date/],
    ['kookmin_main', '/user/', 'https://external.invalid/user/', /untrusted_url/],
    ['skku_main', 'mode=view', 'mode=list', /bad_detail_url/],
    ['skku_main', 'articleNo=100', 'articleNo=abc', /bad_detail_url/],
    ['dongguk_main', 'goDetail(100);', 'goDetail(100);other();', /missing_id/],
  ];
  for (const [id, before, after, reason] of cases) {
    assert.throws(() => parseList(source(id), fixture(id + '.html').replace(before, after)), reason, id);
  }
});
