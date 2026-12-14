import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parsePage } from '../src/parser.js';

const hasDiscovery = existsSync(new URL('../../discovery/round3_menus.mjs', import.meta.url));
const { verifySource } = hasDiscovery ? await import('../../discovery/round3_menus.mjs') : {};

const source = { id: 'syu_main', university_id: '삼육대학교', label: '공지사항',
  url: 'https://www.syu.ac.kr/sahmyook/notice/', allowed_hosts: ['www.syu.ac.kr'], adapter: 'html',
  channels: [{ id: 'syu_main', label: '공지사항', category: '일반', campus: null }] };
const body = readFileSync(new URL('./fixtures/syu_main.html', import.meta.url), 'utf8');

test('reviewed mixed TH/TD notice rows preserve title/date and omit paging state', () => {
  const result = parsePage(source, body);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].title, '합성 공지 안내');
  assert.equal(result.items[0].published_at, '2026-12-14');
  assert.equal(result.items[0].original_url, 'https://www.syu.ac.kr/blog/synthetic-campus-notice/');
  assert.equal(parsePage(source, body.replace('pageds=1', 'pageds=9')).items[0].canonical_key, result.items[0].canonical_key);
});

test('reviewed layout rejects source route and original endpoint mismatches', () => {
  assert.throws(() => parsePage({ ...source, url: 'https://www.syu.ac.kr/another/' }, body), /unverified_list_route/);
  assert.throws(() => parsePage({ ...source, university_id: '다른대학교' }, body), /unverified_list_route/);
  assert.throws(() => parsePage(source, body.replace('/blog/synthetic-campus-notice/', '/private/synthetic-campus-notice/')), /bad_detail_url/);
  assert.throws(() => parsePage(source, body.replace('/blog/synthetic-campus-notice/', 'https://outside.invalid/blog/synthetic-campus-notice/')), /untrusted_url/);
});

const pcu = { id: 'pcu_main', university_id: '배재대학교', label: '일반공지',
  url: 'https://www.pcu.ac.kr/kor/article/Notify_1', allowed_hosts: ['www.pcu.ac.kr'], adapter: 'html',
  channels: [{ id: 'pcu_main', label: '일반공지', category: '일반', campus: null }] };
const pcuBody = readFileSync(new URL('./fixtures/pcu_main.html', import.meta.url), 'utf8');

test('reviewed public article.view GET navigation is bound to the actual board', () => {
  const items = parsePage(pcu, pcuBody).items;
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '합성 일반공지 안내');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.pcu.ac.kr/kor/article/Notify_1/120001');
  const academic = { ...pcu, id: 'pcu_academic', url: pcu.url.replace('Notify_1', 'Haksa_1'),
    channels: [{ id: 'pcu_academic', label: '학사공지', category: '학사', campus: null }] };
  assert.equal(parsePage(academic, pcuBody.replaceAll('Notify_1', 'Haksa_1')).items[0].original_url,
    'https://www.pcu.ac.kr/kor/article/Haksa_1/120001');
});

test('reviewed public article.view rejects changed forms, handlers and nonnumeric IDs', () => {
  assert.throws(() => parsePage(pcu, pcuBody.replace('action="/kor/article/Notify_1"', 'action="/kor/article/Haksa_1"')), /unverified_detail_route/);
  assert.throws(() => parsePage(pcu, pcuBody.replace('article.view', 'article.remove')), /missing_link/);
  assert.throws(() => parsePage(pcu, pcuBody.replace("'120001'", "'../private'")), /missing_link/);
});

const hanil = { id: 'hanil_main', university_id: '한일장신대학교', label: '일반공지',
  url: 'https://www.hanil.ac.kr/portal/bbs/article_list.ajax',
  board_url: 'https://www.hanil.ac.kr/portal/default/bbs/list.do?menuId=M0004000100030000',
  allowed_hosts: ['www.hanil.ac.kr'], adapter: 'json',
  request: { method: 'POST', encoding: 'form', fields: { pageIndex: '1', pageSize: '15', searchCondition: '1', searchKeyword: '',
    boardId: 'BBS00000000000000142', menuId: 'M0004000100030000', departmentCd: '', administrationDepartmentCd: '', answerCd: '', classificationCd: '', date: '' } },
  channels: [{ id: 'hanil_main', label: '일반공지', category: '일반', campus: null }] };
const hanilBody = readFileSync(new URL('./fixtures/hanil_main.json', import.meta.url), 'utf8');

test('reviewed pmAjax list returns only public metadata and full publication dates', () => {
  const items = parsePage(hanil, hanilBody).items;
  assert.equal(items.length, 2);
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.hanil.ac.kr/portal/default/bbs/view.do?menuId=M0004000100030000&boardSeq=101');
  assert.deepEqual(Object.keys(items[0]).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
});

test('reviewed pmAjax list rejects board, request, success and privacy ambiguity', () => {
  assert.throws(() => parsePage({ ...hanil, request: { ...hanil.request, fields: { ...hanil.request.fields, boardId: 'BBS00000000000000100' } } }, hanilBody), /unverified_list_route/);
  assert.throws(() => parsePage(hanil, hanilBody.replace('"isSuccess":true', '"isSuccess":false')), /bad_json_list/);
  assert.throws(() => parsePage(hanil, hanilBody.replace('"secretYn":"N"', '"secretYn":"unknown"')), /bad_json_item/);
  assert.throws(() => parsePage(hanil, hanilBody.replace('"boardId":"BBS00000000000000142"', '"boardId":"BBS00000000000000100"')), /bad_json_item/);
  assert.throws(() => parsePage(hanil, hanilBody.replace('20261214', '20261314')), /bad_date/);
});

const gimhae = { id: 'gimhae_academic', university_id: '김해대학교', label: '학사공지',
  url: 'https://www.gimhae.ac.kr/api/site/board/posts?WebsiteSeq=11&BoardSeq=45&SchColumn=SC3&SchValue=&RecordCount=10&CurrentPageNumber=1&UseAllRows=false&BoardType=001',
  board_url: 'https://www.gimhae.ac.kr/www/board/45', allowed_hosts: ['www.gimhae.ac.kr'], adapter: 'json',
  channels: [{ id: 'gimhae_academic', label: '학사공지', category: '학사', campus: null }] };
const gimhaeBody = readFileSync(new URL('./fixtures/gimhae_academic.json', import.meta.url), 'utf8');

test('reviewed Vue list uses full titles and skips secret, link and pending rows', () => {
  const items = parsePage(gimhae, gimhaeBody).items;
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '합성 학사공지 안내');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.gimhae.ac.kr/www/board/postview/45/101');
  assert.deepEqual(Object.keys(items[0]).sort(), ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
  assert.throws(() => parsePage(gimhae, gimhaeBody.replace('"IsApprReq":true', '"IsApprReq":false')), /unexpected_count/);
});

test('reviewed Vue list rejects source/row mismatches and unknown public flags', () => {
  assert.throws(() => parsePage({ ...gimhae, url: gimhae.url.replace('BoardSeq=45', 'BoardSeq=46') }, gimhaeBody), /unverified_list_route/);
  assert.throws(() => parsePage(gimhae, gimhaeBody.replace('"WebsiteSeq":"11"', '"WebsiteSeq":"12"')), /bad_json_item/);
  assert.throws(() => parsePage(gimhae, gimhaeBody.replace('"IsSecret":false', '"IsSecret":null')), /bad_json_item/);
  assert.throws(() => parsePage(gimhae, gimhaeBody.replace('2026-12-14', '26-12-14')), /bad_json_item/);
});

const bufs = { id: 'bufs_main', university_id: '부산외국어대학교', label: '일반공지',
  url: 'https://www.bufs.ac.kr/bbs/board.php?bo_table=notice_uni', allowed_hosts: ['www.bufs.ac.kr'],
  adapter: 'html', identity: 'gnuboard', channels: [{ id: 'bufs_main', label: '일반공지', category: '일반', campus: null }] };
const bufsBody = readFileSync(new URL('./fixtures/bufs_main.html', import.meta.url), 'utf8');

test('reviewed BUFS list keeps direct articles and omits explicit standalone-page links', () => {
  const items = parsePage(bufs, bufsBody).items;
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '합성 일반공지 안내');
  assert.equal(items[0].published_at, '2026-12-14');
  assert.equal(items[0].original_url, 'https://www.bufs.ac.kr/bbs/board.php?bo_table=notice_uni&wr_id=1002');
  assert.equal(items[1].title, '합성 행사 안내');
});

test('reviewed BUFS link classification rejects other boards and action URLs', () => {
  assert.throws(() => parsePage({ ...bufs, url: bufs.url.replace('notice_uni', 'other') }, bufsBody), /unverified_list_route/);
  assert.throws(() => parsePage(bufs, bufsBody.replace('link.php?bo_table=notice_uni', 'link.php?bo_table=other')), /bad_detail_url/);
  assert.throws(() => parsePage(bufs, bufsBody.replace('no=1', 'no=1&amp;w=delete')), /bad_detail_url/);
  assert.throws(() => parsePage(bufs, bufsBody.replace('board.php?bo_table=notice_uni', 'write.php?bo_table=notice_uni')), /bad_detail_url/);
});

const probeSource = { id: 'round3_metadata_fixture', university_id: '합성대학교', label: '합성 공지',
  url: 'https://fixture.ac.kr/list', allowed_hosts: ['fixture.ac.kr'], adapter: 'html',
  channels: [{ id: 'round3_metadata_fixture', label: '합성 공지', category: '일반', campus: null }] };
const probeList = '<html><body><table><thead><tr><th>제목</th><th>게시일</th></tr></thead><tbody>'
  + '<tr><td><a href="/article/101">합성 공지 안내</a></td><td>2026-12-14</td></tr></tbody></table></body></html>';
const probeReader = '<html><head></head><body><h1>합성 공지 안내</h1><time>2026-12-14</time></body></html>';
const probeFetch = (list, reader, headers = {}) => async url => new Response(
  new URL(url).pathname === '/list' ? list : reader,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', ...(new URL(url).pathname === '/list' ? {} : headers) } }
);

test('original confirmation never promotes an undated list through a custom proof', { skip: !hasDiscovery }, async () => {
  const check = await verifySource(probeSource, probeFetch(probeList.replace('<th>게시일</th>', '<th>기타</th>'), probeReader),
    { detailMetadata: () => ({ title_matches: true, date_matches: true }) });
  assert.equal(check.dated, 0);
  assert.equal(check.original_check, false);
});

test('original confirmation respects both response and HTML robots restrictions', { skip: !hasDiscovery }, async () => {
  await assert.rejects(() => verifySource(probeSource, probeFetch(probeList, probeReader,
    { 'X-Robots-Tag': 'nofollow' })), /blocked/);
  await assert.rejects(() => verifySource(probeSource, probeFetch(probeList,
    probeReader.replace('<head>', '<head><meta name="robots" content="noindex">'))), /blocked/);
});
