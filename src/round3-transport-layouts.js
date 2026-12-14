// Public lists whose official routes and visible metadata were reviewed after
// policy-transport checks. Keep each exception bound to its exact board.
export function parseRound3TransportHtml(source, document, { notice, schoolURL, text, requireValue }) {
  if (source.id === 'snu_main') {
    requireValue(source.university_id === '서울대학교' &&
      source.url === 'https://www.snu.ac.kr/snunow/notice/genernal', 'bad_source');
    const tables = [...document.querySelectorAll('table')].filter(table =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === '분류|제목|등록일');
    requireValue(tables.length === 1, 'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row => {
      const cells = [...row.children];
      requireValue(cells.length === 2 && cells.every(cell => cell.tagName === 'TD') &&
        cells[0].classList.contains('col-title') && cells[1].classList.contains('col-date'), 'table_changed');
      const anchor = requireValue(cells[0].querySelector('a[href]'), 'missing_link');
      const title = requireValue(anchor.querySelector('span.clip'), 'missing_title');
      const detail = schoolURL(source, anchor.getAttribute('href'));
      requireValue(detail.origin === 'https://www.snu.ac.kr' &&
        detail.pathname === '/snunow/notice/genernal' && !detail.hash &&
        [...detail.searchParams.keys()].sort().join(',') === 'bbsidx,md' &&
        detail.searchParams.get('md') === 'v' && /^[1-9]\d{0,19}$/.test(detail.searchParams.get('bbsidx') ?? ''), 'bad_detail_url');
      return notice(source, source.channels.map(channel => channel.id), text(title), detail.href, text(cells[1]));
    });
  }
  if (source.id === 'swwu_main') {
    const board = 'BBSMSTR_000000000001';
    requireValue(source.university_id === '수원여자대학교' &&
      source.url === `https://www.swwu.ac.kr/cop/bbs/${board}/selectBoardList.do?mn=ko`, 'bad_source');
    const tables = [...document.querySelectorAll('table.board')].filter(table =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === '번호|제목|작성자|작성일|조회|파일');
    requireValue(tables.length === 1 && tables[0].querySelectorAll('tbody').length === 1, 'table_changed');
    // The official HTML omits opening tr tags after its first row. Linkedom
    // preserves those later td elements directly under tbody. Flatten only
    // this reviewed six-column shape, retaining every visible notice.
    const cells = [...tables[0].querySelector('tbody').children].flatMap(child => {
      if (child.tagName === 'TR') {
        requireValue(child.children.length === 6 && [...child.children].every(cell => cell.tagName === 'TD'), 'table_changed');
        return [...child.children];
      }
      requireValue(child.tagName === 'TD', 'table_changed');
      return [child];
    });
    requireValue(cells.length > 0 && cells.length % 6 === 0, 'table_changed');
    return Array.from({ length: cells.length / 6 }, (_, index) => {
      const row = cells.slice(index * 6, index * 6 + 6);
      requireValue(row[1].classList.contains('left') && row[3].classList.contains('mobile'), 'table_changed');
      const anchor = requireValue(row[1].querySelector('a[href]'), 'missing_link');
      const detail = schoolURL(source, anchor.getAttribute('href'));
      requireValue(detail.origin === 'https://www.swwu.ac.kr' &&
        detail.pathname === `/cop/bbs/${board}/selectBoardArticle.do` && !detail.hash &&
        /^[1-9]\d{0,19}$/.test(detail.searchParams.get('nttId') ?? '') && detail.searchParams.get('bbsId') === board,
      'bad_detail_url');
      const allowedKeys = ['nttId', 'nm', 'pageIndex', 'mn', 'searchCnd', 'bbsId', 'searchWrd'];
      for (const key of detail.searchParams.keys()) {
        requireValue(allowedKeys.includes(key) && (key === 'mn' || detail.searchParams.getAll(key).length === 1), 'bad_detail_url');
      }
      const menus = detail.searchParams.getAll('mn');
      requireValue(menus.join(',') === 'adm,ko' || menus.join(',') === 'ko', 'bad_detail_url');
      // Both the supplied public link and the unique mn=ko GET were checked
      // against the same original heading and explicit publication date.
      detail.searchParams.delete('mn');
      detail.searchParams.append('mn', 'ko');
      return notice(source, source.channels.map(channel => channel.id), text(anchor), detail.href, text(row[3]));
    });
  }
  if (source.id === 'skuniv_main') {
    requireValue(source.university_id === '서경대학교' &&
      source.url === 'https://www.skuniv.ac.kr/notice?term=%EC%9D%BC%EB%B0%98', 'bad_source');
    const tables = document.querySelectorAll('table.board-list-table');
    requireValue(tables.length === 1 && tables[0].querySelectorAll('thead th').length === 4, 'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row => {
      const cells = [...row.children];
      requireValue(cells.length === 4 && cells.every(cell => cell.tagName === 'TD') &&
        cells[1].classList.contains('category-badge') && text(cells[1]) &&
        cells[2].classList.contains('post-title') && cells[3].classList.contains('post-info'), 'table_changed');
      const anchor = requireValue(cells[2].querySelector('a[href]'), 'missing_link');
      const date = [...cells[3].querySelectorAll('.post-info-wrap > div')].filter(node =>
        node.children.length === 0 && /^\d{4}-\d{2}-\d{2}$/.test(text(node)));
      requireValue(date.length === 1, 'missing_date');
      const detail = schoolURL(source, anchor.getAttribute('href'));
      requireValue(detail.origin === 'https://www.skuniv.ac.kr' && /^\/notice\/[1-9]\d{0,19}$/.test(detail.pathname) &&
        !detail.hash && detail.searchParams.getAll('term').length === 1 && detail.searchParams.get('term') === '일반' &&
        [...detail.searchParams.keys()].every(key => ['term', 'page_number'].includes(key)) &&
        detail.searchParams.getAll('page_number').length <= 1 &&
        (!detail.searchParams.has('page_number') || /^[1-9]\d{0,5}$/.test(detail.searchParams.get('page_number'))), 'bad_detail_url');
      // page_number is a return-to-list preference. The public GET without it
      // was verified against the same heading and explicit registration date.
      detail.searchParams.delete('page_number');
      return notice(source, source.channels.map(channel => channel.id), text(anchor), detail.href, text(date[0]));
    });
  }
  if (source.id === 'sw_main') {
    requireValue(source.university_id === '성운대학교' &&
      source.url === 'https://sw.ac.kr/sw/promotion/notice.do', 'bad_source');
    const tables = [...document.querySelectorAll('table.board-table')].filter(table =>
      [...table.querySelectorAll('thead th')].map(text).join('|') === '번호|제목|작성자|작성일|조회|파일');
    requireValue(tables.length === 1, 'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row => {
      const cells = [...row.children];
      requireValue(cells.length === 6 && cells.every(cell => cell.tagName === 'TD') &&
        cells[1].classList.contains('b-td-left'), 'table_changed');
      const anchor = requireValue(cells[1].querySelector('.b-title-box a[href]'), 'missing_link');
      const detail = schoolURL(source, anchor.getAttribute('href'));
      requireValue(detail.origin === 'https://sw.ac.kr' && detail.pathname === '/sw/promotion/notice.do' && !detail.hash &&
        [...detail.searchParams.keys()].sort().join(',') === 'article.offset,articleLimit,articleNo,mode' &&
        detail.searchParams.get('mode') === 'view' && /^[1-9]\d{0,19}$/.test(detail.searchParams.get('articleNo') ?? '') &&
        detail.searchParams.get('article.offset') === '0' && detail.searchParams.get('articleLimit') === '10', 'bad_detail_url');
      const title = anchor.cloneNode(true);
      for (const badge of title.querySelectorAll('.b-notice')) {
        requireValue(/^\[?공지\]?$/.test(text(badge)), 'title_changed');
        badge.remove();
      }
      // The dedicated column is the publication date; mobile summary text can
      // instead show the update date. reviewedDate applies the checked lifespan.
      requireValue(/^\d{2}\.\d{2}\.\d{2}$/.test(text(cells[3])), 'bad_date');
      return notice(source, source.channels.map(channel => channel.id), text(title), detail.href, text(cells[3]));
    });
  }
  if (source.id === 'kangnam_main') {
    const menu = 'f19069e6134f8f8aa7f689a4a675e66f';
    requireValue(source.university_id === '강남대학교' && source.group === 'category' &&
      source.url === `https://web.kangnam.ac.kr/menu/${menu}.do`, 'bad_source');
    const containers = [...document.querySelectorAll('.tbody')].filter(node =>
      node.querySelector('a.detailLink, a.detailLinkNologin'));
    requireValue(containers.length === 1, 'table_changed');
    return [...containers[0].children].flatMap(row => {
      const cells = [...row.children];
      requireValue(row.tagName === 'UL' && cells.length === 7 && cells.every(cell => cell.tagName === 'LI'), 'table_changed');
      if (cells[1].querySelector('a.detailLinkNologin')) return [];
      const anchor = requireValue(cells[1].querySelector('a.detailLink[data-params]'), 'missing_link');
      const params = JSON.parse(anchor.getAttribute('data-params'));
      requireValue(params && typeof params === 'object' && !Array.isArray(params) &&
        Object.keys(params).sort().join(',') === 'encMenuBoardSeq,encMenuSeq,scrtWrtiYn' &&
        typeof params.scrtWrtiYn === 'boolean', 'invalid_public_metadata');
      if (params.scrtWrtiYn) return [];
      requireValue(/^[a-f0-9]{32}$/.test(params.encMenuSeq ?? '') &&
        /^[a-f0-9]{32}$/.test(params.encMenuBoardSeq ?? ''), 'bad_detail_url');
      const category = requireValue(text(cells[2]), 'missing_category');
      const channel = requireValue(source.channels.find(item => item.label === category) ??
        source.channels.find(item => item.label === '기타'), 'unknown_category');
      const detail = new URL(`/menu/board/info/${menu}.do`, source.url);
      detail.search = new URLSearchParams({ scrtWrtiYn: 'false', encMenuSeq: params.encMenuSeq,
        encMenuBoardSeq: params.encMenuBoardSeq }).toString();
      requireValue(/^\d{2}\.\d{2}\.\d{2}$/.test(text(cells[5])), 'bad_date');
      return [notice(source, [channel.id], text(anchor), detail.href, text(cells[5]))];
    });
  }
  if (source.id === 'sangha_academic') {
    requireValue(source.university_id === '중앙승가대학교' &&
      source.url === 'https://www.sangha.ac.kr/SANGHA/?ACT=BOARD_NOTICE&FOR', 'bad_source');
    const tables = [...document.querySelectorAll('table.table')].filter(table => table.querySelector('b.boardTitle'));
    requireValue(tables.length === 1, 'table_changed');
    return [...tables[0].querySelectorAll('tr')].map(row => {
      const cells = [...row.children];
      requireValue(cells.length === 2 && cells.every(cell => cell.tagName === 'TD'), 'table_changed');
      const anchor = requireValue(cells[1].querySelector('a[href]'), 'missing_link');
      const title = requireValue(anchor.querySelector('b.boardTitle'), 'missing_title');
      const metadata = [...anchor.children].filter(node => node.tagName === 'DIV');
      requireValue(metadata.length === 3 && text(metadata[1]) === '', 'table_changed');
      const date = requireValue(/^[^/]{1,60} \/ (\d{4}-\d{2}-\d{2})$/.exec(text(metadata[0])), 'missing_date')[1];
      // The observed goAppPage function assigns this literal argument directly
      // to location.href. Do not execute any page script or accept another route.
      const literal = requireValue(/^javascript:goAppPage\('(\?[^']+)'\);$/.exec(anchor.getAttribute('href')), 'unsupported_link')[1];
      const detail = schoolURL(source, literal);
      requireValue(detail.origin === 'https://www.sangha.ac.kr' && detail.pathname === '/SANGHA/' && !detail.hash &&
        [...detail.searchParams.keys()].sort().join(',') === 'ACT,CATEIDX,IDX,MODE,Page,SEARCHTEXT' &&
        detail.searchParams.get('ACT') === 'BOARD_NOTICE' && detail.searchParams.get('MODE') === 'VIEW' &&
        /^[1-9]\d{0,19}$/.test(detail.searchParams.get('IDX') ?? '') && detail.searchParams.get('Page') === '1' &&
        detail.searchParams.get('CATEIDX') === '' && detail.searchParams.get('SEARCHTEXT') === '', 'bad_detail_url');
      return notice(source, source.channels.map(channel => channel.id), text(title), detail.href, date);
    });
  }
  return null;
}
