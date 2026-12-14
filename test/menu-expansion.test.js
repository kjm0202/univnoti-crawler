import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseList, SourceError } from '../src/parser.js';

const urls = {
  acts_main: 'https://www.acts.ac.kr/modules/board/bd_list.asp?id=board_notice&left=unilife4_1',
  korea_academic: 'https://www.korea.ac.kr/ko/567/subview.do',
  bdu_main: 'https://www.bdu.ac.kr/bduhome/sub03_06_01.do',
  msu_main: 'https://www.msu.ac.kr/base/board/list?boardManagementNo=1307&menuLevel=2&menuNo=454',
  catholic_academic: 'https://www.catholic.ac.kr/ko/campuslife/notice.do?mode=list&srCategoryId=21',
  chongshin_main: 'https://www.csu.ac.kr/main/plaza/notice.do',
  dcu_main: 'https://www.dcu.ac.kr/dcuLife/notice_0101.htm',
  yewon_main: 'https://www.yewon.ac.kr/main/?menu=191',
  kaya_main: 'https://www.kaya.ac.kr/Home/BBSList.mbz?action=MAPP_0000000015',
  yc_main: 'https://www.yc.ac.kr/www/yc-notice.do',
  yuhan_main: 'https://www.yuhan.ac.kr/bbs/data/list.do?menu_idx=3160',
  ssu_main: 'https://scatch.ssu.ac.kr/%ea%b3%b5%ec%a7%80%ec%82%ac%ed%95%ad/',
  hanseo_main: 'https://www.hanseo.ac.kr/boardCnts/list.do?boardID=299&m=040102&s=hs',
  bnue_academic: 'https://www.bnue.ac.kr/board/community01_02',
  chugye_main: 'https://www.chugye.ac.kr/mbs/university/jsp/board/list.jsp?boardId=6784&id=university_050100000000',
  sch_main: 'https://home.sch.ac.kr/sch/06/010100.jsp',
  sunlin_main: 'https://www.sunlin.ac.kr/community/notice',
  jtu_main: 'https://jtu.ac.kr/pages/sub.htm?nav_code=jtu1728882062',
  cntu_main: 'https://www.cntu.ac.kr/board.es?mid=a20601080000&bid=0011',
  ikw_main: 'https://www.ikw.ac.kr/board/list.tc?mn=2576&mngNo=1&pageSeq=1715',
  hoseo_main: 'https://www.hoseo.ac.kr/Home/BBSList.mbz?action=MAPP_1708240139&schCategorycode=CTG_17082400011',
};
const source = (id) => ({id, university_id: ({yc_main:'연암공과대학교',yuhan_main:'유한대학교'})[id] ?? id, label: '공지사항', adapter: 'html',
  url: urls[id], allowed_hosts: [new URL(urls[id]).hostname],
  channels: [{id, label: '공지사항', category: '일반', campus: null}]});
const fixture = (id) => readFileSync(new URL('./fixtures/' + id + '.html', import.meta.url), 'utf8');
const parse = (id, body = fixture(id)) => parseList(source(id), body);

test('official menu layouts extract title, date, original URL and exact channel only', () => {
  for (const id of Object.keys(urls)) {
    const posts = parse(id);
    assert.equal(posts.length, id === 'sunlin_main' ? 2 : 1, id);
    assert.equal(posts[0].title, '모의 공지', id);
    assert.equal(posts[0].published_at, '2026-12-11', id);
    assert.deepEqual(posts[0].channel_ids, [id], id);
    assert.deepEqual(Object.keys(posts[0]).sort(),
      ['canonical_key','channel_ids','original_url','published_at','title'], id);
  }
  assert.equal(parse('sunlin_main')[1].published_at, null);
});

test('reviewed GET forms are required and private or injected handlers are rejected', () => {
  for (const id of ['ikw_main', 'hoseo_main', 'kaya_main', 'yuhan_main']) {
    assert.throws(() => parse(id, fixture(id).replace('method="get"', 'method="post"')),
      {name: SourceError.name, message: 'unverified_detail_route'});
    assert.throws(() => parse(id, fixture(id).replace(');', ');dangerous();')),
      {name: SourceError.name, message: 'missing_link'});
  }
  assert.throws(() => parse('ikw_main', fixture('ikw_main').replace('value="1"', 'value="2"')),
    {name: SourceError.name, message: 'unverified_detail_route'});
  assert.equal(new URL(parse('ikw_main')[0].original_url).pathname, '/board/detail.tc');
  assert.equal(new URL(parse('hoseo_main')[0].original_url).pathname, '/Home//BBSView.mbz');
});

test('direct routes reject a different board, write operations or untrusted hosts', () => {
  for (const [id, before, after] of [
    ['chugye_main', 'boardId=6784', 'boardId=9999'],
    ['sch_main', 'board_no=20090723152156588979', 'board_no=9999'],
    ['sunlin_main', 'mode=view', 'mode=write'],
    ['cntu_main', 'bid=0011', 'bid=9999'],
    ['jtu_main', 'mode=view', 'mode=delete'],
  ]) {
    assert.throws(() => parse(id, fixture(id).replace(before, after)),
      {name: SourceError.name, message: 'bad_detail_url'}, id);
  }
  assert.throws(() => parse('cntu_main', fixture('cntu_main').replace('href="/board.es',
    'href="https://outside.invalid/board.es')), {name: SourceError.name, message: 'untrusted_url'});
});

test('JTU encoded navigation must identify the reviewed notice board', () => {
  const body = fixture('jtu_main');
  const encoded = /mv_data=([^|]+)\|\|/.exec(body)[1];
  const wrong = Buffer.from(Buffer.from(encoded, 'base64').toString('utf8')
    .replace('code=notice001', 'code=private001')).toString('base64');
  assert.throws(() => parse('jtu_main', body.replace(encoded, wrong)),
    {name: SourceError.name, message: 'bad_detail_url'});
});

test('reviewed layouts reject missing date metadata when their markup changes', () => {
  const generic = new Set(['bdu_main', 'msu_main', 'catholic_academic', 'chongshin_main']);
  for (const id of Object.keys(urls).filter(id => !generic.has(id))) {
    const body = fixture(id).replaceAll('2026-12-11 10:20:30', '').replaceAll('2026-12-11', '')
      .replaceAll('2026/12/11', '').replaceAll('2026.12.11', '').replaceAll('26.12.11', '');
    assert.throws(() => parse(id, body), {name: SourceError.name}, id);
  }
});

test('render timestamps, total page counts and list filters never change article identity', () => {
  const acts = parse('acts_main')[0];
  const changedCount = parse('acts_main', fixture('acts_main').replace('Pagecount=100', 'Pagecount=101'))[0];
  assert.equal(acts.canonical_key, changedCount.canonical_key);
  assert.equal(new URL(acts.original_url).searchParams.has('Pagecount'), false);
  const a = parse('dcu_main')[0];
  const b = parse('dcu_main', fixture('dcu_main').replace('2026-12-11T01%3A02%3A03', '2026-12-12T02%3A03%3A04'))[0];
  assert.equal(a.canonical_key, b.canonical_key);
  assert.equal(new URL(a.original_url).searchParams.has('PageVersion'), false);
  const original = parse('ssu_main')[0];
  const changed = parse('ssu_main', fixture('ssu_main').replace('category=general', 'category=academic').replace('paged=1', 'paged=2'))[0];
  assert.equal(original.canonical_key, changed.canonical_key);
  assert.equal(new URL(original.original_url).searchParams.size, 1);
});

test('private article handlers and another board cannot be converted into a public URL', () => {
  assert.throws(() => parse('korea_academic', fixture('korea_academic').replace("'2','ko'", "'3','ko'")),
    {name: SourceError.name, message: 'missing_link'});
  assert.throws(() => parse('korea_academic', fixture('korea_academic').replace('/portalBoard/ko/portalBoardList.do', '/portalBoard/private/list.do')),
    {name: SourceError.name, message: 'unverified_detail_route'});
  assert.throws(() => parse('hanseo_main', fixture('hanseo_main').replace("'null'", "'Y'")),
    {name: SourceError.name, message: 'missing_link'});
  assert.throws(() => parse('yuhan_main', fixture('yuhan_main').replace('fn_view(', 'fn_viewSecu(')),
    {name: SourceError.name, message: 'missing_link'});
  assert.throws(() => parse('bnue_academic', fixture('bnue_academic').replace('data-board-id="BOARD_000000105"', 'data-board-id="BOARD_000000999"')),
    {name: SourceError.name, message: 'bad_detail_url'});
});

