import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import sources from '../sources.json' with { type: 'json' };
import { decodeBody, readSource } from '../src/fetch.js';

const source = sources.find(s => s.id === 'silla_main');
const list = readFileSync(new URL('fixtures/silla_main.html', import.meta.url), 'utf8');
const prefix = '가'.repeat(39); // 117 UTF-8 bytes
const title = prefix + '신라대 모의 안내';
const detailUrl = 'https://www.silla.ac.kr/ko/index.php?pCode=gnotice&mode=view&idx=10001';
const detail = `<div class="board-wrap board-view-wrap"><div class="board-view-head">
  <div class="board-view-title"><h4>${title}</h4>
  <p class="board-vtopinfo"><span class="ptxt pdate">2026-12-11 09:30:00</span></p>
  </div></div></div>`;
const html = body => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
function clipped(body = list, text = prefix, byte = 0xec) {
  const [before, after] = body.split('모의 공지');
  return Buffer.concat([Buffer.from(before + '<span>' + text), Buffer.from([byte]), Buffer.from('..</span>' + after)]);
}
function read(bytes, article = detail, src = source) {
  return readSource(src, {}, async url => {
    if (url === src.url) return html(bytes);
    assert.equal(url, detailUrl);
    return article instanceof Response ? article : html(article);
  }, async () => {});
}

test('Silla matches the entire clipped byte sequence and list date with the same public article', async () => {
  const bytes = clipped();
  const page = await read(bytes);
  assert.equal(page.bytes, bytes.length + Buffer.byteLength(detail));
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].title, title);
  assert.equal(page.items[0].original_url, detailUrl);
  assert.equal(page.items[0].published_at, '2026-12-11');
  assert.equal(page.clippedTitle, undefined);
  await assert.rejects(decodeBody(html(bytes)), /bad_encoding/);
  const normal = await read(list, new Response(null, {status: 500}));
  assert.equal(normal.items[0].title, '모의 공지');
});

test('Silla fails closed on a different byte, title, date, missing or ambiguous original', async () => {
  for (const article of [
    detail.replace('신라', '가나'), detail.replace(prefix, '나'.repeat(39)),
    detail.replace('12-11', '12-12'), detail + detail, detail.replace('ptxt', 'other'),
    detail.replace('안내', '\uFFFD'), '<html>empty</html>',
  ]) await assert.rejects(read(clipped(), article), /metadata_mismatch/);
  await assert.rejects(read(clipped(), new Response(null, { status: 302 })), /metadata_unavailable/);
  await assert.rejects(read(clipped(), new Response(null, { status: 403 })), /blocked/);
  await assert.rejects(read(clipped(), new Response(null, { status: 429 })), /rate_limited/);
  await assert.rejects(read(clipped(), new Response(detail)), /unsupported_content_type/);
  await assert.rejects(read(clipped(), '<input type="password">' + detail), /blocked/);
});

test('the clipped-title case never permits other corruption, routes or boards', async () => {
  for (const bytes of [
    clipped(list, '가'), clipped(list, prefix, 0xff),
    Buffer.concat([clipped(), Buffer.from([0xff])]), Buffer.concat([clipped(), clipped()]),
    clipped(list.replace('모의 공지', '별도 제목').replace('</li>', '모의 공지</li>')),
    clipped(list.replace('<ol', '<!-- [SILLA-CLIPPED] --><ol')),
  ]) await assert.rejects(read(bytes), /bad_encoding/);
  await assert.rejects(read(clipped(), detail, { ...source, id: 'other' }), /bad_encoding/);
  await assert.rejects(read(clipped(), detail, { ...source, url: source.url + '&other=1' }), /bad_encoding/);
  await assert.rejects(read(clipped(list.replace('idx=10001', 'idx=10001&amp;download=1'))), /bad_detail_url/);
  await assert.rejects(read(clipped(list.replace('pCode=gnotice', 'pCode=other'))), /bad_detail_url/);
});

test('Silla validates a repeated pinned preview against the cached original and rejects a partial snapshot', async () => {
  const old = list.match(/<li class="isNotice">[\s\S]*?<\/li>/)[0]
    .replace('10001', '10002').replace('모의 공지', '이전 공지').replace('12-11', '12-09');
  const second = list.replace('</ol>', old + '</ol>');
  const state = { last_success_at: '2026-12-10T00:00:00Z' };
  let articles = 0;
  const readPages = body => readSource(source, state, async url => {
    if (url === detailUrl) { articles++; return html(detail); }
    if (url === source.url) return html(clipped());
    assert.equal(new URL(url).searchParams.get('pg'), '2');
    return html(body);
  }, async () => {});
  const page = await readPages(clipped(second));
  assert.deepEqual(page.items.map(i => i.title), [title, '이전 공지']);
  assert.equal(articles, 1);
  await assert.rejects(readPages(clipped(second.replace('12-11', '12-10'))), /metadata_mismatch/);
  await assert.rejects(readPages(clipped(second, '나'.repeat(39))), /metadata_mismatch/);
  await assert.rejects(readPages(Buffer.from([0xff])), /bad_encoding/);
});
