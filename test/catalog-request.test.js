import assert from 'node:assert/strict';
import test from 'node:test';
import { validateCatalog } from '../src/catalog.js';

const inventory = new Map([['예시대학교', { domain: 'example.ac.kr', review: '', reviewedUrl: '' }]]);
function source(id, sequence) {
  return { id, university_id: '예시대학교', label: '공지사항', adapter: 'json',
    url: 'https://www.example.ac.kr/ajaxf/FrBoardSvc/bbsViewList.do',
    board_url: 'https://www.example.ac.kr/cms/FrCon/index.do?MENU_ID=' + sequence,
    allowed_hosts: ['www.example.ac.kr'], request: { method: 'POST', encoding: 'form',
      fields: { pageNo: '1', SITE_NO: '2', BOARD_SEQ: sequence } },
    channels: [{ id, label: '공지사항', category: '일반', campus: null }] };
}

test('one reviewed POST endpoint can represent two different board field sets', () => {
  const stats = validateCatalog(inventory, [source('sample_general', '7'), source('sample_academic', '8')]);
  assert.equal(stats.sources, 2);
  assert.equal(stats.configured, 1);
  assert.equal(stats.channels, 2);
});

test('POST field order and URL query order cannot disguise duplicate list requests', () => {
  const first = source('first', '7'), second = source('second', '7');
  second.request.fields = { BOARD_SEQ: '7', SITE_NO: '2', pageNo: '1' };
  first.url += '?b=2&a=1';
  second.url += '?a=1&b=2';
  assert.throws(() => validateCatalog(inventory, [first, second]), /duplicate_source_url/);
});

test('default GET deduplication remains URL based and differs from POST', () => {
  const post = source('post', '7');
  const get = { ...source('get', '7') };
  delete get.request;
  assert.equal(validateCatalog(inventory, [get, post]).sources, 2);
  const another = { ...get, id: 'another_get', channels: [{ id: 'another_get', label: '공지사항', category: '일반', campus: null }] };
  assert.throws(() => validateCatalog(inventory, [get, another]), /duplicate_source_url/);
  const invalid = { ...post, request: { ...post.request, method: 'DELETE' } };
  assert.throws(() => validateCatalog(inventory, [invalid]), /bad_source_request/);
});
