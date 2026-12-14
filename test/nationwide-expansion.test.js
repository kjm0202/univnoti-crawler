import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage, SourceError } from '../src/parser.js';

const urls = {
  hsmu_main: 'https://www.hsmu.ac.kr/web/contents/HSMU40101000.do',
  dongduk_main: 'https://www.dongduk.ac.kr/www/contents/kor-noti.do',
  smu_main: 'https://www.smu.ac.kr/kor/life/notice.do',
  joongbu_main: 'https://www.joongbu.ac.kr/board.es?bid=0023&mid=a10504010000',
  seojeong_main: 'https://www.seojeong.ac.kr/main/campus-life/notice.do',
  hycu_main: 'https://www.hycu.ac.kr/user/coGrNews/go/index.do',
  sau_main: 'https://www.sau.ac.kr/sau/notice/notice.do',
};
const source = (id) => ({
  id, university_id: id, label: '공지사항', adapter: 'html', url: urls[id],
  allowed_hosts: [new URL(urls[id]).hostname],
  channels: [{ id, label: '공지사항', category: '일반', campus: null }],
});
const fixture = (id) => readFileSync(new URL(`./fixtures/${id}.html`, import.meta.url), 'utf8');
const parse = (id, html = fixture(id)) => parsePage(source(id), html).items;

test('additional university lists preserve only the notice metadata and selected board', () => {
  for (const id of Object.keys(urls)) {
    const items = parse(id);
    assert.equal(items.length, id === 'hsmu_main' ? 2 : 1, id);
    assert.equal(items[0].title, '모의 공지', id);
    assert.equal(items[0].published_at, '2026-12-11', id);
    assert.deepEqual(items[0].channel_ids, [id], id);
    assert.deepEqual(Object.keys(items[0]).sort(),
      ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title'], id);
  }
});

test('reviewed GET handlers preserve cross-board and display parameters', () => {
  const [pinned, regular] = parse('hsmu_main');
  assert.equal(pinned.original_url,
    'https://www.hsmu.ac.kr/web/contents/HSMU40101000.do?schM=view&id=10001&notice=centerNoticeBoard');
  assert.equal(regular.original_url,
    'https://www.hsmu.ac.kr/web/contents/HSMU40101000.do?schM=view&id=10002');
  assert.equal(parse('dongduk_main')[0].original_url,
    'https://www.dongduk.ac.kr/www/contents/kor-noti.do?schM=view&id=10001&etc1=100');
  assert.equal(parse('hycu_main')[0].original_url,
    'https://www.hycu.ac.kr/user/coGrNews/go/view.do?dataSeq=10001&parentSeq=10001');
});

test('HYCU requires the reviewed public GET form and rejects write or private routes', () => {
  assert.throws(() => parse('hycu_main', fixture('hycu_main').replace('name="baseForm"', 'name="baseForm" method="post"')),
    { name: SourceError.name, message: 'unverified_detail_route' });
  assert.throws(() => parse('hycu_main', '<input id="domain" value="talk">' + fixture('hycu_main')),
    { name: SourceError.name, message: 'unverified_detail_route' });
  assert.throws(() => parse('hycu_main', fixture('hycu_main').replace('./view.do', './write.do')),
    { name: SourceError.name, message: 'missing_link' });
});

test('script reconstruction rejects injected code and private article handlers', () => {
  for (const id of ['hsmu_main', 'dongduk_main']) {
    assert.throws(() => parse(id, fixture(id).replace('fn_goView(', 'unknownHandler(')),
      { name: SourceError.name, message: 'missing_link' }, id);
    assert.throws(() => parse(id, fixture(id).replace("'10001'", "'10001');dangerous('1'")),
      { name: SourceError.name, message: 'missing_link' }, id);
  }
  assert.throws(() => parse('dongduk_main', fixture('dongduk_main').replace("'N'", "'Y'")),
    { name: SourceError.name, message: 'missing_link' });
  assert.throws(() => parse('seojeong_main', fixture('seojeong_main')
    .replace('location.href=', 'window.eval=')),
  { name: SourceError.name, message: 'missing_link' });
  assert.throws(() => parse('seojeong_main', fixture('seojeong_main')
    .replace('mode=view', 'mode=delete')),
  { name: SourceError.name, message: 'missing_link' });
});

test('direct list links reject a different board or an external host', () => {
  for (const [id, before, after] of [
    ['smu_main', 'mode=view', 'mode=edit'],
    ['joongbu_main', 'bid=0023', 'bid=9999'],
    ['sau_main', 'mode=view', 'mode=list'],
  ]) {
    assert.throws(() => parse(id, fixture(id).replace(before, after)),
      { name: SourceError.name, message: 'bad_detail_url' }, id);
  }
  assert.throws(() => parse('joongbu_main', fixture('joongbu_main')
    .replace('href="/board.es', 'href="https://outside.invalid/board.es')),
  { name: SourceError.name, message: 'untrusted_url' });
  assert.throws(() => parse('sau_main', fixture('sau_main')
    .replace('href="?mode=view', 'href="/different/notice.do?mode=view')),
  { name: SourceError.name, message: 'bad_detail_url' });
});

test('a missing date fails the whole source instead of accepting malformed rows', () => {
  for (const id of Object.keys(urls)) {
    assert.throws(() => parse(id, fixture(id).replaceAll('2026-12-11', '')),
      { name: SourceError.name }, id);
  }
});
