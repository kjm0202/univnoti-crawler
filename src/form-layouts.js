import { decode } from 'html-entities';

// Public list forms whose resulting detail URL has also been checked with a
// fresh, unauthenticated GET. Never execute handlers or submit a mutation here.
function publicWidgetTag(row, requireValue) {
  const tag = row.closest('form#frontBoardVo')?.querySelector('input[name="ztag"]')?.getAttribute('value');
  requireValue(typeof tag === 'string' && /^[A-Za-z0-9+/]{1,680}={0,2}$/.test(tag), 'missing_widget');
  const bytes = Buffer.from(tag, 'base64');
  requireValue(bytes.length >= 8 && bytes.length <= 512 && bytes.toString('base64') === tag
    && bytes.subarray(0, 5).equals(Buffer.from([0xac, 0xed, 0, 5, 0x74]))
    && bytes.readUInt16BE(5) === bytes.length - 7, 'unreviewed_widget');
  // Decode only the observed serialized STRING, never a Java object stream.
  // This is a public board widget descriptor, not an account/session token.
  const xml = bytes.subarray(7).toString('utf8');
  requireValue(/^<call type="board" no="568" skin="[A-Za-z0-9_-]{1,64}"><\/call>$/.test(xml), 'unreviewed_widget');
  return tag;
}

function publicFormViewId(anchor, requireValue) {
  const click = anchor?.getAttribute('onclick');
  return requireValue(/^return submitForm\(this,\s*'view',\s*(\d{1,20})\);?$/.exec(click ?? ''), 'missing_id')[1];
}

const layouts = new Map([
  ['yongin_main', {
    listUrl: 'https://www.yongin.ac.kr/cmn/board/SYSTEM_DEFAULT000001/noticeList.do',
    rows: '.tbl-list.linktxt table tbody tr',
    title: 'td.alL a',
    date: 'td:nth-child(7)',
    link: (row, requireValue) => {
      const click = row.querySelector('td.alL a')?.getAttribute('onclick');
      const id = requireValue(/^doDetail\('(\d{1,20})'\);?$/.exec(click ?? ''), 'missing_id')[1];
      return '/cmn/board/SYSTEM_DEFAULT000001/' + id + 'noticeDetail.do';
    },
    route: (url) => /^\/cmn\/board\/SYSTEM_DEFAULT000001\/\d{1,20}noticeDetail\.do$/.test(url.pathname)
      && !url.search && !url.hash,
  }],
  ['hscu_main', {
    listUrl: 'https://www.hscu.ac.kr/service/home/universityInfo/noticeAction.action',
    rowInputs: 'input[name="hdnSeq"]',
    title: 'td.text_left .txt_line a',
    date: 'td:nth-child(3)',
    link: (row, requireValue) => {
      const secret = requireValue(row.querySelector('input[name="hdnBoardSecretYn"]'), 'missing_public_flag');
      requireValue(['', 'N'].includes(secret.getAttribute('value')), 'private_notice');
      const id = row.querySelector('input[name="hdnSeq"]')?.getAttribute('value');
      requireValue(/^\d{1,20}$/.test(id ?? ''), 'missing_id');
      return '/service/home/universityInfo/noticeViewAction.action?mNo=1&sNo=1&seq=' + id;
    },
    route: (url) => url.pathname === '/service/home/universityInfo/noticeViewAction.action'
      && url.searchParams.get('mNo') === '1' && url.searchParams.get('sNo') === '1'
      && /^\d{1,20}$/.test(url.searchParams.get('seq') ?? '')
      && [...url.searchParams.keys()].every((key) => ['mNo', 'sNo', 'seq'].includes(key)),
  }],
  ['uhs_main', {
    listUrl: 'https://www.uhs.ac.kr/uhs/154/subview.do',
    rows: 'div.tableWrap table tbody tr',
    title: 'td.al-left a',
    date: 'td.TdDate',
    link: (row, requireValue) => {
      const click = row.querySelector('td.al-left a')?.getAttribute('onclick');
      const id = requireValue(/^jf_view\('uhs',\s*'6',\s*'(\d{1,20})'\);?$/.exec(click ?? ''), 'missing_id')[1];
      return '/portalBbs/uhs/6/' + id + '/view.do';
    },
    route: (url) => /^\/portalBbs\/uhs\/6\/\d{1,20}\/view\.do$/.test(url.pathname)
      && !url.search && !url.hash,
  }],
  ['inhatc_main', {
    listUrl: 'https://www.inhatc.ac.kr/kr/460/subview.do',
    rows: '#_combBbs table.board-table tbody tr',
    title: 'td.td-subject a',
    date: 'td.td-date',
    link: (row, requireValue) => {
      const href = row.querySelector('td.td-subject a')?.getAttribute('href');
      const match = requireValue(
        /^javascript:jf_combBbs_view\('kr','2','(\d{1,20})','(\d{1,20})'\);?$/.exec(href ?? ''), 'missing_id');
      return '/combBbs/kr/2/' + match[1] + '/' + match[2] + '/view.do';
    },
    route: (url) => /^\/combBbs\/kr\/2\/\d{1,20}\/\d{1,20}\/view\.do$/.test(url.pathname)
      && !url.search && !url.hash,
  }],
  ['eulji_main', {
    listUrl: 'https://www.eulji.ac.kr?menuno=3160',
    rows: '#frontBoardVo table.board-list tbody tr',
    title: 'td.subject a',
    date: 'td:nth-child(5)',
    link: (row, requireValue) => {
      const id = publicFormViewId(row.querySelector('td.subject a'), requireValue);
      return '/index.html?' + new URLSearchParams({
        menuno: '3160', act: 'view', bbsno: id, ztag: publicWidgetTag(row, requireValue),
      });
    },
    route: (url) => url.pathname === '/index.html' && url.searchParams.get('menuno') === '3160'
      && url.searchParams.get('act') === 'view' && /^\d{1,20}$/.test(url.searchParams.get('bbsno') ?? '')
      && [...url.searchParams.keys()].every((key) => ['menuno', 'act', 'bbsno', 'ztag'].includes(key)),
  }],
  ['osan_main', {
    listUrl: 'https://www.osan.ac.kr/index.html?menuno=907',
    rows: '#frontBoardVo .board_list1 > ul > li',
    title: 'a.sbj',
    date: 'p.options > span:nth-child(2)',
    dateFormat: /^(?:작성일|등록일)\s*:\s*(\d{4}-\d{1,2}-\d{1,2})$/,
    link: (row, requireValue) => '/index.html?menuno=907&act=view&bbsno='
      + publicFormViewId(row.querySelector('a.sbj'), requireValue),
    route: (url) => url.pathname === '/index.html' && url.searchParams.get('menuno') === '907'
      && url.searchParams.get('act') === 'view' && /^\d{1,20}$/.test(url.searchParams.get('bbsno') ?? '')
      && [...url.searchParams.keys()].every((key) => ['menuno', 'act', 'bbsno'].includes(key)),
  }],
]);

export function normalizeFormIdentity(source, url) {
  if (source.id === 'eulji_main' && source.url === layouts.get('eulji_main').listUrl
      && url.hostname === 'www.eulji.ac.kr' && url.pathname === '/index.html'
      && url.searchParams.get('menuno') === '3160' && url.searchParams.get('act') === 'view'
      && /^\d{1,20}$/.test(url.searchParams.get('bbsno') ?? '')) {
    url.searchParams.delete('ztag');
  }
  return url;
}

export function parseFormLayout(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = layouts.get(source.id);
  if (!layout) return null;
  requireValue(source.url === layout.listUrl, 'unreviewed_form_source');
  const rows = layout.rowInputs
    ? [...new Set([...document.querySelectorAll(layout.rowInputs)]
      .map((input) => requireValue(input.closest('tr'), 'missing_row')))]
    : [...document.querySelectorAll(layout.rows)];
  return rows.map((row) => {
    const href = layout.link(row, requireValue);
    const url = schoolURL(source, href, { stripSession: true });
    requireValue(layout.route(url), 'bad_detail_url');
    const title = requireValue(row.querySelector(layout.title), 'missing_title').cloneNode(true);
    title.querySelectorAll('.new, .new-icon, .sr-only, .blind, img, script, style')
      .forEach((element) => element.remove());
    const rawDate = text(requireValue(row.querySelector(layout.date), 'missing_date'));
    const date = layout.dateFormat ? requireValue(layout.dateFormat.exec(rawDate), 'bad_date')[1] : rawDate;
    return notice(source, [source.channels[0].id], text(title), href, requireValue(date, 'missing_date'));
  });
}

// These public AJAX boards share a response schema, but menu IDs, board IDs,
// endpoint case and request methods remain bound to the reviewed school.
const ajaxLayouts = new Map([
  ['cau_main', {
    university: '중앙대학교', origin: 'https://www.cau.ac.kr', board: '/cms/FR_CON/index.do?MENU_ID=100',
    list: '/ajax/FR_SVC/BBSViewList2.do', view: '/cms/FR_CON/BoardView.do',
    menu: '100', sequence: '4', post: true, openFlags: ['Y'], useFlags: [undefined],
    fields: { pageNo: '1', pagePerCnt: '15', MENU_ID: '100', SITE_NO: '2', BOARD_SEQ: '4',
      S_CATE_SEQ: '', BOARD_TYPE: 'C0301', BOARD_CATEGORY_NO: '', P_TAB_NO: '', TAB_NO: '',
      P_CATE_SEQ: '', CATE_SEQ: '', SEARCH_FLD: 'SUBJECT', SEARCH: '' },
    detailFields: { CONTENTS_NO: '1', P_TAB_NO: '', TAB_NO: '', BOARD_CATEGORY_NO: '', pageNo: '1' },
  }],
  ['sdu_main', {
    origin: 'https://www.sdu.ac.kr', board: '/ko/cms/FR_CON/index.do?MENU_ID=1310',
    list: '/ajaxf/FR_BBS_SVC/BBSViewList.do', view: '/ko/cms/FR_BBS_CON/BoardView.do',
    menu: '1310', sequence: '7', perPage: '10', openFlags: ['Y'], shortYear: true,
  }],
  ['kiwu_main', {
    origin: 'https://www.kiwu.ac.kr', board: '/ko/cms/FR_CON/index.do?MENU_ID=310',
    list: '/ajaxf/FR_BBS_SVC/BBSViewList.do', view: '/ko/cms/FR_BBS_CON/BoardView.do',
    menu: '310', sequence: '1', perPage: '20', openFlags: ['Y', 'S'],
  }],
  ['shu_main', {
    origin: 'https://www.shu.ac.kr', board: '/cms/FrCon/index.do?MENU_ID=1800',
    list: '/ajaxf/FrBoardSvc/bbsViewList.do', view: '/cms/FrBoardCon/boardView.do',
    menu: '1800', sequence: '29', perPage: '15', openFlags: ['Y', 'N'], post: true,
    extraFields: { CATE_SEQ: '', SHOWTYPE: '' },
  }],
  ['daelim_academic', {
    origin: 'https://www.daelim.ac.kr', board: '/cms/FrCon/index.do?MENU_ID=900',
    list: '/ajaxf/FrBoardSvc/BBSViewList.do', view: '/cms/FrBoardCon/BoardView.do',
    menu: '900', sequence: '8', perPage: '15', openFlags: [undefined],
  }],
  ['shingu_main', {
    origin: 'https://www.shingu.ac.kr', board: '/cms/FR_CON/index.do?MENU_ID=1400',
    list: '/ajaxf/FR_BBS_SVC/BBSViewList.do', view: '/cms/FR_BBS_CON/BoardView.do',
    menu: '1400', sequence: '4', perPage: '20', openFlags: ['Y'], extraFields: { SEARCH: '' },
  }],
  ['koreacu_main', {
    origin: 'https://www.koreacu.ac.kr', board: '/cms/FrCon/index.do?MENU_ID=260',
    list: '/ajaxf/FrBoardSvc/bbsViewList.do', view: '/cms/FrBoardCon/boardView.do',
    menu: '260', sequence: '7', perPage: '10', openFlags: ['Y', 'N'], post: true,
    extraFields: { SEARCH_FLD: 'SUBJECT', SEARCH: '', CATE_SEQ: '' },
  }],
  ['koreacu_academic', {
    origin: 'https://www.koreacu.ac.kr', board: '/cms/FrCon/index.do?MENU_ID=270',
    list: '/ajaxf/FrBoardSvc/bbsViewList.do', view: '/cms/FrBoardCon/boardView.do',
    menu: '270', sequence: '8', perPage: '10', openFlags: ['Y', 'N'], post: true,
    extraFields: { SEARCH_FLD: 'SUBJECT', SEARCH: '' },
  }],
]);

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const sameFields = (actual, expected) => record(actual)
  && Object.keys(actual).length === Object.keys(expected).length
  && Object.entries(expected).every(([key, value]) => actual[key] === value);

function ajaxSource(source, layout, { schoolURL, requireValue }) {
  const fields = layout.fields ?? {
    pageNo: '1', pagePerCnt: layout.perPage, MENU_ID: layout.menu, CONTENTS_NO: '',
    SITE_NO: '2', BOARD_SEQ: layout.sequence, SEARCH_FLD: '', ...layout.extraFields,
  };
  const expected = new URL(layout.list, layout.origin);
  if (!layout.post) expected.search = new URLSearchParams(fields).toString();
  const actual = schoolURL(source, source.url);
  actual.searchParams.sort();
  expected.searchParams.sort();
  requireValue((!layout.university || source.university_id === layout.university) && source.adapter === 'json' && actual.href === expected.href
    && source.board_url === layout.origin + layout.board,
    'json_source_mismatch');
  if (layout.post) {
    requireValue(record(source.request) && source.request.method === 'POST'
      && source.request.encoding === 'form' && Object.keys(source.request).length === 3
      && sameFields(source.request.fields, fields), 'json_source_mismatch');
  } else {
    requireValue(source.request === undefined, 'json_source_mismatch');
  }
}

function numericId(value, requireValue) {
  requireValue((typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value))
    || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0), 'missing_id');
  return String(value);
}

// The reviewed FR servers label their JSON as text/html. Keep that transport
// exception bound to the complete descriptor; JSON parsing still stays strict.
export function isReviewedFormJsonSource(source) {
  const layout = ajaxLayouts.get(source.id);
  if (!layout) return false;
  try {
    ajaxSource(source, layout, {
      schoolURL: (_source, value) => new URL(value),
      requireValue: (value) => { if (!value) throw new Error('source_mismatch'); },
    });
    return true;
  } catch {
    return false;
  }
}

export function parseFormJson(source, data, helpers) {
  const layout = ajaxLayouts.get(source.id);
  if (!layout) return null;
  const { notice, requireValue } = helpers;
  ajaxSource(source, layout, helpers);
  requireValue(record(data) && record(data.data) && Array.isArray(data.data.list)
    && data.data.list.length <= 200, 'bad_json_schema');
  return data.data.list.flatMap((item) => {
    requireValue(record(item) && String(item.SITE_NO) === '2'
      && String(item.BOARD_SEQ) === layout.sequence, 'bad_json_schema');
    requireValue(['N', 'Y'].includes(item.SECRET_YN) && (layout.useFlags ?? ['N', 'Y']).includes(item.USE_YN)
      && ['N', 'Y'].includes(item.LINK_URL_YN) && layout.openFlags.includes(item.OPEN_YN),
    'bad_public_flag');
    // Private, disabled and external-link entries are not public school articles.
    // Do not propagate their title, body, password, email or attachment fields.
    if (item.SECRET_YN === 'Y' || item.USE_YN === 'N' || item.LINK_URL_YN === 'Y') return [];
    const id = numericId(item.BBS_SEQ, requireValue);
    requireValue(typeof item.SUBJECT === 'string', 'bad_title');
    requireValue(typeof item.WRITE_DATE === 'string'
      && (/^\d{4}[.-]\d{1,2}[.-]\d{1,2}$/.test(item.WRITE_DATE.trim())
        || (layout.shortYear && /^\d{2}\.\d{1,2}\.\d{1,2}$/.test(item.WRITE_DATE.trim()))),
    'missing_full_year_date');
    const url = new URL(layout.view, layout.origin);
    url.search = new URLSearchParams({
      MENU_ID: layout.menu, SITE_NO: '2', BOARD_SEQ: layout.sequence, BBS_SEQ: id, ...layout.detailFields,
    }).toString();
    // SDU's two-digit year goes unchanged to the common, source-scoped date
    // reviewer, which requires a unique year within the documented school life.
    return [notice(source, [source.channels[0].id], decode(item.SUBJECT), url.href, item.WRITE_DATE.trim())];
  });
}
