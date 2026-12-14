import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage } from '../src/parser.js';

const snu = { id: 'snu_main', university_id: '서울대학교', label: '일반공지',
  url: 'https://www.snu.ac.kr/snunow/notice/genernal', allowed_hosts: ['www.snu.ac.kr'], adapter: 'html',
  channels: [{ id: 'snu_main', label: '일반공지', category: '일반', campus: null }] };
const fixture = readFileSync(new URL('./fixtures/snu_main.html', import.meta.url), 'utf8');

test('SNU two-cell rows preserve their explicit full publication dates beneath three headers', () => {
  const { items } = parsePage(snu, fixture);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '[예시] 겨울 행사 안내');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[1].published_at, '2026-12-09');
  assert.equal(items[0].original_url, snu.url + '?md=v&bbsidx=1002');
  assert.deepEqual(Object.keys(items[0]).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
});

test('SNU route, row shape, identifiers and invalid dates fail closed', () => {
  for (const changed of [
    fixture.replace('<th>분류</th>', '<th>다른 열</th>'),
    fixture.replace('class="col-date"', 'class="other-date"'),
    fixture.replace('class="clip"', 'class="other-title"'),
    fixture.replace('?md=v&amp;bbsidx=1002', '?md=delete&amp;bbsidx=1002'),
    fixture.replace('bbsidx=1002', 'bbsidx=0'),
    fixture.replace('bbsidx=1002', 'bbsidx=1002&amp;bbsidx=1003'),
    fixture.replace('?md=v&amp;bbsidx=1002', '/other?md=v&amp;bbsidx=1002'),
    fixture.replace('2026. 12. 14', '2026. 02. 30'),
  ]) assert.throws(() => parsePage(snu, changed));
  assert.throws(() => parsePage({ ...snu, url: snu.url + '?md=v' }, fixture), /bad_source/);
  assert.throws(() => parsePage({ ...snu, university_id: '다른대학교' }, fixture), /bad_source/);
});

const swwu = { id: 'swwu_main', university_id: '수원여자대학교', label: '일반공지',
  url: 'https://www.swwu.ac.kr/cop/bbs/BBSMSTR_000000000001/selectBoardList.do?mn=ko',
  allowed_hosts: ['www.swwu.ac.kr'], adapter: 'html',
  channels: [{ id: 'swwu_main', label: '일반공지', category: '일반', campus: null }] };
const swwuFixture = readFileSync(new URL('./fixtures/swwu_main.html', import.meta.url), 'utf8');

test('SWWU omitted row tags retain later notices and the reviewed public menu choice', () => {
  const { items } = parsePage(swwu, swwuFixture);
  assert.equal(items.length, 2);
  assert.deepEqual(items.map(item => item.published_at), ['2026-12-14', '2026-12-09']);
  assert.deepEqual(items.map(item => new URL(item.original_url).searchParams.getAll('mn')), [['ko'], ['ko']]);
  assert.equal(new URL(items[1].original_url).searchParams.get('nttId'), '2001');
  const repaired = swwuFixture.replaceAll('mn=adm&amp;', '');
  assert.deepEqual(parsePage(swwu, repaired).items.map(item => item.canonical_key), items.map(item => item.canonical_key));
});

test('SWWU rejects changed board, unreviewed duplicate menus, incomplete columns and invalid dates', () => {
  for (const changed of [
    swwuFixture.replace('mn=adm', 'mn=other'),
    swwuFixture.replace('mn=adm', 'mn=ko'),
    swwuFixture.replace('nttId=2002', 'nttId=2002&amp;nttId=2003'),
    swwuFixture.replace('selectBoardArticle.do', 'deleteBoardArticle.do'),
    swwuFixture.replace('bbsId=BBSMSTR_000000000001', 'bbsId=BBSMSTR_000000000599'),
    swwuFixture.replace('<td>예시 부서</td>', ''),
    swwuFixture.replace('2026-12-14', '2026-02-30'),
  ]) assert.throws(() => parsePage(swwu, changed));
  assert.throws(() => parsePage({ ...swwu, url: swwu.url.replace('000001', '000599') }, swwuFixture), /bad_source/);
});

const skuniv = { id: 'skuniv_main', university_id: '서경대학교', label: '일반공지',
  url: 'https://www.skuniv.ac.kr/notice?term=%EC%9D%BC%EB%B0%98', allowed_hosts: ['www.skuniv.ac.kr'], adapter: 'html',
  channels: [{ id: 'skuniv_main', label: '일반공지', category: '일반', campus: null }] };
const skunivFixture = readFileSync(new URL('./fixtures/skuniv_main.html', import.meta.url), 'utf8');

test('Seokyeong isolates publication metadata and stable public article URLs', () => {
  const { items } = parsePage(skuniv, skunivFixture);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '[예시] 겨울 공지');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.skuniv.ac.kr/notice/3002?term=%EC%9D%BC%EB%B0%98');
  assert.deepEqual(parsePage(skuniv, skunivFixture.replaceAll('page_number=1', 'page_number=2')).items,
    items, 'return-page context must not duplicate a pinned notice');
});

test('Seokyeong fails closed for missing category, changed route, publication dates and columns', () => {
  for (const changed of [
    skunivFixture.replace('<div class="badge">일반</div>', '<div class="badge"></div>'),
    skunivFixture.replace('/notice/3002', '/notice/write'),
    skunivFixture.replace('page_number=1', 'page_number=delete'),
    skunivFixture.replace('term=%EC%9D%BC%EB%B0%98', 'term=%ED%95%99%EC%82%AC'),
    skunivFixture.replace('2026-12-14', '2026-02-30'),
    skunivFixture.replace('class="post-info"', 'class="other-info"'),
    skunivFixture.replace('<div>2026-12-14</div>', '<div>2026-12-14</div><div>2026-12-13</div>'),
  ]) assert.throws(() => parsePage(skuniv, changed));
});

const sw = { id: 'sw_main', university_id: '성운대학교', label: '일반공지',
  url: 'https://sw.ac.kr/sw/promotion/notice.do', allowed_hosts: ['sw.ac.kr'], adapter: 'html',
  channels: [{ id: 'sw_main', label: '일반공지', category: '일반', campus: null }] };
const swFixture = readFileSync(new URL('./fixtures/sw_main.html', import.meta.url), 'utf8');

test('Sungwoon preserves the publication column and excludes only the known pinned badge', () => {
  const { items } = parsePage(sw, swFixture);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '[예시] 겨울 공지');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[1].published_at, '2026-12-09');
  assert.equal(items[0].original_url, sw.url + '?mode=view&articleNo=4002&article.offset=0&articleLimit=10');
});

test('Sungwoon short dates remain bound to its reviewed board, lifespan and valid article routes', () => {
  for (const changed of [
    swFixture.replace('26.12.14</td>', '26.02.30</td>'),
    swFixture.replace('26.12.14</td>', '91.12.14</td>'),
    swFixture.replace('[공지]</span>', '[다른 상태]</span>'),
    swFixture.replace('mode=view', 'mode=download'),
    swFixture.replace('articleNo=4002', 'articleNo=0'),
    swFixture.replace('article.offset=0', 'article.offset=10'),
  ]) assert.throws(() => parsePage(sw, changed));
  assert.throws(() => parsePage({ ...sw, url: sw.url.replace('/notice.do', '/degree.do') }, swFixture), /bad_source/);
});

const kangnam = { id: 'kangnam_main', university_id: '강남대학교', label: '공지사항',
  url: 'https://web.kangnam.ac.kr/menu/f19069e6134f8f8aa7f689a4a675e66f.do',
  allowed_hosts: ['web.kangnam.ac.kr'], adapter: 'html', group: 'category', channels: [
    { id: 'kangnam_academic', label: '학사', category: '학사', campus: null },
    { id: 'kangnam_scholarship', label: '장학', category: '장학', campus: null },
    { id: 'kangnam_learning', label: '학습/상담', category: '학생생활', campus: null },
    { id: 'kangnam_career', label: '취창업', category: '취업/인턴', campus: null },
    { id: 'kangnam_other', label: '기타', category: '기타', campus: null },
  ] };
const kangnamFixture = readFileSync(new URL('./fixtures/kangnam_main.html', import.meta.url), 'utf8');

test('Kangnam projects public rows and routes only to their explicitly displayed category', () => {
  const { items } = parsePage(kangnam, kangnamFixture);
  assert.equal(items.length, 5, 'the secret row must never enter a feed');
  assert.deepEqual(items.map(item => item.channel_ids), [['kangnam_academic'], ['kangnam_scholarship'],
    ['kangnam_learning'], ['kangnam_career'], ['kangnam_other']]);
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://web.kangnam.ac.kr/menu/board/info/f19069e6134f8f8aa7f689a4a675e66f.do' +
    '?scrtWrtiYn=false&encMenuSeq=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&encMenuBoardSeq=11111111111111111111111111111111');
  for (const [label, channel] of [['학습/상담', 'kangnam_learning'], ['취창업', 'kangnam_career'], ['새 분류', 'kangnam_other']]) {
    assert.deepEqual(parsePage(kangnam, kangnamFixture.replace('class="ali">학사', `class="ali">${label}`)).items[0].channel_ids, [channel]);
  }
});

test('Kangnam rejects missing categories, malformed public flags, identifiers and dates', () => {
  for (const changed of [
    kangnamFixture.replace('class="ali">학사', 'class="ali">'),
    kangnamFixture.replace('"scrtWrtiYn":false', '"scrtWrtiYn":"false"'),
    kangnamFixture.replace('"encMenuSeq":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"', '"encMenuSeq":"/private"'),
    kangnamFixture.replace('26.12.14', '26.02.30'),
    kangnamFixture.replace('26.12.14', '45.12.14'),
  ]) assert.throws(() => parsePage(kangnam, changed));
  assert.throws(() => parsePage({ ...kangnam, group: undefined }, kangnamFixture), /bad_source/);
  assert.throws(() => parsePage({ ...kangnam, url: kangnam.url + '?searchMenuSeq=117' }, kangnamFixture), /bad_source/);
});

const sangha = { id: 'sangha_academic', university_id: '중앙승가대학교', label: '학사공지사항',
  url: 'https://www.sangha.ac.kr/SANGHA/?ACT=BOARD_NOTICE&FOR', allowed_hosts: ['www.sangha.ac.kr'], adapter: 'html',
  channels: [{ id: 'sangha_academic', label: '학사공지사항', category: '학사', campus: null }] };
const sanghaFixture = readFileSync(new URL('./fixtures/sangha_academic.html', import.meta.url), 'utf8');

test('Joong-Ang Sangha follows only its reviewed public navigation literal and isolates metadata', () => {
  const { items } = parsePage(sangha, sanghaFixture);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '[예시] 학사 안내');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.sangha.ac.kr/SANGHA/?ACT=BOARD_NOTICE&MODE=VIEW&IDX=5002&Page=1&CATEIDX=&SEARCHTEXT=');
  assert.deepEqual(items[0].channel_ids, ['sangha_academic']);
});

test('Joong-Ang Sangha rejects executable additions, changed boards, ambiguous fields and impossible dates', () => {
  for (const changed of [
    sanghaFixture.replace("');", "');otherAction();"),
    sanghaFixture.replace('ACT=BOARD_NOTICE', 'ACT=PRIVATE_BOARD'),
    sanghaFixture.replace('MODE=VIEW', 'MODE=DELETE'),
    sanghaFixture.replace('IDX=5002', 'IDX=5002&amp;IDX=5003'),
    sanghaFixture.replace('2026-12-14', '2026-02-30'),
    sanghaFixture.replace('<div></div>', '<div>2026-12-13 09:00</div>'),
  ]) assert.throws(() => parsePage(sangha, changed));
});
