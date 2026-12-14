// Official public layouts verified during the third nationwide expansion.
// Adapters are bound to exact list routes; links never execute page JavaScript.
const layouts = new Map([
  ['syu_main', {
    school: '삼육대학교', host: 'www.syu.ac.kr', list: '/sahmyook/notice/',
    rows: 'table.md_notice_tbl tbody tr', anchor: 'td.step2 a.itembx', title: 'td.step2 a.itembx .tit', date: 'td.step4',
    detail: url => /^\/blog\/[^/]{1,1500}\/$/.test(url.pathname),
    dropQuery: ['pageds', 'k', 't', 'c'],
  }],
  ...[['pcu_main', 'Notify_1'], ['pcu_academic', 'Haksa_1']].map(([id, board]) => [id, {
    school: '배재대학교', host: 'www.pcu.ac.kr', list: '/kor/article/' + board,
    rows: '.notice_list.div_' + board + ' > ul > li:not(.thead)', anchor: 'p.subject a', title: 'p.subject a strong', date: 'p.date',
    form: 'form#searchForm', attribute: 'onclick', handler: /^article\.view\('([0-9]{1,20})'\);\s*return false;$/,
    detailValue: match => '/kor/article/' + board + '/' + match[1],
    detail: url => new RegExp('^/kor/article/' + board + '/[0-9]{1,20}$').test(url.pathname) && !url.search,
  }]),
]);

export function parseRound3Html(source, document, { notice, schoolURL, text, requireValue }) {
  if (source.id === 'bufs_main') {
    requireValue(source.university_id === '부산외국어대학교'
      && source.url === 'https://www.bufs.ac.kr/bbs/board.php?bo_table=notice_uni'
      && source.identity === 'gnuboard' && source.allowed_hosts.length === 1
      && source.allowed_hosts[0] === 'www.bufs.ac.kr', 'unverified_list_route');
    return [...document.querySelectorAll('form#fboardlist table > tbody > tr')].flatMap(row => {
      const anchors = row.querySelectorAll('td.td_subject a[href]');
      requireValue(anchors.length === 1, 'missing_article_link');
      const anchor = anchors[0], url = schoolURL(source, anchor.getAttribute('href'), { stripSession: true });
      requireValue(url.hostname === 'www.bufs.ac.kr' && url.searchParams.getAll('bo_table').length === 1
        && url.searchParams.get('bo_table') === 'notice_uni' && url.searchParams.getAll('wr_id').length === 1
        && /^[1-9]\d{0,19}$/.test(url.searchParams.get('wr_id')), 'bad_detail_url');
      if (url.pathname === '/bbs/link.php') {
        requireValue(url.searchParams.size === 3 && url.searchParams.getAll('no').length === 1
          && /^[1-9]\d{0,2}$/.test(url.searchParams.get('no')), 'bad_detail_url');
        // The official link-type row redirects to a standalone information page.
        // Only direct public board articles have the verified title/date reader.
        return [];
      }
      requireValue(url.pathname === '/bbs/board.php' && url.searchParams.size === 2, 'bad_detail_url');
      const title = anchor.cloneNode(true);
      title.querySelectorAll('script,style,img,.new,.icon_file').forEach(node => node.remove());
      const date = text(requireValue(row.querySelector('td.td_date'), 'missing_date'));
      requireValue(/^\d{4}\.\s*\d{1,2}\.\s*\d{1,2}$/.test(date), 'bad_date');
      return [notice(source, [source.channels[0].id], text(title), url.href, date)];
    });
  }
  const layout = layouts.get(source.id);
  if (!layout) return null;
  const list = new URL(source.url);
  requireValue(source.university_id === layout.school && list.protocol === 'https:' && list.hostname === layout.host
    && list.pathname === layout.list && !list.search && source.allowed_hosts.length === 1 && source.allowed_hosts[0] === layout.host,
  'unverified_list_route');
  if (layout.form) {
    const form = requireValue(document.querySelector(layout.form), 'unverified_detail_route');
    requireValue(form.getAttribute('action') === layout.list, 'unverified_detail_route');
  }
  return [...document.querySelectorAll(layout.rows)].map(row => {
    const anchor = requireValue(row.querySelector(layout.anchor), 'missing_link');
    let href = anchor.getAttribute(layout.attribute ?? 'href');
    if (layout.handler) href = layout.detailValue(requireValue(layout.handler.exec(href), 'missing_link'));
    const url = schoolURL(source, href, { stripSession: true });
    requireValue(url.hostname === layout.host && layout.detail(url), 'bad_detail_url');
    layout.dropQuery?.forEach(key => url.searchParams.delete(key));
    const title = requireValue(row.querySelector(layout.title), 'missing_title').cloneNode(true);
    title.querySelectorAll('img,script,style,.new,.blind,.sr-only').forEach(node => node.remove());
    const date = text(requireValue(row.querySelector(layout.date), 'missing_date'));
    requireValue(date, 'missing_date');
    return notice(source, [source.channels[0].id], text(title), url.href, date);
  });
}

const hanilFields = {
  pageIndex: '1', pageSize: '15', searchCondition: '1', searchKeyword: '',
  boardId: 'BBS00000000000000142', menuId: 'M0004000100030000',
  departmentCd: '', administrationDepartmentCd: '', answerCd: '', classificationCd: '', date: '',
};
const equalFields = (actual, expected) => actual && !Array.isArray(actual)
  && Object.keys(actual).length === Object.keys(expected).length
  && Object.entries(expected).every(([key, value]) => actual[key] === value);

export function parseRound3Json(source, data, { notice, requireValue }) {
  if (source.id === 'gimhae_academic') {
    requireValue(source.university_id === '김해대학교'
      && source.url === 'https://www.gimhae.ac.kr/api/site/board/posts?WebsiteSeq=11&BoardSeq=45&SchColumn=SC3&SchValue=&RecordCount=10&CurrentPageNumber=1&UseAllRows=false&BoardType=001'
      && source.board_url === 'https://www.gimhae.ac.kr/www/board/45' && !source.request
      && source.allowed_hosts.length === 1 && source.allowed_hosts[0] === 'www.gimhae.ac.kr', 'unverified_list_route');
    requireValue(data && Array.isArray(data.items) && data.items.length <= 200 && data.pageItem && typeof data.pageItem === 'object', 'bad_json_list');
    return data.items.flatMap(row => {
      requireValue(row && row.WebsiteSeq === '11' && row.BoardSeq === '45' && /^[0-9]{1,20}$/.test(row.PostSeq)
        && typeof row.IsSecret === 'boolean' && typeof row.UseLink === 'boolean' && typeof row.IsApprReq === 'boolean', 'bad_json_item');
      // The official Vue renderer labels IsApprReq=true as 승인 and false as 미승인.
      if (row.IsSecret || row.UseLink || !row.IsApprReq) return [];
      // WriteDate is the public date used by both list and reader. CreatedAt_Format
      // is an internal record-creation timestamp and can differ after migration.
      requireValue(typeof row.TitleFull === 'string' && typeof row.WriteDate === 'string'
        && /^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(row.WriteDate), 'bad_json_item');
      return [notice(source, [source.channels[0].id], row.TitleFull,
        'https://www.gimhae.ac.kr/www/board/postview/45/' + row.PostSeq, row.WriteDate)];
    });
  }
  if (source.id !== 'hanil_main') return null;
  requireValue(source.university_id === '한일장신대학교'
    && source.url === 'https://www.hanil.ac.kr/portal/bbs/article_list.ajax'
    && source.board_url === 'https://www.hanil.ac.kr/portal/default/bbs/list.do?menuId=M0004000100030000'
    && source.allowed_hosts.length === 1 && source.allowed_hosts[0] === 'www.hanil.ac.kr'
    && source.request?.method === 'POST' && source.request.encoding === 'form'
    && equalFields(source.request.fields, hanilFields), 'unverified_list_route');
  requireValue(data?.isSuccess === true && Array.isArray(data.list) && data.list.length <= 200
    && Number.isSafeInteger(data.cnt) && data.cnt >= data.list.length, 'bad_json_list');
  return data.list.flatMap(row => {
    requireValue(row && typeof row === 'object' && row.boardId === hanilFields.boardId
      && Number.isSafeInteger(row.boardSeq) && row.boardSeq > 0
      && ['Y', 'N'].includes(row.secretYn) && ['Y', 'N'].includes(row.useYn), 'bad_json_item');
    if (row.secretYn === 'Y' || row.useYn !== 'Y') return [];
    requireValue(typeof row.title === 'string' && typeof row.createDt === 'string' && /^\d{8}$/.test(row.createDt), 'bad_json_item');
    const date = row.createDt.slice(0, 4) + '-' + row.createDt.slice(4, 6) + '-' + row.createDt.slice(6, 8);
    const url = 'https://www.hanil.ac.kr/portal/default/bbs/view.do?menuId=' + hanilFields.menuId + '&boardSeq=' + row.boardSeq;
    return [notice(source, [source.channels[0].id], row.title, url, date)];
  });
}
