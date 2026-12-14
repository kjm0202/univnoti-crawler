import assert from 'node:assert/strict';
import test from 'node:test';
import { readSource } from '../src/fetch.js';
import { validateSources } from '../src/pipeline.js';

const source = {
  id: 'large_list', university_id: '모의대학교', label: '공지사항', adapter: 'html',
  url: 'https://sample.ac.kr/notices', allowed_hosts: ['sample.ac.kr'],
  channels: [{ id: 'large_list', label: '공지사항', category: '일반' }],
};
const html = '<table><thead><tr><th>제목</th><th>게시일</th></tr></thead><tbody>' +
  '<tr><td><a href="/notices/10001">모의 공지</a></td><td>2026-12-14</td></tr></tbody></table>';

test('larger reviewed HTML lists need an explicit bounded limit and retain metadata only', async () => {
  const payload = html + ' '.repeat(2_100_000);
  const fetcher = async () => new Response(payload, { headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(readSource(source, {}, fetcher), /too_large/);
  const reviewed = { ...source, max_bytes: 4_000_000 };
  assert.equal(validateSources([reviewed]).sources, 1);
  const result = await readSource(reviewed, {}, fetcher);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, '모의 공지');
  assert(result.bytes > 2_100_000 && result.bytes < reviewed.max_bytes);
});

test('per-source response limits cannot be unbounded, nonnumeric or bypass the standard floor', () => {
  for (const value of [0, 1_999_999, 8_000_001, Infinity, '4000000', 2_000_000.5]) {
    assert.throws(() => validateSources([{ ...source, max_bytes: value }]), /bad_source_limit/);
  }
});
