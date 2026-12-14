import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage } from '../src/parser.js';
import { readSource } from '../src/fetch.js';
import { validateSources } from '../src/pipeline.js';

const cje = { id: 'cje_main', university_id: '청주교육대학교', label: '일반공지', adapter: 'json',
  url: 'https://www.cje.ac.kr/web/board/ajax/list.do?menu_cd=000205&searchData=contdata&searchText=&currentPage=1',
  board_url: 'https://www.cje.ac.kr/web/board/brdList.do?menu_cd=000205', allowed_hosts: ['www.cje.ac.kr'],
  pagination: { parameter: 'currentPage', first: 1, step: 1 },
  channels: [{ id: 'cje_main', label: '일반공지', category: '일반', campus: null }] };
const row = (num, date) => ({ num, title: `모의 공지 ${num}`, write_dt: date, menu_id: 'notice' });
const json = (page, rows) => JSON.stringify({ fstBrdList: [row(10000, '2026-12-14')], brdList: rows,
  pagingInfoVO: { currentPageNo: page, recordCountPerPage: 10, totalRecordCount: 40, totalPageCount: 4 } });

test('reviewed public JSON pagination follows only the next page of the same board', () => {
  assert.equal(validateSources([cje]).sources, 1);
  const first = parsePage(cje, json(1, [row(10001, '2026-12-14')]));
  assert.equal(first.nextUrl, cje.url.replace('currentPage=1', 'currentPage=2'));
  assert.throws(() => parsePage(cje, json(1, [row(10001, '2026-12-14')]), cje.url + '&menu_cd=000206'), /bad_page_url/);
  assert.throws(() => parsePage(cje, json(2, [row(10001, '2026-12-14')])), /json_schema_changed/);
  assert.throws(() => validateSources([{ ...cje, pagination: { ...cje.pagination, parameter: 'menu_cd' } }]), /bad_pagination/);
  assert.throws(() => validateSources([{ ...cje, id: 'unreviewed_json' }]), /bad_pagination/);
});

test('repeated recent pinned notices do not prevent stopping after older new rows', async () => {
  const calls = [];
  const result = await readSource(cje, { last_success_at: '2026-12-13T00:00:00Z' }, async url => {
    calls.push(url);
    const page = Number(new URL(url).searchParams.get('currentPage'));
    assert(page <= 2, 'a pinned notice must not force further page requests');
    return new Response(json(page, [row(10000 + page, page === 1 ? '2026-12-14' : '2026-12-12')]),
      { headers: { 'content-type': 'application/json' } });
  }, async () => {});
  assert.equal(calls.length, 2);
  assert.equal(result.items.length, 3);
  assert.equal(result.items.filter(item => item.title === '모의 공지 10000').length, 1);
  assert.equal(result.etag, null);
});

test('a repeated response page remains a failure and does not advance a partial baseline', async () => {
  await assert.rejects(() => readSource(cje, { last_success_at: '2026-12-13T00:00:00Z' }, async url => {
    const page = Number(new URL(url).searchParams.get('currentPage'));
    return new Response(json(page, [row(10001, '2026-12-14')]), { headers: { 'content-type': 'application/json' } });
  }, async () => {}), /repeated_list_page/);
});

test('numbered HTML pager labels tolerate hidden accessibility text without changing boards', () => {
  const source = { id: 'tk_main', university_id: '대경대학교', label: '교내공지', adapter: 'html',
    url: 'https://www.tk.ac.kr/bbs/board.php?bo_table=notice', allowed_hosts: ['www.tk.ac.kr'],
    identity: 'gnuboard', pagination: { container: '.pg', next: 'a.pg_page', parameter: 'page', first: 1, step: 1, numbered: true },
    channels: [{ id: 'tk_main', label: '교내공지', category: '일반', campus: null }] };
  const html = readFileSync(new URL('./fixtures/tk_main.html', import.meta.url), 'utf8');
  assert.equal(parsePage(source, html).nextUrl, source.url + '&page=2');
  assert.throws(() => parsePage(source, html.replace('bo_table=notice&amp;page=2', 'bo_table=other&amp;page=2')), /bad_page_url/);
});
