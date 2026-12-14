import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePage } from '../src/parser.js';
import { validateSources } from '../src/pipeline.js';

const source = {
  id: 'sample_gnu', university_id: '모의대학교', label: '교내공지', adapter: 'html',
  url: 'https://sample.ac.kr/bbs/board.php?bo_table=notice', allowed_hosts: ['sample.ac.kr'],
  channels: [{ id: 'sample_gnu', label: '교내공지', category: '일반' }],
};
const row = (id, extra = '') => `<tr><td>
  <a class="bo_cate_link" href="?bo_table=notice&sca=general">일반</a>
  <div class="bo_tit"><a href="?bo_table=notice&wr_id=${id}${extra}">모의 공지 ${id}</a></div>
</td><td>2026-12-14</td></tr>`;
const page = (rows) => `<table><thead><tr><th>제목</th><th>작성일</th></tr></thead><tbody>${rows}</tbody></table>`;

test('category links cannot collapse several GnuBoard notices into one filter URL', () => {
  const items = parsePage(source, page(row(10001) + row(10002))).items;
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((item) => item.title), ['모의 공지 10001', '모의 공지 10002']);
  assert(items.every((item) => new URL(item.original_url).searchParams.has('wr_id')));
  assert.notEqual(items[0].canonical_key, items[1].canonical_key);
});

test('the same article in pinned, category and paginated rows keeps one identity', () => {
  const items = parsePage({ ...source, identity: 'gnuboard' },
    page(row(10001, '&sca=general') + row(10001, '&page=2&sca=scholarship&sfl=wr_subject&stx=sample'))).items;
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].channel_ids, ['sample_gnu']);
  assert.equal(new URL(items[0].original_url).searchParams.get('sca'), 'general');
});

test('existing keys are retained and identity rules require the reviewed GnuBoard list shape', () => {
  assert.equal(parsePage(source, page(row(10001, '&sca=a') + row(10001, '&sca=b'))).items.length, 2);
  assert.equal(validateSources([{ ...source, identity: 'gnuboard' }]).sources, 1);
  for (const override of [{ identity: 'unknown' }, { identity: 'gnuboard', url: 'https://sample.ac.kr/other' },
    { identity: 'gnuboard', url: source.url + '&wr_id=10001' }]) {
    assert.throws(() => validateSources([{ ...source, ...override }]), /bad_identity/);
  }
});

test('missing, ambiguous, cross-board and mutation links fail the whole list', () => {
  for (const html of [
    page(row(10001).replace('wr_id=10001', 'filter=10001')),
    page(row(10001).replace('wr_id=10001', 'wr_id=10001&w=d')),
    page(row(10001).replace('bo_table=notice&wr_id', 'bo_table=private&wr_id')),
    page(row(10001).replace('</div>', '<a href="?bo_table=notice&wr_id=10002">다른 글</a></div>')),
  ]) assert.throws(() => parsePage(source, html), /missing_article_link/);
});
