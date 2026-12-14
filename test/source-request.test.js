import assert from 'node:assert/strict';
import test from 'node:test';
import { collect, validateSources } from '../src/pipeline.js';
import { sourceRequestOptions } from '../src/source-request.js';

const source = {
  id: 'sample_post', university_id: '모의대학교', label: '공지사항', adapter: 'json',
  url: 'https://sample.ac.kr/ajaxf/FrBoardSvc/bbsViewList.do',
  board_url: 'https://sample.ac.kr/cms/FrCon/index.do?MENU_ID=1800',
  allowed_hosts: ['sample.ac.kr'], channels: [{ id: 'sample_post', label: '공지사항', category: '일반' }],
  request: { method: 'POST', encoding: 'form', fields: { SITE_NO: '2', BOARD_SEQ: '29', pageNo: '1' } },
};

test('public list request fields use form encoding with no ambient credentials or custom headers', () => {
  const options = sourceRequestOptions(source);
  assert.equal(validateSources([source]).sources, 1);
  assert.equal(options.method, 'POST');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(options.body)), source.request.fields);
  assert.deepEqual(Object.keys(options).sort(), ['body', 'headers', 'method']);
  assert.deepEqual(Object.keys(options.headers).sort(), ['Content-Type', 'Origin', 'Referer', 'X-Requested-With']);
  assert.equal(options.headers.Referer, source.board_url);
  assert.equal(options.headers.Origin, 'https://sample.ac.kr');
  assert.equal(options.headers['X-Requested-With'], 'XMLHttpRequest');
  const { request: _, ...getSource } = source;
  assert.deepEqual(sourceRequestOptions(getSource), {});
});

test('requests cannot target mutation routes, include credentials or exceed bounded form input', () => {
  const bad = [
    { ...source, url: source.url.replace('bbsViewList', 'delete') },
    { ...source, adapter: 'html' },
    { ...source, board_url: 'https://another.ac.kr/notices', allowed_hosts: ['sample.ac.kr', 'another.ac.kr'] },
    { ...source, request: { ...source.request, method: 'DELETE' } },
    { ...source, request: { ...source.request, headers: { Authorization: 'secret' } } },
    ...['password', 'PWD', 'access_token', 'session_id', 'csrf'].map(key =>
      ({ ...source, request: { ...source.request, fields: { [key]: '' } } })),
    ...[{}, [], { pageNo: 1 }, { pageNo: '1\n2' }, { searchText: 'x'.repeat(513) }].map(fields =>
      ({ ...source, request: { ...source.request, fields } })),
    // The URL-encoded form fits 8192 bytes, but JSON field syntax does not.
    { ...source, request: { ...source.request, fields: Object.fromEntries(
      Array.from({ length: 16 }, (_, index) => ['a' + String(index).padStart(2, '0'), 'x'.repeat(502)])) } },
  ];
  for (const candidate of bad) assert.throws(() => validateSources([candidate]), /bad_source_request/);
});

test('the public portal list handler allows form reads only at its exact observed route', () => {
  const portal = { ...source, url: 'https://sample.ac.kr/portal/bbs/article_list.ajax',
    board_url: 'https://sample.ac.kr/portal/default/bbs/list.do?menuId=M1',
    request: { method: 'POST', encoding: 'form', fields: { boardId: 'BBS1', pageIndex: '1', date: '' } } };
  assert.equal(validateSources([portal]).sources, 1);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(sourceRequestOptions(portal).body)), portal.request.fields);
  for (const path of ['/portal/bbs/article_write.ajax', '/portal/bbs/article_delete.ajax',
      '/portal/bbs/article_list.ajax/extra', '/private/portal/bbs/article_list.ajax']) {
    assert.throws(() => validateSources([{ ...portal, url: 'https://sample.ac.kr' + path }]), /bad_source_request/);
  }
});

test('approval for one board cannot authorize another POST board at the same endpoint', async () => {
  const logs = [];
  const query = {
    select() { return this; }, eq() { return this; }, order() { return this; },
    async range() {
      return { data: [{ id: source.id, url: source.url, board_url: source.board_url, allowed_hosts: source.allowed_hosts,
        request_config: { ...source.request, fields: { ...source.request.fields, BOARD_SEQ: '30' } } }] };
    },
  };
  const result = await collect({ sources: [source], db: { from: () => query },
    fetcher: () => assert.fail('mismatched public POST board must not be contacted'), log: row => logs.push(row) });
  assert.deepEqual(result, { failed: 1, checked: 0, queued: 0 });
  assert.deepEqual(logs, [{ id: source.id, reason: 'source_mismatch' }]);
});

test('a changed POST browser context is rejected before any policy or list request', async () => {
  const logs = [];
  let contacts = 0;
  const query = {
    select() { return this; }, eq() { return this; }, order() { return this; },
    async range() { return { data: [{ id: source.id, url: source.url,
      board_url: source.board_url.replace('1800', '1801'), allowed_hosts: source.allowed_hosts,
      request_config: source.request }] }; },
  };
  const result = await collect({ sources: [source], db: { from: () => query },
    fetcher: () => { contacts++; throw Error('unexpected contact'); }, log: row => logs.push(row) });
  assert.equal(contacts, 0);
  assert.deepEqual(result, { failed: 1, checked: 0, queued: 0 });
  assert.deepEqual(logs, [{ id: source.id, reason: 'source_mismatch' }]);
});
