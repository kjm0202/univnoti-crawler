import { decode } from 'html-entities';

// Explicit public headquarters boards found after institution-specific menu
// links had previously selected an alumni or admissions office instead.
const publicRowForms = new Map([
  ['ict_main', {
    listUrl: 'https://www.ict.ac.kr/board/notice', boardId: 'BOARD_000000010',
    detailPrefix: '/board/detail/notice/', titleSelector: 'td.left',
  }],
  ['bnue_academic', {
    listUrl: 'https://www.bnue.ac.kr/board/community01_02', boardId: 'BOARD_000000105',
    detailPrefix: '/board/detail/community01_02/', titleSelector: 'td.left.title',
  }],
]);

export function parsePublicRowForm(source, document, layout, { notice, schoolURL, text, requireValue }) {
  requireValue(source.url === layout.listUrl, 'list_source_mismatch');
  const form = document.querySelector('form[name="searchFrm"], form#searchFrm');
  requireValue(form?.getAttribute('method')?.toLowerCase() === 'get', 'unverified_detail_route');
  return [...document.querySelectorAll('table tbody tr[data-board-id][data-idx]')].map(row => {
    const id = row.getAttribute('data-idx');
    requireValue(row.getAttribute('data-board-id') === layout.boardId && /^[1-9]\d{0,19}$/.test(id ?? ''),
      'bad_detail_url');
    const url = schoolURL(source, layout.detailPrefix + id);
    const title = requireValue(row.querySelector(layout.titleSelector), 'missing_title').cloneNode(true);
    title.querySelectorAll('.label, .new, .blind, script, style, img').forEach(node => node.remove());
    const date = text(requireValue(row.querySelector('td[data-role="date"]'), 'missing_date'));
    return notice(source, [source.channels[0].id], text(title), url.href, requireValue(date, 'missing_date'));
  });
}

export function parseDirectoryHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const form = publicRowForms.get(source.id);
  if (form) return parsePublicRowForm(source, document, form, { notice, schoolURL, text, requireValue });
  if (source.id === 'seoularts_main') {
    requireValue(source.url === 'https://www.seoularts.ac.kr/web/cop/bbsWeb/selectBoardList.do?bbsId=BBSMSTR_000000000651',
      'list_source_mismatch');
    return [...document.querySelectorAll('ul.normal_board.board_qna > li > .tit > a')].map(anchor => {
      const id = requireValue(/^javascript:fn_egov_inqire_notice\('BBSMSTR_000000000651',\s*'([1-9]\d{0,19})'\);?$/.exec(
        anchor.getAttribute('href') ?? ''), 'bad_detail_url')[1];
      const title = anchor.cloneNode(true);
      title.querySelectorAll('.speaker,.icon_new,script,style').forEach(node => node.remove());
      const fields = [...anchor.parentElement.parentElement.querySelectorAll('.board_list_box > ul > li')];
      const dates = fields.filter(node => /^작성일\s*:$/.test(text(node.querySelector('.bold'))));
      requireValue(dates.length === 1, 'missing_date');
      const date = dates[0].cloneNode(true);
      date.querySelector('.bold').remove();
      const href = '/web/cop/bbsWeb/selectBoardDetail.do?bbsId=BBSMSTR_000000000651&nttId=' + id;
      return notice(source, [source.channels[0].id], text(title), href, requireValue(text(date), 'missing_date'));
    });
  }
  if (source.id !== 'cnsu_main') return null;
  requireValue(source.url === 'https://www.cnsu.ac.kr/univ/unilife/notice.do', 'list_source_mismatch');
  return [...document.querySelectorAll('.board-list > li')].map((row) => {
    const anchor = requireValue(row.querySelector(':scope > a[href]'), 'missing_link');
    const href = anchor.getAttribute('href');
    const url = schoolURL(source, href);
    const page = url.searchParams.get('page');
    requireValue(/^\/univ\/unilife\/notice\/\d{1,20}-\d{1,20}\.do$/.test(url.pathname) &&
      !url.hash && (!url.search || ([...url.searchParams.keys()].join(',') === 'page' &&
        /^[1-9]\d{0,5}$/.test(page ?? ''))), 'bad_detail_url');
    const title = requireValue(row.querySelector('.board-title > p'), 'missing_title');
    const dates = [...row.querySelectorAll('.board-title > ul > li')].map(text)
      .filter(value => /^\d{4}-\d{2}-\d{2}$/.test(value));
    requireValue(dates.length === 1, 'missing_date');
    return notice(source, [source.channels[0].id], text(title), href, dates[0]);
  });
}

const cjeList = 'https://www.cje.ac.kr/web/board/ajax/list.do?menu_cd=000205&searchData=contdata&searchText=&currentPage=1';
const cjeBoard = 'https://www.cje.ac.kr/web/board/brdList.do?menu_cd=000205';

export function isDirectoryJsonPagination(source) {
  const pagination = source.pagination;
  return source.id === 'cje_main' && source.url === cjeList && source.board_url === cjeBoard &&
    !source.request && pagination && Object.keys(pagination).sort().join(',') === 'first,parameter,step' &&
    pagination.parameter === 'currentPage' && pagination.first === 1 && pagination.step === 1;
}

export function nextDirectoryJsonPage(source, data, pageUrl, requireValue) {
  requireValue(isDirectoryJsonPagination(source), 'bad_pagination');
  const current = new URL(pageUrl);
  const page = data.pagingInfoVO.currentPageNo;
  if (page >= data.pagingInfoVO.totalPageCount) return null;
  current.searchParams.set('currentPage', String(page + 1));
  return current.href;
}

export function parseDirectoryJson(source, data, { notice, requireValue }, pageUrl = source.url) {
  if (source.id !== 'cje_main') return null;
  requireValue(source.url === cjeList && source.board_url === cjeBoard && !source.request, 'list_source_mismatch');
  const current = Number(new URL(pageUrl).searchParams.get('currentPage'));
  const expected = new URL(cjeList), actual = new URL(pageUrl);
  expected.searchParams.set('currentPage', String(current));
  expected.searchParams.sort();
  actual.searchParams.sort();
  requireValue(actual.href === expected.href, 'bad_page_url');
  const paging = data?.pagingInfoVO;
  requireValue(Array.isArray(data?.brdList) && Array.isArray(data?.fstBrdList) &&
    Number.isSafeInteger(current) && current >= 1 && paging?.currentPageNo === current &&
    paging.recordCountPerPage === 10 && Number.isSafeInteger(paging.totalRecordCount) &&
    paging.totalRecordCount >= 0 && Number.isSafeInteger(paging.totalPageCount) &&
    paging.totalPageCount === Math.ceil(paging.totalRecordCount / 10), 'json_schema_changed');
  return [...data.fstBrdList, ...data.brdList].flatMap(row => {
    requireValue(row && row.menu_id === 'notice' && ['secret_yn', 'private_yn', 'del_yn'].every(key =>
      [null, undefined, '', 'N', 'Y'].includes(row[key])), 'json_schema_changed');
    if (['secret_yn', 'private_yn', 'del_yn'].some(key => row[key] === 'Y')) return [];
    requireValue((typeof row.num === 'string' || Number.isSafeInteger(row.num)) &&
      /^[1-9]\d{0,19}$/.test(String(row.num)) && typeof row.title === 'string' &&
      typeof row.write_dt === 'string', 'json_schema_changed');
    const detail = 'https://www.cje.ac.kr/web/board/brdDetail.do?menu_cd=000205&num=' + row.num;
    return [notice(source, [source.channels[0].id], decode(row.title), detail, row.write_dt)];
  });
}
