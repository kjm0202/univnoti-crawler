// Reviewed public list layouts discovered through official university menus.
// Routes remain bound to their actual board; no script is evaluated.
const numeric = (url, key) => url.searchParams.getAll(key).length === 1 && /^\d{1,20}$/.test(url.searchParams.get(key) ?? '');

function jtuArticle(url) {
  if (url.pathname !== '/pages/sub.htm' || url.searchParams.get('mode') !== 'view') return false;
  const encoded = url.searchParams.get('mv_data') ?? '';
  if (!/^[A-Za-z0-9+/=]{1,512}\|\|$/.test(encoded)) return false;
  const base64 = encoded.slice(0, -2);
  const value = Buffer.from(base64, 'base64');
  if (value.toString('base64') !== base64) return false;
  const params = new URLSearchParams(value.toString('utf8'));
  return /^\d{1,20}$/.test(params.get('idx') ?? '') && params.get('table') === 'cs_bbs_data'
    && params.get('nav_code') === 'jtu1728882062' && params.get('code') === 'notice001'
    && [...params.keys()].length === new Set(params.keys()).size;
}

const layouts = new Map([
  ['korea_academic', {
    rows: 'table.board-table.horizon10 tbody tr', title: 'td.td-title a', date: 'td.td-date',
    attribute: 'onclick', handler: /^jf_view\('(\d{1,20})','2','ko'\);?$/,
    // The official POST navigation points to this exact public route. A fresh
    // unauthenticated GET independently returned the same title and full date.
    form: 'form#frm', formMethod: 'post', formAction: '/portalBoard/ko/portalBoardList.do', fields: {siteId: 'ko'},
    detailValue: (match) => '/portalBoard/ko/2/' + match[1] + '/portalBoardView.do',
    route: (url) => /^\/portalBoard\/ko\/2\/\d{1,20}\/portalBoardView\.do$/.test(url.pathname),
  }],
  ['acts_main', {
    rows: 'table.tbl--comm tbody tr', title: 'a.boardList__tit', date: 'td:nth-child(5)',
    dropQuery: ['Pagecount', 'ListBlock', 'gotopage'],
    route: (url) => url.pathname === '/modules/board/bd_view.asp'
      && url.searchParams.get('id') === 'board_notice' && numeric(url, 'no'),
  }],
  ['ssu_main', {
    rows: 'ul.notice-lists > li', title: '.notice_col3 a span.m-pt-5', link: '.notice_col3 a',
    date: '.notice_col1 .h2', rowFilter: (row) => Boolean(row.querySelector('.notice_col3 a')),
    dropQuery: ['f', 'category', 'paged', 'keyword'],
    route: (url) => decodeURIComponent(url.pathname) === '/공지사항/'
      && url.searchParams.getAll('slug').length === 1 && (url.searchParams.get('slug') ?? '').length <= 500
      && /^[^\s/?&#]+$/.test(url.searchParams.get('slug') ?? ''),
  }],
  ['hanseo_main', {
    rows: 'table.wb tbody tr', title: 'td.link a', date: 'td:nth-child(5)', attribute: 'onclick',
    handler: /^javascript:goView\('299',\s*'(\d{1,20})',\s*'0',\s*'(?:null|N)',\s*'W',\s*'(\d{1,6})',\s*'N',\s*''\)\s*;?$/,
    detailValue: (match) => '/boardCnts/view.do?boardID=299&boardSeq=' + match[1]
      + '&lev=0&searchType=null&statusYN=W&page=' + match[2] + '&s=hs&m=040102',
    route: (url) => url.pathname === '/boardCnts/view.do' && url.searchParams.get('boardID') === '299'
      && numeric(url, 'boardSeq') && url.searchParams.get('s') === 'hs' && url.searchParams.get('m') === '040102',
  }],
  ['dcu_main', {
    rows: '#BoardList li.list', title: 'div.title a', date: '.info .datetime',
    dateFormat: /^작성일\s*(\d{4}\.\d{2}\.\d{2})\s*(\d{2}\.\d{2}\.\d{2})?$/,
    shortCopy: true,
    // The official href includes the current render time, not an article key.
    dropQuery: ['PageVersion'],
    route: (url) => url.pathname === '/dcuLife/notice_0101.htm'
      && url.searchParams.get('ACT') === 'R' && numeric(url, 'CONTENTNO') && numeric(url, 'REF'),
  }],
  ['yewon_main', {
    rows: 'table tbody tr', title: 'td.left a', date: 'td:nth-child(5)',
    rowFilter: (row) => Boolean(row.querySelector('th.mnom')),
    route: (url) => url.pathname === '/main/' && url.searchParams.get('menu') === '191'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'no'),
  }],
  ['kaya_main', {
    rows: 'table.ui-SKIN001-list tbody tr', title: 'th.txt-left a', date: 'td:nth-child(4)',
    handler: /^javascript:fn_viewData\('(\d{1,20})'\);?$/,
    form: 'form#searchVO', fields: {action: 'MAPP_0000000015', schCategorycode: ''},
    detail: '/Home//BBSView.mbz', idKey: 'schIdx',
    route: (url) => url.pathname === '/Home//BBSView.mbz'
      && url.searchParams.get('action') === 'MAPP_0000000015' && numeric(url, 'schIdx'),
  }],
  ['yc_main', {
    rows: 'table.board-table tbody tr', title: 'td.b-td-left a[data-article-no]', date: 'td:nth-child(4)',
    route: (url) => url.pathname === '/www/yc-notice.do'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'articleNo'),
  }],
  ['yuhan_main', {
    rows: 'table tbody tr', title: 'td.cell_type a', date: 'td.date',
    rowFilter: (row) => Boolean(row.querySelector('td.cell_type')),
    handler: /^javascript:fn_view\('BM0000003113','(BD\d{10})',''\);?$/,
    form: 'form#bbsfrm', fields: {bbs_mst_idx: 'BM0000003113', menu_idx: '3160'},
    detail: '/bbs/data/view.do', idKey: 'data_idx',
    route: (url) => url.pathname === '/bbs/data/view.do' && url.searchParams.get('bbs_mst_idx') === 'BM0000003113'
      && url.searchParams.get('menu_idx') === '3160' && /^BD\d{10}$/.test(url.searchParams.get('data_idx') ?? ''),
  }],
  ['chugye_main', {
    rows: 'table tbody tr', title: 'td.subject a', date: 'td:nth-child(4)',
    rowFilter: (row) => Boolean(row.querySelector('td.subject')),
    route: (url) => url.pathname === '/mbs/university/jsp/board/view.jsp'
      && url.searchParams.get('boardId') === '6784' && numeric(url, 'boardSeq')
      && url.searchParams.get('id') === 'university_050100000000',
  }],
  ['sch_main', {
    rows: 'table.type_board tbody tr', title: 'td.subject a', date: 'td.date',
    dateFormat: /^날짜:\s*(\d{4}-\d{2}-\d{2})$/,
    route: (url) => url.pathname === '/sch/06/010100.jsp'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'article_no')
      && url.searchParams.get('board_no') === '20090723152156588979'
      && url.searchParams.get('board_wrapper') === '/sch/06/010100.jsp',
  }],
  ['sunlin_main', {
    rows: 'table.list01 tbody tr', title: 'td.title a', date: 'td.date',
    // This board shows only HH:MM:SS for today's posts. Do not invent a date.
    timeOnly: true,
    route: (url) => url.pathname === '/community/notice/notice'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'idx'),
  }],
  ['jtu_main', {
    rows: '.board-list table.table tbody tr', title: 'td.subject a', date: 'td:nth-child(5)',
    route: jtuArticle,
  }],
  ['cntu_main', {
    rows: '#listView.dbody > ul', title: 'li.title a', date: 'li.m_dating',
    // Pinned rows omit the mobile date class. Never guess a date from the title.
    pinnedDate(row) {
      const cells = [...row.children];
      if (!row.classList.contains('notice') || cells.length !== 6 ||
          !cells.every(cell => cell.localName === 'li') ||
          !cells[1].matches('.title') || !cells[4].matches('.file')) return null;
      return cells[3].matches('.W13.m-br') && /^\d{4}\/\d{2}\/\d{2}$/.test(cells[3].textContent.trim())
        ? cells[3] : null;
    },
    route: (url) => url.pathname === '/board.es' && url.searchParams.get('mid') === 'a20601080000'
      && url.searchParams.get('bid') === '0011' && url.searchParams.get('act') === 'view'
      && numeric(url, 'list_no'),
  }],
  ['ikw_main', {
    rows: 'table.bbs_list tbody tr', title: '.bbs_tit a.tit', date: '.bbs_tit .add > span:first-child',
    handler: /^javascript:selectBoardDetail\('(\d{1,20})'\);?$/,
    form: '#form1', fields: {mn: '2576', viewType: 'sub', mngNo: '1', boardName: 'NOTICE', pageSeq: '1715'},
    detail: '/board/detail.tc', idKey: 'boardNo',
    route: (url) => url.pathname === '/board/detail.tc' && url.searchParams.get('mngNo') === '1'
      && url.searchParams.get('mn') === '2576' && numeric(url, 'boardNo'),
  }],
  ['hoseo_main', {
    rows: 'table.ui-list tbody tr', title: 'td.board-list-title a', date: 'td.txt-center',
    handler: /^javascript:fn_viewData\('(\d{1,20})'\);?$/,
    form: 'form#searchVO', fields: {action: 'MAPP_1708240139', schCategorycode: 'CTG_17082400011'},
    detail: '/Home//BBSView.mbz', idKey: 'schIdx',
    route: (url) => url.pathname === '/Home//BBSView.mbz'
      && url.searchParams.get('action') === 'MAPP_1708240139'
      && url.searchParams.get('schCategorycode') === 'CTG_17082400011' && numeric(url, 'schIdx'),
  }],
]);

export function parseMenuHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = layouts.get(source.id);
  if (!layout) return null;
  let formValues;
  if (layout.form) {
    const form = requireValue(document.querySelector(layout.form), 'unverified_detail_route');
    requireValue((form.getAttribute('method') ?? '').toLowerCase() === (layout.formMethod ?? 'get'), 'unverified_detail_route');
    if (layout.formAction) requireValue(form.getAttribute('action') === layout.formAction, 'unverified_detail_route');
    formValues = new URLSearchParams();
    for (const [name, expected] of Object.entries(layout.fields)) {
      const fields = form.querySelectorAll(`input[name="${name}"]`);
      requireValue(fields.length === 1 && fields[0].getAttribute('value') === expected, 'unverified_detail_route');
      formValues.set(name, expected);
    }
  }
  const rows = [...document.querySelectorAll(layout.rows)];
  return rows.filter((row) => !layout.rowFilter || layout.rowFilter(row)).map((row) => {
    const anchor = requireValue(row.querySelector(layout.link ?? layout.title), 'missing_link');
    let link = anchor.getAttribute(layout.attribute ?? 'href');
    if (layout.handler) {
      const match = requireValue(layout.handler.exec(link), 'missing_link');
      if (layout.detailValue) link = layout.detailValue(match);
      else {
        const params = new URLSearchParams(formValues);
        params.set(layout.idKey, match[1]);
        link = layout.detail + '?' + params.toString();
      }
    }
    const url = schoolURL(source, link, { stripSession: true });
    requireValue(layout.route(url), 'bad_detail_url');
    if (layout.dropQuery) {
      layout.dropQuery.forEach(key => url.searchParams.delete(key));
      link = url.href;
    }
    let date = text(requireValue(row.querySelector(layout.date) ?? layout.pinnedDate?.(row), 'missing_date'));
    requireValue(date, 'missing_date');
    if (layout.dateFormat) {
      const parts = requireValue(layout.dateFormat.exec(date), 'bad_date');
      if (layout.shortCopy && parts[2]) requireValue(parts[2] === parts[1].slice(2), 'bad_date');
      date = parts[1];
    }
    if (layout.timeOnly && /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(date)) date = '';
    const title = requireValue(row.querySelector(layout.title), 'missing_title').cloneNode(true);
    title.querySelectorAll('.new, .new-icon, .sr-only, .blind, .xi-new, img, script, style')
      .forEach((element) => element.remove());
    return notice(source, [source.channels[0].id], text(title), link, date);
  });
}
