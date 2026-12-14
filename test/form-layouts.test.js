import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePage, SourceError } from '../src/parser.js';
import { isReviewedFormJsonSource, normalizeFormIdentity } from '../src/form-layouts.js';

const urls = {
  yongin_main: 'https://www.yongin.ac.kr/cmn/board/SYSTEM_DEFAULT000001/noticeList.do',
  hscu_main: 'https://www.hscu.ac.kr/service/home/universityInfo/noticeAction.action',
  uhs_main: 'https://www.uhs.ac.kr/uhs/154/subview.do',
  inhatc_main: 'https://www.inhatc.ac.kr/kr/460/subview.do',
  eulji_main: 'https://www.eulji.ac.kr?menuno=3160',
  osan_main: 'https://www.osan.ac.kr/index.html?menuno=907',
};
const source = (id) => ({
  id, university_id: id, label: '공지사항', url: urls[id], adapter: 'html',
  allowed_hosts: [new URL(urls[id]).hostname],
  channels: [{ id, label: '공지사항', category: '일반', campus: null }],
});
const fixture = (id) => readFileSync(new URL(`./fixtures/${id}.html`, import.meta.url), 'utf8');
const parse = (id, html = fixture(id)) => parsePage(source(id), html).items;

test('verified public form layouts preserve title, date and the selected subscription', () => {
  for (const id of Object.keys(urls)) {
    const [item] = parse(id);
    assert.equal(item.title, '모의 공지', id);
    assert.equal(item.published_at, '2026-12-11', id);
    assert.deepEqual(item.channel_ids, [id], id);
    assert.deepEqual(Object.keys(item).sort(),
      ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
  }
  assert.equal(parse('yongin_main')[0].original_url,
    'https://www.yongin.ac.kr/cmn/board/SYSTEM_DEFAULT000001/10001noticeDetail.do');
  assert.equal(parse('hscu_main')[0].original_url,
    'https://www.hscu.ac.kr/service/home/universityInfo/noticeViewAction.action?mNo=1&sNo=1&seq=10001');
  assert.equal(parse('uhs_main')[0].original_url,
    'https://www.uhs.ac.kr/portalBbs/uhs/6/10001/view.do');
  assert.equal(parse('inhatc_main')[0].original_url,
    'https://www.inhatc.ac.kr/combBbs/kr/2/19/10001/view.do');
  assert.equal(parse('osan_main')[0].original_url,
    'https://www.osan.ac.kr/index.html?menuno=907&act=view&bbsno=10001');
});

test('K2 portal and combined board handlers reject other sites or function scopes', () => {
  assert.throws(() => parse('uhs_main', fixture('uhs_main').replace("'uhs', '6'", "'uhs', '7'")),
    { name: SourceError.name, message: 'missing_id' });
  assert.throws(() => parse('inhatc_main', fixture('inhatc_main').replace("'kr','2'", "'kr','3'")),
    { name: SourceError.name, message: 'missing_id' });
  assert.throws(() => parse('inhatc_main', fixture('inhatc_main').replace('jf_combBbs_view', 'jf_combBbs_delete')),
    { name: SourceError.name, message: 'missing_id' });
  const first = parse('inhatc_main')[0];
  const second = parse('inhatc_main', fixture('inhatc_main').replace("'19','10001'", "'18','10001'"))[0];
  assert.notEqual(first.canonical_key, second.canonical_key);
});

test('form handlers reject code changes, nonnumeric IDs and row metadata loss', () => {
  assert.throws(() => parse('yongin_main', fixture('yongin_main').replace('doDetail(', 'dofileDown(')),
    { name: SourceError.name, message: 'missing_id' });
  assert.throws(() => parse('yongin_main', fixture('yongin_main').replace("'10001'", "'10001');write('1'")),
    { name: SourceError.name, message: 'missing_id' });
  assert.throws(() => parse('hscu_main', fixture('hscu_main').replace('value="10001"', 'value="../write"')),
    { name: SourceError.name, message: 'missing_id' });
  for (const id of Object.keys(urls)) {
    assert.throws(() => parse(id, fixture(id).replace('2026-12-11', '')),
      { name: SourceError.name, message: id === 'osan_main' ? 'bad_date' : 'missing_date' }, id);
  }
});

test('HSCU private or missing visibility flags halt the source', () => {
  assert.throws(() => parse('hscu_main', fixture('hscu_main').replace('value="N"', 'value="Y"')),
    { name: SourceError.name, message: 'private_notice' });
  assert.throws(() => parse('hscu_main', fixture('hscu_main').replace('name="hdnBoardSecretYn"', 'name="changedFlag"')),
    { name: SourceError.name, message: 'missing_public_flag' });
});

test('a form layout cannot be reused for an unreviewed list endpoint', () => {
  for (const id of Object.keys(urls)) {
    const input = { ...source(id), url: urls[id] + '?differentBoard=1' };
    assert.throws(() => parsePage(input, fixture(id)),
      { name: SourceError.name, message: 'unreviewed_form_source' }, id);
  }
});

function widgetTag(skin, board = '568') {
  const xml = Buffer.from(`<call type="board" no="${board}" skin="${skin}"></call>`);
  const prefix = Buffer.from([0xac, 0xed, 0, 5, 0x74, 0, 0]);
  prefix.writeUInt16BE(xml.length, 5);
  return Buffer.concat([prefix, xml]).toString('base64');
}

test('Eulji preserves the public widget context but a skin change does not create a new notice', () => {
  const input = fixture('eulji_main');
  const originalTag = /name="ztag" value="([^"]+)"/.exec(input)[1];
  const first = parse('eulji_main', input)[0];
  const second = parse('eulji_main', input.replace(originalTag, widgetTag('synthetic_v2')))[0];
  assert.notEqual(first.original_url, second.original_url);
  assert.equal(first.canonical_key, second.canonical_key);
  assert.equal(new URL(first.original_url).searchParams.get('ztag'), originalTag);
  const unrelated = new URL('https://www.eulji.ac.kr/index.html?menuno=999&act=view&bbsno=10001&ztag=kept');
  assert.equal(normalizeFormIdentity(source('eulji_main'), unrelated).searchParams.get('ztag'), 'kept');
  const otherSource = new URL(first.original_url);
  assert.equal(normalizeFormIdentity(source('osan_main'), otherSource).searchParams.get('ztag'), originalTag);
});

test('public form adapters reject write actions and unreviewed serialized widgets', () => {
  for (const id of ['eulji_main', 'osan_main']) {
    assert.throws(() => parse(id, fixture(id).replace("'view'", "'write'")),
      { name: SourceError.name, message: 'missing_id' }, id);
  }
  const input = fixture('eulji_main');
  const originalTag = /name="ztag" value="([^"]+)"/.exec(input)[1];
  assert.throws(() => parse('eulji_main', input.replace(originalTag, widgetTag('synthetic', '999'))),
    { name: SourceError.name, message: 'unreviewed_widget' });
  const objectTag = Buffer.from([0xac, 0xed, 0, 5, 0x73, 0, 1, 0]).toString('base64');
  assert.throws(() => parse('eulji_main', input.replace(originalTag, objectTag)),
    { name: SourceError.name, message: 'unreviewed_widget' });
});

const ajaxSchools = {
  sdu_main: ['www.sdu.ac.kr', '/ko/cms/FR_CON/index.do?MENU_ID=1310',
    '/ajaxf/FR_BBS_SVC/BBSViewList.do', '/ko/cms/FR_BBS_CON/BoardView.do', '1310', '7', '10'],
  kiwu_main: ['www.kiwu.ac.kr', '/ko/cms/FR_CON/index.do?MENU_ID=310',
    '/ajaxf/FR_BBS_SVC/BBSViewList.do', '/ko/cms/FR_BBS_CON/BoardView.do', '310', '1', '20'],
  shu_main: ['www.shu.ac.kr', '/cms/FrCon/index.do?MENU_ID=1800',
    '/ajaxf/FrBoardSvc/bbsViewList.do', '/cms/FrBoardCon/boardView.do', '1800', '29', '15'],
  daelim_academic: ['www.daelim.ac.kr', '/cms/FrCon/index.do?MENU_ID=900',
    '/ajaxf/FrBoardSvc/BBSViewList.do', '/cms/FrBoardCon/BoardView.do', '900', '8', '15'],
  shingu_main: ['www.shingu.ac.kr', '/cms/FR_CON/index.do?MENU_ID=1400',
    '/ajaxf/FR_BBS_SVC/BBSViewList.do', '/cms/FR_BBS_CON/BoardView.do', '1400', '4', '20'],
  koreacu_main: ['www.koreacu.ac.kr', '/cms/FrCon/index.do?MENU_ID=260',
    '/ajaxf/FrBoardSvc/bbsViewList.do', '/cms/FrBoardCon/boardView.do', '260', '7', '10'],
  koreacu_academic: ['www.koreacu.ac.kr', '/cms/FrCon/index.do?MENU_ID=270',
    '/ajaxf/FrBoardSvc/bbsViewList.do', '/cms/FrBoardCon/boardView.do', '270', '8', '10'],
};
function jsonSource(id) {
  const [host, board, list, , menu, sequence, per] = ajaxSchools[id];
  const fields = {
    pageNo: '1', pagePerCnt: per, MENU_ID: menu, CONTENTS_NO: '', SITE_NO: '2',
    BOARD_SEQ: sequence, SEARCH_FLD: '',
  };
  if (id === 'shu_main') Object.assign(fields, { CATE_SEQ: '', SHOWTYPE: '' });
  if (id === 'shingu_main') fields.SEARCH = '';
  if (id.startsWith('koreacu_')) Object.assign(fields, { SEARCH_FLD: 'SUBJECT', SEARCH: '' });
  if (id === 'koreacu_main') fields.CATE_SEQ = '';
  const result = {
    id, university_id: id.startsWith('sdu_') ? '서울디지털대학교' : id,
    label: '공지사항', adapter: 'json', allowed_hosts: [host],
    board_url: 'https://' + host + board, url: 'https://' + host + list,
    channels: [{ id, label: '공지사항', category: '일반', campus: null }],
  };
  if (id === 'shu_main' || id.startsWith('koreacu_')) result.request = { method: 'POST', encoding: 'form', fields };
  else result.url += '?' + new URLSearchParams(fields);
  return result;
}
const jsonFixture = (id) => JSON.parse(readFileSync(new URL(`./fixtures/${id}.json`, import.meta.url), 'utf8'));
const parseJson = (id, payload = jsonFixture(id), input = jsonSource(id)) => parsePage(input, JSON.stringify(payload)).items;

test('public AJAX layouts emit only metadata and the verified original reader route', () => {
  for (const id of Object.keys(ajaxSchools)) {
    const [host, , , view, menu, sequence] = ajaxSchools[id];
    const [item] = parseJson(id);
    assert.equal(item.title, '모의 & 공지', id);
    assert.equal(item.published_at, '2026-12-11', id);
    assert.deepEqual(item.channel_ids, [id], id);
    assert.equal(item.original_url, 'https://' + host + view + '?'
      + new URLSearchParams({ MENU_ID: menu, SITE_NO: '2', BOARD_SEQ: sequence, BBS_SEQ: '10001' }), id);
    assert.deepEqual(Object.keys(item).sort(),
      ['canonical_key', 'channel_ids', 'original_url', 'published_at', 'title']);
    assert.doesNotMatch(JSON.stringify(item), /SYNTHETIC_BODY|PRIVATE_FIELD|example\.invalid/);
  }
});

test('AJAX menu, board, route case, request method and form fields cannot cross source boundaries', () => {
  for (const id of Object.keys(ajaxSchools)) {
    const input = jsonSource(id);
    assert.equal(isReviewedFormJsonSource(input), true);
    assert.equal(isReviewedFormJsonSource({ ...input, url: input.url + '&BOARD_SEQ=999' }), false);
    assert.throws(() => parseJson(id, undefined, { ...input, board_url: input.board_url + '0' }),
      { name: SourceError.name, message: 'json_source_mismatch' }, id);
    assert.throws(() => parseJson(id, undefined, { ...input, url: input.url.replace('ViewList', 'Write') }),
      { name: SourceError.name, message: 'json_source_mismatch' }, id);
    const wrongBoard = jsonFixture(id);
    wrongBoard.data.list[0].BOARD_SEQ = '999';
    assert.throws(() => parseJson(id, wrongBoard), { name: SourceError.name, message: 'bad_json_schema' }, id);
  }
  const post = jsonSource('shu_main');
  for (const request of [undefined, { ...post.request, method: 'GET' },
    { ...post.request, fields: { ...post.request.fields, BOARD_SEQ: '30' } },
    { ...post.request, fields: { ...post.request.fields, PWD: '' } }]) {
    assert.equal(isReviewedFormJsonSource({ ...post, request }), false);
    assert.throws(() => parseJson('shu_main', undefined, { ...post, request }),
      { name: SourceError.name, message: 'json_source_mismatch' });
  }
});

test('AJAX private, disabled and external-link rows never enter notifications', () => {
  for (const [key, value] of [['SECRET_YN', 'Y'], ['USE_YN', 'N'], ['LINK_URL_YN', 'Y']]) {
    const payload = jsonFixture('kiwu_main');
    payload.data.list.push({ ...payload.data.list[0], BBS_SEQ: 10002, [key]: value, SUBJECT: 'not public' });
    assert.equal(parseJson('kiwu_main', payload).length, 1);
    payload.data.list.shift();
    assert.throws(() => parseJson('kiwu_main', payload), { name: SourceError.name, message: 'unexpected_count' });
  }
  const missing = jsonFixture('shu_main');
  delete missing.data.list[0].SECRET_YN;
  assert.throws(() => parseJson('shu_main', missing), { name: SourceError.name, message: 'bad_public_flag' });
});

test('AJAX dates require an explicit full year and IDs cannot inject a reader route', () => {
  const missing = jsonFixture('shingu_main');
  missing.data.list[0].WRITE_DATE = '26.12.11';
  assert.throws(() => parseJson('shingu_main', missing),
    { name: SourceError.name, message: 'missing_full_year_date' });
  const invalid = jsonFixture('daelim_academic');
  invalid.data.list[0].WRITE_DATE = '2026.02.30';
  assert.throws(() => parseJson('daelim_academic', invalid), { name: SourceError.name, message: 'bad_date' });
  const payload = jsonFixture('kiwu_main');
  for (const value of ['10001&act=write', '../10001', -1, 2 ** 53]) {
    payload.data.list[0].BBS_SEQ = value;
    assert.throws(() => parseJson('kiwu_main', payload), { name: SourceError.name, message: 'missing_id' });
  }
});

test('the same Koreacu API endpoint keeps general and academic boards separate', () => {
  const general = jsonSource('koreacu_main');
  const academic = jsonSource('koreacu_academic');
  assert.equal(general.url, academic.url);
  assert.notDeepEqual(general.request, academic.request);
  assert.notEqual(parseJson('koreacu_main')[0].canonical_key, parseJson('koreacu_academic')[0].canonical_key);
  assert.throws(() => parseJson('koreacu_main', undefined, { ...general, request: academic.request }),
    { name: SourceError.name, message: 'json_source_mismatch' });
});

test('the SDU academic reader access gate keeps that source outside production adapters', () => {
  const held = { ...jsonSource('sdu_main'), id: 'sdu_academic' };
  held.url = held.url.replace('MENU_ID=1310', 'MENU_ID=1320').replace('BOARD_SEQ=7', 'BOARD_SEQ=584');
  held.board_url = held.board_url.replace('MENU_ID=1310', 'MENU_ID=1320');
  assert.equal(isReviewedFormJsonSource(held), false);
  assert.throws(() => parsePage(held, JSON.stringify(jsonFixture('sdu_main'))),
    { name: SourceError.name, message: 'unsupported_json_source' });
});
