import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseList } from '../src/parser.js';

test('nPage changes preserve notice identity while different article IDs remain separate', () => {
  const source = {
    id: 'identity_test', university_id: '예시대학교', label: '공지사항',
    url: 'https://example.ac.kr/board.es?mid=public&bid=0023',
    allowed_hosts: ['example.ac.kr'], adapter: 'html',
    channels: [{ id: 'identity_test', label: '공지사항', category: '일반', campus: null }],
  };
  const row = (id, page) => `<tr><td><a href="/board.es?mid=public&amp;bid=0023&amp;act=view&amp;list_no=${id}&amp;nPage=${page}">합성 공지 ${id}</a></td><td>2026-12-14</td></tr>`;
  const html = `<table><thead><tr><th>제목</th><th>작성일</th></tr></thead><tbody>${row(10001, 1)}${row(10001, 2)}${row(10002, 2)}</tbody></table>`;
  const notices = parseList(source, html);
  assert.equal(notices.length, 2);
  assert.equal(new URL(notices[0].original_url).searchParams.get('nPage'), '1');
  assert.equal(new URL(notices[1].original_url).searchParams.get('list_no'), '10002');
  assert.notEqual(notices[0].canonical_key, notices[1].canonical_key);
  const moved = parseList(source, html.replaceAll('nPage=1', 'nPage=7'));
  assert.equal(moved[0].canonical_key, notices[0].canonical_key);
});
