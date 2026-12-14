// Reviewed public boards of independent graduate universities. Every generated
// route comes from an observed GET form; all other routes are literal anchors.
const numeric = (url, key) => url.searchParams.getAll(key).length === 1 &&
  /^[1-9]\d{0,19}$/.test(url.searchParams.get(key) ?? '');

export function needsGraduateDates(source) {
  return source.id === 'grad_igse_main' && source.university_id === '국제언어대학원대학교' &&
    source.url === 'https://www.igse.ac.kr/igsesquare/news/';
}

export function normalizeGraduateIdentity(source, url) {
  if (needsGraduateDates(source) && url.hostname === 'www.igse.ac.kr' &&
      url.pathname === '/igsesquare/news/index.asp' && url.searchParams.get('mode') === 'view' &&
      numeric(url, 'IDX')) {
    // The observed no parameter equals the displayed row number. Keep both
    // navigation parameters in original_url, but identify the article by IDX.
    url.searchParams.delete('no');
    url.searchParams.delete('p');
  }
}

export function graduateOriginalMetadata(source, document, {text, requireValue}) {
  requireValue(needsGraduateDates(source), 'bad_source');
  const heads = document.querySelectorAll('.boardType1View .btvHead');
  const head = requireValue(heads.length === 1 && heads[0], 'metadata_mismatch');
  const dates = head.querySelectorAll(':scope > p.name');
  const date = requireValue(dates.length === 1 && dates[0], 'metadata_mismatch').cloneNode(true);
  date.querySelectorAll('span').forEach(node => node.remove());
  const title = head.cloneNode(true);
  title.querySelectorAll('p.name').forEach(node => node.remove());
  const value = text(date);
  requireValue(/^\d{4}\.\d{2}\.\d{2}$/.test(value), 'metadata_mismatch');
  return {title:requireValue(text(title), 'metadata_mismatch'), date:value};
}

export function parseGraduateHtml(source, document, {notice, schoolURL, text, requireValue}) {
  if (source.id === 'grad_hugs_main') {
    const list = new URL(source.url), board = 'BBSMSTR_000000000062';
    requireValue(source.university_id === '한림국제대학원대학교' &&
      list.href === 'https://www.hugs.ac.kr/site/board/selectBoardList.do?bbsId='+board, 'bad_source');
    const tables = [...document.querySelectorAll('table.tbl.tc')].filter(table =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === '번호|분류|제목|작성자|등록일');
    const table = requireValue(tables.length === 1 && tables[0], 'table_changed');
    return [...table.querySelectorAll('tbody tr')].map(row => {
      const cells = [...row.querySelectorAll('td')];
      requireValue(cells.length === 5, 'table_changed');
      const anchor = requireValue(cells[2].querySelector('a[onclick]'), 'missing_link');
      const id = requireValue(/^fn_egov_inqire_notice\('([1-9]\d{0,19})'\);?$/.exec(anchor.getAttribute('onclick')), 'missing_id')[1];
      const forms = document.querySelectorAll('form#subForm'+id);
      const form = requireValue(forms.length === 1 && forms[0], 'missing_form');
      const action = schoolURL(source, requireValue(form.getAttribute('action'), 'missing_action'), {stripSession:true});
      const boards = form.querySelectorAll('input[name="bbsId"]'), articles = form.querySelectorAll('input[name="nttId"]');
      requireValue(action.origin === list.origin && action.pathname === '/site/board/selectBoardArticle.do' && !action.search &&
        boards.length === 1 && boards[0].getAttribute('value') === board &&
        articles.length === 1 && articles[0].getAttribute('value') === id, 'form_changed');
      // The public GET representation is independently present on official
      // indexed article pages and was verified without cookies or a POST.
      action.search = new URLSearchParams({bbsId:board,nttId:id});
      return notice(source, [source.channels[0].id], text(anchor), action.href, requireValue(text(cells[4]), 'missing_date'));
    });
  }
  if (source.id === 'grad_igse_main') {
    requireValue(needsGraduateDates(source), 'bad_source');
    const tables = [...document.querySelectorAll('table')].filter(table =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === '번호|제목|등록일|조회수');
    const table = requireValue(tables.length === 1 && tables[0], 'table_changed');
    return [...table.querySelectorAll('tbody tr')].map(row => {
      const cells = [...row.querySelectorAll('td')];
      requireValue(cells.length === 4, 'table_changed');
      const anchor = requireValue(cells[1].querySelector('a[href]'), 'missing_link');
      const link = anchor.getAttribute('href'), target = schoolURL(source, link);
      requireValue(target.origin === new URL(source.url).origin && target.pathname === '/igsesquare/news/index.asp' && target.searchParams.get('mode') === 'view' &&
        numeric(target, 'IDX') && numeric(target, 'no') && numeric(target, 'p') &&
        [...target.searchParams.keys()].every(key => ['mode','IDX','no','p'].includes(key)), 'bad_detail_url');
      const title = anchor.cloneNode(true);
      title.querySelectorAll('.new,.file,script,style').forEach(node => node.remove());
      return notice(source, [source.channels[0].id], text(title), link, requireValue(text(cells[2]), 'missing_date'));
    });
  }
  if (source.id === 'grad_ube_main') {
    const list = new URL(source.url);
    requireValue(source.university_id === '국제뇌교육종합대학원대학교' &&
      list.href === 'https://www.ube.ac.kr/hmpg/biz/kor/bbs/NoticeBbsList.do', 'bad_source');
    const form = requireValue(document.querySelector('form#listForm'), 'missing_form');
    requireValue(form.getAttribute('method')?.toUpperCase() === 'GET' &&
      form.querySelector('input[name="bbsMastrSn"]')?.getAttribute('value') === '1', 'form_changed');
    return [...form.querySelectorAll('table.st_table.board_defult tbody tr')].map(row => {
      const anchor = requireValue(row.querySelector('td.title a'), 'missing_title');
      const handler = anchor.getAttribute('onclick') ?? anchor.getAttribute('onClick');
      const id = requireValue(/^fnCmdViewForm\('([1-9]\d{0,19})'\);?$/.exec(handler ?? ''), 'missing_id')[1];
      const target = new URL('NoticeBbsView.do', list);
      target.searchParams.set('bbsSn', id);
      target.searchParams.set('bbsMastrSn', '1');
      target.searchParams.set('pageIndex', '1');
      return notice(source, [source.channels[0].id], text(anchor), target.href,
        requireValue(text(row.querySelector('td:nth-child(3)')), 'missing_date'));
    });
  }
  if (source.id === 'grad_hyo_main') {
    requireValue(source.university_id === '성산효대학원대학교' &&
      source.url === 'https://www.hyo.ac.kr/sub_bachelor/notice.php', 'bad_source');
    // The official markup has direct table/tr children and a nested title anchor.
    return [...document.querySelectorAll('table.board_table tr')].filter(row => row.querySelector('td.w_tit')).map(row => {
      const links = [...row.querySelectorAll('td.w_tit a[href]')].filter(a => {
        const href = a.getAttribute('href');
        return href && /(?:\?|&)mode=view(?:&|$)/.test(href);
      });
      const anchor = requireValue(links.length === 1 && links[0], 'missing_article_link');
      const link = anchor.getAttribute('href');
      const target = schoolURL(source, link);
      requireValue(target.pathname === '/sub_bachelor/notice.php' &&
        target.searchParams.get('mode') === 'view' && target.searchParams.get('b_name') === 'UND_NTC' &&
        numeric(target, 'number'), 'bad_detail_url');
      return notice(source, [source.channels[0].id], text(anchor), link,
        requireValue(text(row.querySelector('td.w_date')), 'missing_date'));
    });
  }
  if (source.id === 'grad_kdi_main') {
    const list = new URL(source.url);
    requireValue(source.university_id === '한국개발연구원국제정책대학원대학교' &&
      list.href === 'https://kdischool.ac.kr/board.es?mid=a10602010000&bid=0041', 'bad_source');
    const tables = [...document.querySelectorAll('table.tstyle_list')].filter(table =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === 'No.|Category|Title|Name|Date|Attachments|Hit');
    const table = requireValue(tables.length === 1 && tables[0], 'table_changed');
    return [...table.querySelectorAll('tbody tr')].map(row => {
      const cells = [...row.querySelectorAll('td')];
      requireValue(cells.length === 7, 'table_changed');
      const anchors = cells[2].querySelectorAll('a[href]');
      const anchor = requireValue(anchors.length === 1 && anchors[0], 'missing_title');
      const link = anchor.getAttribute('href');
      const target = schoolURL(source, link);
      requireValue(target.origin === list.origin && target.pathname === list.pathname &&
        target.searchParams.get('mid') === 'a10602010000' && target.searchParams.get('bid') === '0041' &&
        target.searchParams.get('act') === 'view' && numeric(target, 'list_no'), 'bad_detail_url');
      return notice(source, [source.channels[0].id], text(anchor), link,
        requireValue(text(cells[4]), 'missing_date'));
    });
  }
  return null;
}
