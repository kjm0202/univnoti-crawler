// These layouts describe specific public notice boards whose title and date
// fields are not a rectangular table. Each detail link must match the
// board's observed route before it can leave the parser.
const numeric = (url, key) => /^\d+$/.test(url.searchParams.get(key) ?? '');

const layouts = new Map([
  ['jesus_main', {
    rows: '.page_list table tbody tr',
    title: 'td.left a',
    date: 'td:nth-child(4).mhide',
    route: (url) => url.pathname === '/main/' && url.searchParams.get('menu') === '81'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'no'),
  }],
  ['silla_main', {
    rows: 'ol.isDataList.board-list-li > li',
    title: '.board-li-wrap .ptitle .ptit a',
    date: '.board-li-wrap .pcont .date',
    route: (url) => url.pathname === '/ko/index.php' && url.searchParams.get('pCode') === 'gnotice'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'idx'),
  }],
  ['kyungmin_main', {
    rows: '.table_3-table table tbody tr',
    title: 'td.line1 a',
    date: 'td:nth-child(6)',
    format: /^(\d{4}\.\d{1,2}\.\d{1,2})(?:\s*\((?:[월화수목금토일](?:요일)?|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\))?$/i,
    route: (url) => url.pathname === '/homepage/page.do' && url.searchParams.get('menu') === '63'
      && url.searchParams.get('m') === 'V' && /^[a-zA-Z0-9_=-]{1,64}$/.test(url.searchParams.get('no') ?? ''),
  }],
  ['hannam_main', {
    rows: 'section.hnuboard .list table.simple-type tbody tr',
    title: 'td.txt-l a',
    titleBadge: 'span.post-label',
    date: 'td:nth-child(5)',
    format: /(?:^|\s)(\d{4}-\d{1,2}-\d{1,2})$/,
    route: (url) => url.pathname === '/kor/community/community_01_1.html' && numeric(url, 'pPostNo'),
  }],
  ['wku_main', {
    rows: '.elementor-posts-container article.elementor-post.type-post',
    title: 'h3.elementor-post__title a',
    date: '.elementor-post__meta-data .elementor-post-date',
    route: (url) => /^\/[^/]+\.html$/.test(url.pathname) && !url.search,
  }],
  ['hsc_main', {
    rows: '.board .clearfix dl',
    title: 'dd.title',
    link: 'dt.img a',
    date: 'dd.date',
    route: (url) => url.pathname === '/site/hsc/boardView.do' && numeric(url, 'post')
      && url.searchParams.get('boardSeq') === '1' && url.searchParams.get('key') === '45',
  }],
  ['wat_main', {
    rows: '.bbs-list table.list tbody tr.td',
    title: 'td.title a',
    date: 'td.row4',
    linkPattern: /^javascript:onView\('(\?mode=view&id=\d+&group=\d+)'\);?$/,
    route: (url) => url.pathname === '/ko/notice/school/' && url.searchParams.get('mode') === 'view'
      && numeric(url, 'id') && numeric(url, 'group'),
  }],
  ['jwu_main', {
    rows: '.board-body > ul > li.border-b',
    title: 'a > span.min-w-0',
    link: 'a[href]',
    date: 'a > span .inline-flex .tabular-nums',
    route: (url) => /^\/boards\/notice\/\d+$/.test(url.pathname) && !url.search,
  }],
  ['cku_academic', {
    rows: 'table.board-table.horizon1 tbody tr',
    title: 'td.td-subject a strong',
    link: 'td.td-subject a',
    date: 'td.td-date',
    route: (url) => /^\/bbs\/cku_kr\/1174\/\d+\/artclView\.do$/.test(url.pathname),
  }],
  ['sungshin_main', {
    rows: 'table.artclTable.artclHorNum1 tbody tr',
    title: 'td._artclTdTitle a.artclLinkView strong',
    link: 'td._artclTdTitle a.artclLinkView',
    date: 'td._artclTdRdate',
    route: (url) => /^\/bbs\/main_kor\/3182\/\d+\/artclView\.do$/.test(url.pathname),
  }],
  ['tukorea_main', {
    rows: '.board-normal ul.list-normal > li',
    title: '.box a .info .title',
    link: '.box a',
    date: '.box a .info .date dd',
    route: (url) => /^\/bbs\/tukorea\/1303\/\d+\/artclView\.do$/.test(url.pathname),
  }],
  ['mjc_main', {
    rows: 'table.board_list tbody tr',
    title: 'td.cell_type01 a',
    date: 'td:nth-child(5)',
    linkPattern: /^javascript:fn_view\('BM0000000026','(BD\d{10})',''\);?$/,
    linkValue: (id) => '/bbs/data/view.do?bbs_mst_idx=BM0000000026&data_idx=' + id + '&menu_idx=66',
    route: (url) => url.pathname === '/bbs/data/view.do',
  }],
  ['cufs_main', {
    rows: 'table.tb-board tbody tr',
    title: 'td.tit a',
    date: 'td.bd-meta span:nth-of-type(2)',
    linkAttribute: 'onclick',
    linkPattern: /^boView\('(\d+)'\);?$/,
    linkValue: (id) => '/bbs/view.do?bbsId=BBS000064&menuId=MENU000171&nttNo=' + id,
    route: (url) => url.pathname === '/bbs/view.do',
  }],
  ['hsmu_main', {
    rows: 'table.board_list tbody tr',
    title: 'td.board_tit a',
    date: 'td:nth-child(4)',
    linkAttribute: 'onclick',
    linkPattern: /^fn_goView\('(\d{1,20})'(?:,\s*'([A-Za-z][A-Za-z0-9_]{0,63})')?\);?$/,
    linkValue: (id, match) => '/web/contents/HSMU40101000.do?schM=view&id=' + id
      + (match[2] ? '&notice=' + match[2] : ''),
    route: (url) => url.pathname === '/web/contents/HSMU40101000.do'
      && url.searchParams.get('schM') === 'view' && numeric(url, 'id'),
  }],
  ['dongduk_main', {
    rows: 'ul.board-basic > li > dl',
    title: 'dt a.subTit',
    date: 'dd > span:nth-child(3)',
    linkAttribute: 'onclick',
    // The observed handler navigates with GET; secret articles must stay out.
    linkPattern: /^fn_goView\('(\d{1,20})',\s*false,\s*'(\d{1,20})',\s*'(?:N)?'\);?$/,
    linkValue: (id, match) => '/www/contents/kor-noti.do?schM=view&id=' + id + '&etc1=' + match[2],
    route: (url) => url.pathname === '/www/contents/kor-noti.do'
      && url.searchParams.get('schM') === 'view' && numeric(url, 'id') && numeric(url, 'etc1'),
  }],
  ['smu_main', {
    rows: 'dl.board-thumb-content-wrap',
    title: '.board-thumb-content-title a[href*="articleNo="]',
    date: '.board-thumb-content-date',
    format: /^(?:작성일\s*)?(\d{4}-\d{1,2}-\d{1,2})$/,
    route: (url) => url.pathname === '/kor/life/notice.do'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'articleNo'),
  }],
  ['joongbu_main', {
    rows: '#listView.dbody > ul',
    title: 'li.title a',
    date: 'li:nth-child(5)',
    titleBadge: '.xi-new',
    route: (url) => url.pathname === '/board.es' && url.searchParams.get('mid') === 'a10504010000'
      && url.searchParams.get('bid') === '0023' && url.searchParams.get('act') === 'view'
      && numeric(url, 'list_no'),
  }],
  ['seojeong_main', {
    rows: 'table.board-table tbody tr',
    title: 'td.b-td-left a.b-title-link',
    date: 'td:nth-child(5)',
    linkAttribute: 'onclick',
    linkPattern: /^location\.href='(\?mode=view&articleNo=\d{1,20}&article\.offset=\d{1,8}&articleLimit=\d{1,3})';?$/,
    route: (url) => url.pathname === '/main/campus-life/notice.do'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'articleNo'),
  }],
  ['hycu_main', {
    rows: 'table.board_table tbody#sortableList tr',
    title: 'td.title a.text-ellipsis',
    date: 'td:nth-child(5)',
    linkAttribute: 'onclick',
    linkPattern: /^return global\.write\('(\d{1,20})','\.\/view\.do'\);?$/,
    linkValue: (id) => '/user/coGrNews/go/view.do?dataSeq=' + id + '&parentSeq=' + id,
    // global.write submits this form without changing its method. Only the
    // public GET form observed on this board is eligible for reconstruction.
    documentGuard: (document) => {
      const form = document.querySelector('form[name="baseForm"]');
      return form && ['', 'get'].includes((form.getAttribute('method') ?? '').toLowerCase())
        && form.querySelector('input[name="currentPageNo"]')
        && document.querySelector('#domain')?.getAttribute('value') !== 'talk';
    },
    route: (url) => url.pathname === '/user/coGrNews/go/view.do' && numeric(url, 'dataSeq')
      && url.searchParams.get('dataSeq') === url.searchParams.get('parentSeq'),
  }],
  ['sau_main', {
    rows: 'table.board_list tbody tr',
    title: 'a.board_title',
    titleBadge: '.board_new',
    date: 'ul.board_info > li:nth-child(2)',
    route: (url) => url.pathname === '/sau/notice/notice.do'
      && url.searchParams.get('mode') === 'view' && numeric(url, 'articleNo'),
  }],
]);

export function parseReviewedLayout(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = layouts.get(source.id);
  if (!layout) return null;
  if (layout.documentGuard) requireValue(layout.documentGuard(document), 'unverified_detail_route');
  const badges = ['.new', '.new-icon', '.sr-only', '.blind', '.mshow', 'img', 'script', 'style'];
  if (layout.titleBadge) badges.push(layout.titleBadge);
  const badgeSelector = badges.join(', ');
  return [...document.querySelectorAll(layout.rows)].filter(row => {
    // The academic board publishes some pinned rows across all four boards.
    // Keep them on the original subscription only.
    if (source.id !== 'sungshin_main' || !row.matches('tr.headline') ||
        !row.querySelector('td._artclTdNum ._artclTnotice')) return true;
    const href = row.querySelector(layout.link)?.getAttribute('href');
    return !/^\/bbs\/main_kor\/3181\/[1-9]\d{0,19}\/artclView\.do$/.test(href);
  }).map((row) => {
    const anchor = requireValue(row.querySelector(layout.link ?? layout.title), 'missing_link');
    const href = anchor.getAttribute(layout.linkAttribute ?? 'href');
    const match = layout.linkPattern ? requireValue(layout.linkPattern.exec(href), 'missing_link') : null;
    const value = match ? match[1] : href;
    const link = layout.linkValue ? layout.linkValue(value, match) : value;
    const url = schoolURL(source, link, { stripSession: true });
    requireValue(layout.route(url), 'bad_detail_url');
    const rawDate = text(requireValue(row.querySelector(layout.date), 'missing_date'));
    const date = layout.format ? requireValue(layout.format.exec(rawDate), 'bad_date')[1] : rawDate;
    const title = requireValue(row.querySelector(layout.title), 'missing_title').cloneNode(true);
    title.querySelectorAll(badgeSelector)
      .forEach((element) => element.remove());
    return notice(source, [source.channels[0].id], text(title), link, requireValue(date, 'missing_date'));
  });
}
