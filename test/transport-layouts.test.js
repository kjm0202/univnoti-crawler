import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage } from '../src/parser.js';

const source = { id: 'koje_main', university_id: '거제대학교', label: '대학공지',
  url: 'https://www.koje.ac.kr/www/board/11', allowed_hosts: ['www.koje.ac.kr'], adapter: 'html',
  channels: [{ id: 'koje_main', label: '대학공지', category: '일반', campus: null }] };
const fixture = readFileSync(new URL('./fixtures/koje_main.html', import.meta.url), 'utf8');

test('the reviewed Geoje table retains its row header and full publication date', () => {
  const { items } = parsePage(source, fixture);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '[예시] 겨울 학사 안내');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.koje.ac.kr/www/boardview/11/1002');
  assert.deepEqual(Object.keys(items[0]).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
});

test('Geoje source, board identity, structure and publication dates fail closed when changed', () => {
  for (const changed of [
    fixture.replace('/www/boardview/11/1002', '/www/boardview/12/1002'),
    fixture.replace('<th>순번</th>', '<th>변경된 열</th>'),
    fixture.replace('<th>2</th>', '<td>2</td>'),
    fixture.replace('2026.12.14 09:00', '2026.02.30 09:00'),
  ]) assert.throws(() => parsePage(source, changed));
  assert.throws(() => parsePage({ ...source, url: source.url.replace('/11', '/12') }, fixture), /bad_source/);
});

test('Busan Womens public GET originals retain exact reviewed read parameters', () => {
  const board = { ...source, id: 'bwc_main', university_id: '부산여자대학교', label: '공지사항',
    url: 'https://www.bwc.ac.kr/sch/sub04/sub0404_list.asp', allowed_hosts: ['www.bwc.ac.kr'],
    channels: [{ id: 'bwc_main', label: '공지사항', category: '일반', campus: null }] };
  const html = readFileSync(new URL('./fixtures/bwc_main.html', import.meta.url), 'utf8');
  const { items } = parsePage(board, html);
  assert.equal(items.length, 2);
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, board.url + '?mode=read&inum=2002&page=1&s_type=&s_value=&b_type=n1&v=');
  assert.throws(() => parsePage(board, html.replace("go_view('2002')", "other_view('2002')")), /unsupported_link/);
  assert.throws(() => parsePage(board, html.replace('2026.12.14', '2026.02.30')), /bad_date/);
});

test('Woosuk general and academic lists keep separate board identities and ignore attachment columns', () => {
  for (const [id, menu] of [['woosuk_main', '171'], ['woosuk_academic', '170']]) {
    const board = { ...source, id, university_id: '우석대학교',
      url: 'https://www.woosuk.ac.kr/main/?menu=' + menu, allowed_hosts: ['www.woosuk.ac.kr'],
      channels: [{ id, label: '예시 공지', category: '일반', campus: null }] };
    const html = readFileSync(new URL(`./fixtures/${id}.html`, import.meta.url), 'utf8');
    const { items } = parsePage(board, html);
    assert.equal(items.length, 2);
    assert.equal(items[0].published_at, '2026-12-14');
    assert.equal(new URL(items[0].original_url).searchParams.get('menu'), menu);
    assert.ok(!items.some((item) => item.original_url.includes('filedown')));
    assert.throws(() => parsePage(board, html.replace('mode=view', 'mode=write')), /bad_detail_url/);
    assert.throws(() => parsePage(board, html.replace('menu=' + menu, 'menu=999')), /bad_detail_url/);
  }
});

test('the newly reachable KBU and HTUS lists continue through the production generic table parser', () => {
  for (const [id, url, host] of [
    ['kbu_main', 'https://www.kbu.ac.kr/kor/CMS/Board/Board.do?mCode=MN069', 'www.kbu.ac.kr'],
    ['htus_academic', 'https://www.htus.ac.kr/board/board.php?b_id=001', 'www.htus.ac.kr'],
  ]) {
    const board = { ...source, id, url, allowed_hosts: [host], channels: [{ id, label: '예시 공지', category: '일반', campus: null }] };
    const { items } = parsePage(board, readFileSync(new URL(`./fixtures/${id}.html`, import.meta.url), 'utf8'));
    assert.equal(items.length, 2);
    assert.equal(items[0].published_at, '2026-12-14');
    assert.equal(new URL(items[0].original_url).hostname, host);
  }
});
