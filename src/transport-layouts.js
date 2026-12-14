// Public lists reviewed after transport compatibility checks. Only visible list
// metadata is projected; raw pages and article contents never leave the parser.
export function parseTransportHtml(source, document, { notice, schoolURL, text, requireValue }) {
  if (['woosuk_main', 'woosuk_academic'].includes(source.id)) {
    const menu = source.id === 'woosuk_main' ? '171' : '170';
    const list = schoolURL(source, source.url);
    requireValue(list.hostname === 'www.woosuk.ac.kr' && list.pathname === '/main/' && list.search === '?menu=' + menu, 'bad_source');
    const tables = [...document.querySelectorAll('table')].filter((table) =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === '번호|제목|작성자|등록일|조회|파일');
    requireValue(tables.length === 1, 'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map((row) => {
      const cells = [...row.children];
      requireValue(cells.length === 6 && cells[0].tagName === 'TH', 'table_changed');
      const anchor = requireValue(cells[1].querySelector('a[href]'), 'missing_link');
      const detail = schoolURL(source, anchor.getAttribute('href'));
      requireValue(detail.pathname === '/main/' && detail.searchParams.get('menu') === menu &&
        detail.searchParams.get('mode') === 'view' && /^\d+$/.test(detail.searchParams.get('no') ?? '') &&
        [...detail.searchParams.keys()].sort().join(',') === 'menu,mode,no', 'bad_detail_url');
      return notice(source, source.channels.map((channel) => channel.id), text(anchor), detail.href, text(cells[3]));
    });
  }
  if (source.id === 'bwc_main') {
    const list = schoolURL(source, source.url);
    requireValue(list.hostname === 'www.bwc.ac.kr' && list.pathname === '/sch/sub04/sub0404_list.asp' && !list.search, 'bad_source');
    const table = requireValue(document.querySelector('table.table_default'), 'missing_table');
    requireValue([...table.querySelectorAll('thead th')].map((node) => text(node).replace(/\s/g, '')).join('|') === '번호|제목|날짜|조회', 'table_changed');
    return [...table.querySelectorAll('tbody tr')].map((row) => {
      const anchor = requireValue(row.querySelector('td.list_subj a'), 'missing_link');
      const handler = [...anchor.attributes].find((attribute) => attribute.name.toLowerCase() === 'onclick')?.value ?? '';
      const id = requireValue(/^go_view\('(\d+)'\);return false;$/.exec(handler), 'unsupported_link')[1];
      // go_view's public numchk GET redirects to this stable read GET. Its
      // observed Location has no session, authorization or other hidden state.
      const detail = new URL(list);
      detail.search = `mode=read&inum=${id}&page=1&s_type=&s_value=&b_type=n1&v=`;
      return notice(source, source.channels.map((channel) => channel.id), text(anchor), detail.href,
        text(requireValue(row.querySelector('td.list_date'), 'missing_date')));
    });
  }
  if (source.id === 'koje_main') {
    const list = schoolURL(source, source.url);
    requireValue(list.hostname === 'www.koje.ac.kr' && list.pathname === '/www/board/11' && !list.search, 'bad_source');
    const table = requireValue(document.querySelector('table.table-board'), 'missing_table');
    requireValue([...table.querySelectorAll('thead th')].map(text).join('|') === '순번|제목|작성자|작성일|조회수', 'table_changed');
    return [...table.querySelectorAll('tbody tr')].map((row) => {
      const cells = [...row.children];
      requireValue(cells.length === 5 && cells[0].tagName === 'TH', 'table_changed');
      const anchor = requireValue(cells[1].querySelector('a[href]'), 'missing_link');
      const detail = schoolURL(source, anchor.getAttribute('href'));
      requireValue(/^\/www\/boardview\/11\/\d+$/.test(detail.pathname) && !detail.search, 'bad_detail_url');
      return notice(source, source.channels.map((channel) => channel.id), text(anchor), detail.href, text(cells[3]));
    });
  }
  return null;
}
import { decode } from 'html-entities';


const publicBoardApis = {
  tw_main: { host: 'www.tw.ac.kr', board: '8', menu: '933' },
  baewha_main: { host: 'www.baewha.ac.kr', board: '707', menu: '2804' },
};

export function parseTransportJson(source, data, { notice, requireValue }) {
  const configuration = publicBoardApis[source.id];
  if (!configuration) return null;
  const { host, board, menu } = configuration;
  const fields = { menuId: menu, bsIdx: board, page: '1', bcIdx: '0',
    searchCondition: 'SUBJECT', searchKeyword: '', categoryAllYn: 'Y' };
  requireValue(source.url === `https://${host}/bbs/ajax/boardList.do` &&
    source.board_url === `https://${host}/bbs/board.do?bsIdx=${board}&menuId=${menu}` &&
    source.request?.method === 'POST' && source.request.encoding === 'form' &&
    source.request.fields && Object.keys(source.request.fields).length === Object.keys(fields).length &&
    Object.entries(fields).every(([key, value]) => source.request.fields[key] === value), 'bad_source');
  requireValue(data && data.resultCode === '0' && Array.isArray(data.noticeList) && Array.isArray(data.resultList) &&
    data.paginationInfo?.currentPageNo === 1 && data.paginationInfo.firstRecordIndex === 0 &&
    Number.isInteger(data.paginationInfo.totalRecordCount) && data.paginationInfo.totalRecordCount >= 0 &&
    data.paginationInfo.recordCountPerPage === 15, 'json_schema_changed');
  const rows = [...data.noticeList, ...data.resultList];
  requireValue(rows.length > 0 && rows.length <= 200, 'unexpected_count');
  return rows.flatMap((row) => {
    requireValue(row && typeof row === 'object' && !Array.isArray(row) &&
      String(row.BS_IDX) === board && ['N', 'Y'].includes(row.DEL_YN) &&
      [undefined, null, 'N', 'Y'].includes(row.SECRET_YN), 'json_schema_changed');
    // The official anonymous-page helper sends secret posts to secretForm.do
    // and marks deleted rows separately. Neither may enter a public notice feed.
    if (row.DEL_YN === 'Y' || row.SECRET_YN === 'Y') return [];
    requireValue((typeof row.B_IDX === 'string' || Number.isSafeInteger(row.B_IDX)) &&
      /^[1-9]\d{0,19}$/.test(String(row.B_IDX)) && typeof row.SUBJECT === 'string' &&
      typeof row.WRITE_DATE2 === 'string', 'json_schema_changed');
    const detail = `https://${host}/bbs/boardView.do?bsIdx=${board}&bIdx=${row.B_IDX}` +
      `&page=1&menuId=${menu}&bcIdx=0&searchCondition=SUBJECT&searchKeyword=`;
    return [notice(source, source.channels.map((channel) => channel.id), decode(row.SUBJECT), detail, row.WRITE_DATE2)];
  });
}
