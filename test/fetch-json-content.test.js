import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readSource } from '../src/fetch.js';

const source = {
  id: 'shu_main', university_id: '삼육보건대학교', label: '공지사항', adapter: 'json',
  url: 'https://www.shu.ac.kr/ajaxf/FrBoardSvc/bbsViewList.do',
  board_url: 'https://www.shu.ac.kr/cms/FrCon/index.do?MENU_ID=1800',
  allowed_hosts: ['www.shu.ac.kr'],
  request: { method: 'POST', encoding: 'form', fields: {
    pageNo: '1', pagePerCnt: '15', MENU_ID: '1800', CONTENTS_NO: '', SITE_NO: '2',
    BOARD_SEQ: '29', SEARCH_FLD: '', CATE_SEQ: '', SHOWTYPE: '',
  } },
  channels: [{ id: 'shu_main', label: '공지사항', category: '일반', campus: null }],
};
const fixture = readFileSync(new URL('./fixtures/shu_main.json', import.meta.url), 'utf8');
const response = (body) => new Response(body, { headers: { 'content-type': 'text/html; charset=UTF-8' } });

test('HTML-labeled JSON is accepted only for the fully reviewed FR descriptor', async () => {
  const result = await readSource(source, {}, async (_url, options) => {
    assert.equal(options.headers.Accept, 'application/json, text/javascript, */*; q=0.01');
    return response(fixture);
  }, async () => {});
  assert.ok(result.items.length > 0);
  for (const changed of [
    { ...source, id: 'unreviewed_source' },
    { ...source, board_url: source.board_url.replace('1800', '1801') },
    { ...source, request: { ...source.request, fields: { ...source.request.fields, BOARD_SEQ: '30' } } },
  ]) {
    await assert.rejects(readSource(changed, {}, async () => response(fixture), async () => {}), /unsupported_content_type/);
  }
});

test('the reviewed MIME exception still rejects real HTML and malformed JSON schemas', async () => {
  for (const body of ['<html><body>Access denied</body></html>', '<form>Login required</form>', '{}']) {
    await assert.rejects(readSource(source, {}, async () => response(body), async () => {}),
      (error) => ['invalid_list', 'bad_json_schema'].includes(error.message));
  }
});
