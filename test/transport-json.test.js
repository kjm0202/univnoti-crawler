import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage } from '../src/parser.js';
import { readSource } from '../src/fetch.js';

function board(id) {
  const [host, bsIdx, menuId] = id === 'tw_main' ? ['www.tw.ac.kr', '8', '933'] : ['www.baewha.ac.kr', '707', '2804'];
  return { id, university_id: id === 'tw_main' ? '동원대학교' : '배화여자대학교', label: '공지사항', adapter: 'json',
    url: `https://${host}/bbs/ajax/boardList.do`, board_url: `https://${host}/bbs/board.do?bsIdx=${bsIdx}&menuId=${menuId}`,
    allowed_hosts: [host], request: { method: 'POST', encoding: 'form',
      fields: { menuId, bsIdx, page: '1', bcIdx: '0', searchCondition: 'SUBJECT', searchKeyword: '', categoryAllYn: 'Y' } },
    channels: [{ id, label: '공지사항', category: '일반', campus: null }] };
}
const fixture = (id) => readFileSync(new URL(`./fixtures/${id}.json`, import.meta.url), 'utf8');

test('reviewed public board JSON merges pinned duplicates and excludes secret or deleted entries', () => {
  for (const id of ['tw_main', 'baewha_main']) {
    const source = board(id);
    const { items } = parsePage(source, fixture(id));
    assert.equal(items.length, 2);
    assert.deepEqual(items.map((item) => item.published_at), ['2026-12-14', '2026-12-13']);
    assert.ok(items.every((item) => new URL(item.original_url).pathname === '/bbs/boardView.do'));
    assert.deepEqual(Object.keys(items[0]).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
    assert.ok(!JSON.stringify(items).includes('합성 본문'));
    assert.ok(!JSON.stringify(items).includes('비공개'));
    assert.ok(!JSON.stringify(items).includes('삭제된'));
    if (id === 'tw_main') assert.equal(items[0].title, '예시 & 공지');
  }
});

test('wrong board, pagination, permissions, dates, action or request fields fail closed', () => {
  const source = board('tw_main');
  const json = JSON.parse(fixture('tw_main'));
  for (const mutate of [
    (data) => { data.resultCode = '1'; },
    (data) => { delete data.noticeList; },
    (data) => { data.paginationInfo.currentPageNo = 2; },
    (data) => { data.resultList[0].BS_IDX = '9'; },
    (data) => { data.resultList[0].SECRET_YN = 'unknown'; },
    (data) => { data.resultList[0].DEL_YN = undefined; },
    (data) => { data.noticeList[0].WRITE_DATE2 = '2026-02-30'; },
    (data) => { data.noticeList = []; data.resultList = []; },
  ]) {
    const changed = structuredClone(json); mutate(changed);
    assert.throws(() => parsePage(source, JSON.stringify(changed)));
  }
  for (const changed of [
    { ...source, url: source.url.replace('boardList', 'boardsDelProc') },
    { ...source, request: { ...source.request, fields: { ...source.request.fields, bsIdx: '9' } } },
    { ...source, request: { ...source.request, fields: { ...source.request.fields, extra: '1' } } },
  ]) assert.throws(() => parsePage(changed, fixture('tw_main')), /bad_source/);
});

test('the protected source reader sends the reviewed list POST and never reuses GET validators', async () => {
  const source = board('tw_main');
  let called = false;
  const result = await readSource(source, { etag: 'old', last_modified: 'Mon, 14 Dec 2026 01:00:00 GMT' }, async (url, options) => {
    called = true;
    assert.equal(url, source.url);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Accept, 'application/json, application/hal+json');
    assert.equal(options.headers['If-None-Match'], undefined);
    assert.equal(options.headers['If-Modified-Since'], undefined);
    assert.equal(new URLSearchParams(options.body).get('bsIdx'), '8');
    assert.equal(new URLSearchParams(options.body).get('menuId'), '933');
    return new Response(fixture('tw_main'), { headers: { 'content-type': 'application/json', etag: 'new' } });
  }, async () => {});
  assert.equal(called, true);
  assert.equal(result.items.length, 2);
  assert.equal(result.etag, null);
  assert.equal(result.last_modified, null);
});
