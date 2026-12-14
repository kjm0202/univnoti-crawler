import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage } from '../src/parser.js';

const source = {
  id: 'cnsu_main', university_id: '충남도립대학교', label: '공지사항', adapter: 'html',
  url: 'https://www.cnsu.ac.kr/univ/unilife/notice.do', allowed_hosts: ['www.cnsu.ac.kr'],
  channels: [{ id: 'cnsu_main', label: '공지사항', category: '일반', campus: null }],
};
const html = readFileSync(new URL('./fixtures/cnsu_main.html', import.meta.url), 'utf8');

test('headquarters cards retain the title and full date without category and attachment labels', () => {
  const [item] = parsePage(source, html).items;
  assert.equal(item.title, '모의 공지');
  assert.equal(item.published_at, '2026-12-14');
  assert.equal(item.original_url, 'https://www.cnsu.ac.kr/univ/unilife/notice/10001-20001.do');
  assert.deepEqual(item.channel_ids, ['cnsu_main']);
});

test('a different office, article route or ambiguous date cannot be silently promoted', () => {
  assert.throws(() => parsePage({ ...source, url: source.url.replace('/univ/unilife/', '/entra/entrance-guide/') }, html),
    /list_source_mismatch/);
  assert.throws(() => parsePage(source, html.replace('10001-20001.do', 'download.pdf')), /bad_detail_url/);
  assert.throws(() => parsePage(source, html.replace('2026-12-14', '12-14')), /missing_date/);
  assert.throws(() => parsePage(source, html.replace('<li>100</li>', '<li>2026-12-13</li>')), /missing_date/);
  const first = parsePage(source, html).items[0];
  const second = parsePage(source, html.replace('10001-20001.do', '10001-20001.do?page=2')).items[0];
  assert.equal(first.canonical_key, second.canonical_key);
  assert.equal(new URL(second.original_url).searchParams.get('page'), '2');
  assert.throws(() => parsePage(source, html.replace('10001-20001.do', '10001-20001.do?mode=delete')), /bad_detail_url/);
});

test('public GET row forms share extraction while preserving the exact board and article identifiers', () => {
  const sample = readFileSync(new URL('./fixtures/ict_main.html', import.meta.url), 'utf8');
  const ict = { ...source, id: 'ict_main', university_id: 'ICT폴리텍대학',
    url: 'https://www.ict.ac.kr/board/notice', allowed_hosts: ['www.ict.ac.kr'],
    channels: [{ id: 'ict_main', label: '공지사항', category: '일반', campus: null }] };
  const [item] = parsePage(ict, sample).items;
  assert.equal(item.title, '모의 공지');
  assert.equal(item.published_at, '2026-12-14');
  assert.equal(item.original_url, 'https://www.ict.ac.kr/board/detail/notice/10001');
  assert.throws(() => parsePage(ict, sample.replaceAll('BOARD_000000010', 'BOARD_000000099')), /bad_detail_url/);
  assert.throws(() => parsePage(ict, sample.replace('method="get"', 'method="post"')), /unverified_detail_route/);
  assert.throws(() => parsePage(ict, sample.replace('data-idx="10001"', 'data-idx="../delete"')), /bad_detail_url/);
});

const cje = { id: 'cje_main', university_id: '청주교육대학교', label: '일반공지', adapter: 'json',
  url: 'https://www.cje.ac.kr/web/board/ajax/list.do?menu_cd=000205&searchData=contdata&searchText=&currentPage=1',
  board_url: 'https://www.cje.ac.kr/web/board/brdList.do?menu_cd=000205', allowed_hosts: ['www.cje.ac.kr'],
  channels: [{ id: 'cje_main', label: '일반공지', category: '일반', campus: null }] };
const json = readFileSync(new URL('./fixtures/cje_main.json', import.meta.url), 'utf8');

test('public JSON list metadata excludes private fields and merges duplicate pinned rows', () => {
  const [item, ...rest] = parsePage(cje, json).items;
  assert.equal(rest.length, 0);
  assert.equal(item.title, '모의 공지 & 학사 안내');
  assert.equal(item.published_at, '2026-12-14');
  assert.equal(item.original_url, 'https://www.cje.ac.kr/web/board/brdDetail.do?menu_cd=000205&num=10001');
  assert.deepEqual(Object.keys(item).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
  assert.deepEqual(item.channel_ids, ['cje_main']);
});

test('JSON responses from another menu, malformed dates and unknown visibility fail closed', () => {
  assert.throws(() => parsePage({ ...cje, board_url: cje.board_url.replace('000205', '000206') }, json), /list_source_mismatch/);
  for (const altered of [json.replaceAll('"notice"', '"private"'), json.replaceAll('"secret_yn":null', '"secret_yn":"UNKNOWN"'),
    json.replace('"currentPageNo":1', '"currentPageNo":2'), json.replace('"totalPageCount":2', '"totalPageCount":99')]) {
    assert.throws(() => parsePage(cje, altered), /json_schema_changed/);
  }
  assert.throws(() => parsePage(cje, json.replaceAll('2026-12-14', '2026-02-30')), /bad_date/);
});

test('official form navigation yields a public GET link without leaking hidden form state', () => {
  const arts = { ...source, id: 'seoularts_main', university_id: '서울예술대학교',
    url: 'https://www.seoularts.ac.kr/web/cop/bbsWeb/selectBoardList.do?bbsId=BBSMSTR_000000000651',
    allowed_hosts: ['www.seoularts.ac.kr'], max_bytes: 4_000_000,
    channels: [{ id: 'seoularts_main', label: '공지사항', category: '일반', campus: null }] };
  const fixture = readFileSync(new URL('./fixtures/seoularts_main.html', import.meta.url), 'utf8');
  const [item] = parsePage(arts, fixture).items;
  assert.equal(item.title, '모의 공지');
  assert.equal(item.published_at, '2026-12-14');
  assert.equal(item.original_url, 'https://www.seoularts.ac.kr/web/cop/bbsWeb/selectBoardDetail.do?bbsId=BBSMSTR_000000000651&nttId=10001');
  assert.throws(() => parsePage(arts, fixture.replaceAll('000000000651', '000000000652')), /bad_detail_url/);
  assert.throws(() => parsePage(arts, fixture.replace('작성일 :', '수정일 :')), /missing_date/);
});
