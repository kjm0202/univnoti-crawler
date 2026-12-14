import assert from 'node:assert/strict';
import { test } from 'node:test';
import { schoolURL } from '../src/parser.js';

const source = {
  university_id: '서울상담심리대학원대학교',
  url: 'https://sgcp.ac.kr:54532/board/list',
  allowed_hosts: ['sgcp.ac.kr', 'www.sgcp.ac.kr', 'other.ac.kr'],
};

test('reviewed SGCP port permits only its school and exact authority', () => {
  assert.equal(schoolURL(source, '../view').href, 'https://sgcp.ac.kr:54532/view');
  assert.equal(schoolURL(source, 'https://sgcp.ac.kr:54532/view').port, '54532');
  assert.equal(schoolURL(source, 'https://sgcp.ac.kr/view').port, '');
  assert.throws(() => schoolURL({ ...source, university_id: '다른 학교' }, source.url), /untrusted_url/);
  assert.throws(() => schoolURL({ ...source, allowed_hosts: [] }, source.url), /untrusted_url/);
  for (const url of [
    'https://sgcp.ac.kr:54533/board', 'https://www.sgcp.ac.kr:54532/board',
    'https://other.ac.kr:54532/board', 'http://sgcp.ac.kr:54532/board',
    'https://user@sgcp.ac.kr:54532/board', 'https://sgcp.ac.kr:054532/board',
    'https:////sgcp.ac.kr:54532/board', 'https://sgcp.ac.kr.evil.org:54532/board',
  ]) assert.throws(() => schoolURL(source, url), /untrusted_url/, url);
});
