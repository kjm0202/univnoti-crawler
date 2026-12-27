import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { mergeNotices, parsePage, publicationDate, schoolURL, SourceError, paginationKey } from './parser.js';

// Each layout is bound to an official list URL and institution. Detail URLs
// are read-only and must carry the matching board/article identifiers.
const layouts = new Map();
function add(prefix, school, host, family, specs) {
  for (const [suffix, label, category, path, extra = {}] of specs) {
    const id = prefix + '_' + suffix;
    const url = 'https://' + host + path;
    const source = { id, university_id: school, label, url, allowed_hosts: [host],
      adapter: 'html', channels: [{ id, label, category, campus: null }] };
    if (family === 'rgu') source.identity = 'gnuboard';
    layouts.set(id, { source, family, ...extra });
  }
}
const hf = (route, category) => '/kr/education/notice-' + route + '.do?mode=list&srCategoryId=' + category + '&srStartDt=&srEndDt=&srSearchKey=article_title&srSearchVal=';
add('hongik', '홍익대학교', 'www.hongik.ac.kr', 'hongik', [
  ['main', '공지사항', '일반', '/kr/newscenter/notice.do', { general: true }],
  ['undergrad_academic', '학부 학사', '학사', hf('undergrad', 23), { detailPath: '/kr/newscenter/notice.do', categoryId: '500', localCategoryId: '23' }],
  ['undergrad_scholarship', '학부 장학', '장학', hf('undergrad', 24), { detailPath: '/kr/newscenter/notice.do', categoryId: '501', localCategoryId: '24' }],
  ['grad_scholarship', '대학원 장학', '장학', hf('grad', 379), { categoryId: '379' }],
  ['admission', '입학공지', '기타', '/kr/admission/notice-admission.do'],
  ['military', '병무공지', '학생생활', '/kr/admission/notice-military.do'],
]);
add('sejong', '세종대학교', 'www.sejong.ac.kr', 'sejong', [
  ['main', '일반공지', '일반', '/kor/intro/notice1.do'],
  ['academic', '학사공지', '학사', '/kor/intro/notice3.do'],
  ['scholarship', '장학', '장학', '/kor/intro/notice7.do'],
  ['employment', '취업', '취업/인턴', '/kor/intro/notice6.do'],
  ['admission', '입학공지', '기타', '/kor/intro/notice2.do'],
  ['international_kr', '국제교류(KR)', '국제교류', '/kor/intro/notice4.do'],
  ['international_en', '국제교류(EN)', '국제교류', '/kor/intro/notice5.do'],
  ['recruitment', '채용/모집', '취업/인턴', '/kor/intro/notice8.do'],
  ['regulations', '규정 공지사항', '기타', '/kor/intro/regulations-notice.do'],
]);
add('sookmyung', '숙명여자대학교', 'www.sookmyung.ac.kr', 'cms', [
  ['main', '주요 공지', '일반', '/kr/news/important-notice.do'],
]);
add('jj', '전주대학교', 'www.jj.ac.kr', 'jj', [
  ['main', '일반공지', '일반', '/jj/community/notice01.do'],
  ['academic', '학사', '학사', '/jj/community/notice02.do'],
  ['scholarship', '장학', '장학', '/jj/community/notice03.do'],
  ['registration', '등록', '학사', '/jj/community/notice04.do'],
  ['dorm', '스타타워 공지사항', '기숙사', '/startower/community/notice.do'],
  ['recruitment', '채용', '취업/인턴', '/jj/community/notice07.do'],
  ['activities', '학생활동', '비교과/행사', '/jj/community/notice08.do'],
]);
const kn = (n, key) => '/www/selectBbsNttList.do?bbsNo=' + n + '&key=' + key;
add('knue', '한국교원대학교', 'www.knue.ac.kr', 'knue', [
  ['main', '대학소식', '일반', kn(25, 806)],
  ['academic', '학사공지', '학사', kn(26, 807)],
  ['scholarship', '장학', '장학', kn(207, 1443)],
  ['employment', '취업정보', '취업/인턴', kn(12, 574)],
  ['registration', '등록', '학사', kn(11, 550)],
  ['student', '대학생활', '학생생활', kn(259, 1630)],
]);
add('cnue', '춘천교육대학교', 'www.cnue.ac.kr', 'cms', [
  ['main', '대학공지', '일반', '/cnue/news/notice01.do', { from: 1939 }],
  ['academic', '학사공지', '학사', '/cnue/news/notice02.do', { from: 1939 }],
  ['student', '학생공지', '학생생활', '/cnue/news/notice03.do', { from: 1939 }],
  ['recruitment', '채용공지', '취업/인턴', '/cnue/news/notice04.do', { from: 1939 }],
]);
add('knsu', '한국체육대학교', 'www.knsu.ac.kr', 'cms', [
  ['main', '공지사항', '일반', '/knsu/unilife/notice.do', { from: 1976 }],
]);
const kt = (id, mid) => '/notice/list.es?mid=a106040' + mid + '0000&board_id=' + id;
add('koreatech', '한국기술교육대학교', 'www.koreatech.ac.kr', 'koreatech', [
  ['main', '일반공지', '일반', kt(14, 1)],
  ['scholarship', '장학공지', '장학', kt(15, 2)],
  ['academic', '학사공지', '학사', kt(16, 3)],
  ['recruitment', '채용공지', '취업/인턴', kt(150, 4)],
]);
add('sewu', '숭의여자대학교', 'ipsi.sewu.ac.kr', 'cms', [
  ['main', '공지사항', '일반', '/sewu/news/notice.do'],
  ['chapel', '채플 공지사항', '학생생활', '/sewu/life/chapel02.do'],
  ['volunteer', '사회봉사 공지사항', '비교과/행사', '/sewu/life/social-service02.do'],
]);
const dw = (board, id) => '/mbs/daewon/jsp/board/list.jsp?boardId=' + board + '&id=' + id;
add('daewon', '대원대학교', 'www.daewon.ac.kr', 'daewon', [
  ['academic', '학사공지', '학사', dw(21, 'daewon_050102000000')],
  ['student_resources', '대학생활안내자료실', '학생생활', dw(1599, 'daewon_040608000000')],
]);
add('anyang', '안양대학교', 'www.anyang.ac.kr', 'cms', [
  ['main', '공지사항', '일반', '/main/communication/notice.do', { from: 1948 }],
  ['news', '학교소식', '일반', '/main/communication/school-news.do', { from: 1948 }],
]);
add('gw', '강원도립대학교', 'www.gw.ac.kr', 'gw', [
  ['main', '공지사항', '일반', '/po/portal/community/notice'],
  ['news', '새소식', '일반', '/po/portal/community/news'],
  ['scholarship', '장학안내', '장학', '/po/portal/educational/scholarship'],
]);
add('sangji', '상지대학교', 'www.sangji.ac.kr', 'sangji', [
  ['admission', '입학 공지사항', '기타', '/prog/bbsArticle/BBSMSTR_000000007144/list.do?cmsNoStr=1189'],
]);
add('suwon', '수원대학교', 'ipsi.suwon.ac.kr', 'suwon', [
  ['admission', '입학공지', '기타', '/board/notice/list'],
]);
add('grad_rgu', '개신대학원대학교', 'www.rgu.ac.kr', 'rgu', [
  ['main', '공지사항', '일반', '/bbs/board.php?bo_table=notice_ilban', { from: 1980 }],
]);

export const round4UnlockedSources = [...layouts.values()].map(x => x.source);
export const reviewedDatesRound4Unlocked = new Map([...layouts].filter(([, l]) => l.from).map(([id, l]) => {
  const u = new URL(l.source.url);
  return [id, { school: l.source.university_id, host: u.hostname, path: u.pathname, from: l.from }];
}));

const requireValue = (value, code) => {
  if (!value) throw new SourceError(code);
  return value;
};
const text = node => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const only = (root, selector, requireValue, code = 'missing_link') => {
  const nodes = root.querySelectorAll(selector);
  requireValue(nodes.length === 1, code);
  return nodes[0];
};
const digits = /^[1-9]\d{0,19}$/;
const keyIs = (url, name, expected) => url.searchParams.getAll(name).length === 1 && url.searchParams.get(name) === expected;
const articleId = (url, key) => url.searchParams.getAll(key).length === 1 && digits.test(url.searchParams.get(key));
const permittedKeys = (url, keys) => !url.hash && [...url.searchParams.keys()].every(k => keys.includes(k))
  && [...new Set(url.searchParams.keys())].every(k => url.searchParams.getAll(k).length === 1);
const titleText = (node, text, requireValue) => {
  const copy = requireValue(node, 'missing_title').cloneNode(true);
  copy.querySelectorAll('img,svg,script,style,.new,.blind,.sr-only,.sound_only,.b-notice,.icon_notice,.b-new,.b-file,.icon-file,.b-status,[aria-hidden="true"]').forEach(n => n.remove());
  return requireValue(text(copy), 'missing_title');
};
function layoutFor(source, requireValue) {
  const layout = layouts.get(source.id);
  if (!layout) return null;
  const expected = layout.source;
  requireValue(source.university_id === expected.university_id && source.url === expected.url &&
    source.adapter === 'html' && source.allowed_hosts.length === 1 &&
    source.allowed_hosts[0] === expected.allowed_hosts[0] && source.channels.length === 1 &&
    source.channels[0].id === expected.channels[0].id && source.identity === expected.identity,
  'unverified_list_route');
  return layout;
}
function expandDate(layout, value, requireValue, now = Date.now()) {
  const input = value.replace(/^(?:등록일|작성일|게시일)\s*:?\s*/, '');
  const full = /^(\d{4})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})\.?$/.exec(input);
  if (full) return full.slice(1).join('-');
  const short = /^(\d{2})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})\.?$/.exec(input);
  requireValue(short && layout.from, 'bad_date');
  const through = new Date(now + 9 * 3600_000).getUTCFullYear() + 1;
  const years = [];
  for (let c = Math.floor(layout.from / 100); c <= Math.floor(through / 100); c++) {
    const year = c * 100 + Number(short[1]);
    if (year >= layout.from && year <= through) years.push(year);
  }
  requireValue(years.length === 1, 'ambiguous_short_date');
  return [years[0], short[2], short[3]].join('-');
}

function checkedDetail(layout, source, raw, schoolURL, requireValue) {
  const list = new URL(source.url), url = schoolURL(source, raw, { stripSession: true });
  const family = layout.family;
  let good = false;
  if (['cms', 'sejong', 'jj', 'hongik'].includes(family)) {
    const central = url.pathname === (layout.detailPath ?? list.pathname);
    const local = !!layout.localCategoryId && url.pathname === list.pathname &&
      keyIs(url, 'noCat', layout.localCategoryId) && keyIs(url, 'srCategoryId', layout.localCategoryId);
    const education = layout.general && family === 'hongik' && (
      (url.pathname === '/kr/education/notice-undergrad.do' && ['23','24'].includes(url.searchParams.get('noCat'))) ||
      (url.pathname === '/kr/education/notice-grad.do' && ['379','380','381','383','742'].includes(url.searchParams.get('noCat')))
    );
    good = (central || local || education) && keyIs(url, 'mode', 'view') &&
      articleId(url, 'articleNo') && permittedKeys(url, ['mode','articleNo','article.offset','articleLimit',
        'noCat','srCategoryId','srSearchKey','srSearchVal','srStartDt','srEndDt','searchKey','searchVal']);
    if (layout.categoryId) good &&= local || keyIs(url, 'noCat', layout.categoryId);
  } else if (family === 'knue') {
    good = url.pathname === '/www/selectBbsNttView.do' && articleId(url, 'nttNo') &&
      ['bbsNo','key'].every(k => keyIs(url, k, list.searchParams.get(k))) &&
      permittedKeys(url, ['key','bbsNo','nttNo','pageIndex','searchCnd','searchKrwd','integrDeptCode']);
  } else if (family === 'koreatech') {
    good = url.pathname === '/notice/view.es' && articleId(url, 'post_seq') &&
      ['mid','board_id'].every(k => keyIs(url, k, list.searchParams.get(k))) &&
      permittedKeys(url, ['mid','board_id','post_seq','prefix_id','page','nPage','list_no','keyField','keyWord']);
  } else if (family === 'daewon') {
    good = url.pathname === '/mbs/daewon/jsp/board/view.jsp' && articleId(url, 'boardSeq') &&
      keyIs(url, 'boardId', list.searchParams.get('boardId')) &&
      permittedKeys(url, ['spage','boardId','boardSeq','mcategoryId','id']);
  } else if (family === 'rgu') {
    good = url.pathname === '/bbs/board.php' && articleId(url, 'wr_id') &&
      keyIs(url, 'bo_table', list.searchParams.get('bo_table')) &&
      permittedKeys(url, ['bo_table','wr_id','page','sca','sfl','stx','sop','spt','sst','sod']);
  } else if (family === 'gw') {
    good = url.pathname === list.pathname && articleId(url, 'articleSeq') &&
      permittedKeys(url, ['articleSeq']);
  } else if (family === 'sangji') {
    const board = list.pathname.split('/').at(-2);
    good = url.pathname === '/prog/bbsArticle/' + board + '/view.do' &&
      keyIs(url, 'bbsId', board) && url.searchParams.getAll('nttId').length === 1 &&
      /^B[0-9A-Za-z]{8,40}$/.test(url.searchParams.get('nttId')) &&
      permittedKeys(url, ['bbsId','nttId','cmsNoStr','kind','pageIndex']);
  } else if (family === 'suwon') {
    good = /^\/board\/notice\/read\/[1-9]\d{0,19}$/.test(url.pathname) && !url.search && !url.hash;
  }
  return requireValue(good, 'bad_detail_url') && url;
}

// Keep public original links unchanged. Remove only parameters known to be
// menu/filter context, not the article or board identity.
export function normalizeRound4UnlockedIdentity(source, url, requireValue = (v, c) => { if (!v) throw new SourceError(c); return v; }) {
  const layout = layoutFor(source, requireValue);
  if (!layout) return;
  const { family } = layout;
  if (['cms', 'hongik', 'jj', 'sejong'].includes(family) && keyIs(url, 'mode', 'view') && articleId(url, 'articleNo')) {
    for (const key of ['noCat','srCategoryId','srSearchKey','srSearchVal','srStartDt','srEndDt','searchKey','searchVal']) url.searchParams.delete(key);
    // Hongik's filtered undergraduate boards already link to the central
    // newscenter article; their URLs normalize to the same key naturally.
  } else if (family === 'daewon' && articleId(url, 'boardSeq')) {
    for (const key of ['spage','mcategoryId','id']) url.searchParams.delete(key);
  } else if (family === 'koreatech' && articleId(url, 'post_seq')) {
    for (const key of ['prefix_id','keyField','keyWord','list_no']) url.searchParams.delete(key);
  } else if (family === 'knue' && articleId(url, 'nttNo')) {
    for (const key of ['searchCnd','searchKrwd','integrDeptCode']) url.searchParams.delete(key);
  } else if (family === 'sangji' && url.searchParams.has('nttId')) {
    for (const key of ['cmsNoStr','kind']) url.searchParams.delete(key);
  } else if (family === 'rgu' && articleId(url, 'wr_id')) {
    for (const key of ['sca','sfl','stx','sop','spt','sst','sod']) url.searchParams.delete(key);
  }
}

function tableRows(document, tableSelector, requireValue) {
  const table = only(document, tableSelector, requireValue, 'missing_table');
  return [...table.querySelectorAll('tbody tr')].filter(row => row.closest('table') === table);
}
function headerDate(row, requireValue, text) {
  const table = row.closest('table');
  const heads = [...table.querySelectorAll('thead th')].map(text);
  const idx = heads.findIndex(x => /^(?:등록일|작성일|게시일|날짜|일자|작성일자|등록일자)$/.test(x));
  const cells = [...row.children].filter(c => c.localName === 'td' || c.localName === 'th');
  requireValue(idx >= 0 && heads.length === cells.length, 'table_changed');
  return text(cells[idx]);
}

export function parseRound4UnlockedHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = layoutFor(source, requireValue);
  if (!layout) return null;
  const { family } = layout;
  const list = new URL(source.url);
  let rows;
  if (family === 'hongik') rows = tableRows(document, '.bn-list-common.documents-list > table', requireValue);
  else if (family === 'sejong') rows = tableRows(document, '.b-list-common-wrap table', requireValue);
  else if (family === 'jj') rows = tableRows(document, '.bn-list-common01 table.board-table', requireValue);
  else if (family === 'cms') rows = tableRows(document, '.bn-list-common01 table', requireValue);
  else if (family === 'knue') rows = tableRows(document, 'form#bbsNttForm table.p-table', requireValue);
  else if (family === 'koreatech') rows = tableRows(document, '.board-list table', requireValue);
  else if (family === 'daewon') rows = tableRows(document, '.bbs_list table', requireValue);
  else if (family === 'rgu') rows = tableRows(document, 'form#fboardlist table', requireValue);
  else if (family === 'gw') rows = tableRows(document, 'table.skinTb.skinTb-data-resList', requireValue);
  else if (family === 'sangji') rows = tableRows(document, 'table.board_list', requireValue);
  else if (family === 'suwon') rows = [...only(document, 'ul.board_list', requireValue, 'missing_table').querySelectorAll('li')];
  requireValue(rows.length > 0 && rows.length <= 200, 'unexpected_count');
  return rows.flatMap(row => {
    let a, title, date, href;
    if (family === 'hongik' || family === 'sejong') {
      a = only(row, 'td.b-td-left a[href*="articleNo="]', requireValue);
      title = titleText(only(a, '.b-title', requireValue, 'missing_title'), text, requireValue);
      date = text(only(row, '.b-date', requireValue, 'missing_date'));
      href = a.getAttribute('href');
    } else if (family === 'jj') {
      a = only(row, 'td.b-td-title .b-title-box a[href*="articleNo="]', requireValue);
      // The CMS has separate undated pinned shortcut rows; do not invent a
      // publication date or treat the shortcut as an independent notice.
      if (row.classList.contains('b-noti-box') && !row.querySelector('.b-date')) return [];
      title = titleText(a, text, requireValue);
      date = text(only(row, '.b-date', requireValue, 'missing_date'));
      href = a.getAttribute('href');
      const dataId = a.getAttribute('data-article-no');
      if (dataId) requireValue(new URL(href, source.url).searchParams.get('articleNo') === dataId, 'bad_detail_url');
    } else if (family === 'cms') {
      a = only(row, 'td.b-td-title a[href*="articleNo="]', requireValue);
      title = titleText(a, text, requireValue);
      date = headerDate(row, requireValue, text);
      href = a.getAttribute('href');
    } else if (family === 'knue' || family === 'koreatech' || family === 'daewon' || family === 'rgu') {
      const selector = { knue: 'td.p-subject a[href]', koreatech: 'td.txt_left a[href]',
        daewon: 'td.bbs_block a[href]', rgu: 'td.td_subject a[href]' }[family];
      a = only(row, selector, requireValue);
      title = titleText(a, text, requireValue);
      date = headerDate(row, requireValue, text);
      href = a.getAttribute('href');
    } else if (family === 'gw') {
      const form = only(document, 'form[name="mForm"]', requireValue, 'unverified_detail_route');
      requireValue(form.getAttribute('action') === list.pathname &&
        form.getAttribute('method')?.toLowerCase() === 'post' &&
        form.querySelector('input[name="articleSeq"]'), 'unverified_detail_route');
      a = only(row, 'td.skinTb-sbj a.btn-board-view', requireValue);
      requireValue(a.getAttribute('href') === '#nolink' && digits.test(a.getAttribute('data-seq')), 'bad_detail_url');
      href = list.pathname + '?articleSeq=' + a.getAttribute('data-seq');
      title = titleText(a, text, requireValue);
      date = text(only(row, 'td.skinTb-date', requireValue, 'missing_date'));
    } else if (family === 'sangji') {
      a = only(row, 'td.subject a[href="#view"]', requireValue);
      const match = requireValue(/^javascript:\s*fn_search_detail\('(B[0-9A-Za-z]{8,40})'\);\s*return false;?$/.exec(a.getAttribute('onclick') ?? ''), 'missing_link');
      const board = list.pathname.split('/').at(-2);
      href = '/prog/bbsArticle/' + board + '/view.do?bbsId=' + board + '&nttId=' + match[1];
      // Preserve the public view link when the template also exposes it in
      // the attachment cell; never treat the attachment as the article.
      const exposed = row.querySelector('a[href*="/view.do?"][href*="nttId="]');
      if (exposed) {
        const u = schoolURL(source, exposed.getAttribute('href'), { stripSession: true });
        requireValue(u.pathname === href.split('?')[0] && keyIs(u, 'bbsId', board) &&
          keyIs(u, 'nttId', match[1]), 'bad_detail_url');
      }
      title = titleText(a, text, requireValue);
      date = headerDate(row, requireValue, text);
    } else if (family === 'suwon') {
      a = only(row, 'a.tr[href]', requireValue);
      title = titleText(only(a, '.board_tit', requireValue, 'missing_title'), text, requireValue);
      date = text(only(a, '.board_date', requireValue, 'missing_date'));
      href = a.getAttribute('href');
    }
    const detail = checkedDetail(layout, source, href, schoolURL, requireValue);
    // Undergrad 학사/장학 each have their own source. The main newscenter
    // also contains these same articleNo/noCat combinations; exclude them.
    if (layout.general && (['500','501'].includes(detail.searchParams.get('noCat')) ||
        detail.pathname === '/kr/education/notice-undergrad.do' ||
        (detail.pathname === '/kr/education/notice-grad.do' && keyIs(detail, 'noCat', '379')))) return [];
    return [notice(source, [source.channels[0].id], title, detail.href, expandDate(layout, date, requireValue))];
  });
}

function standaloneNotice(source, channels, title, href, date) {
  const url = schoolURL(source, href, { stripSession: true });
  requireValue(!url.hash && url.href.length <= 2048, 'bad_detail_url');
  const original_url = url.href;
  normalizeRound4UnlockedIdentity(source, url, requireValue);
  for (const key of [...url.searchParams.keys()]) {
    if (paginationKey.test(key) || /^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  requireValue(url.href !== source.url && title.length <= 1000, 'bad_detail_url');
  return { canonical_key: createHash('sha256').update(url.href).digest('hex'), title,
    original_url, published_at: publicationDate(date), channel_ids: channels };
}

// Standalone verification uses the same layout function that the production
// parser will call. No shared file changes are required in the worker.
export function parseBatchPage(source, body, pageUrl = source.url) {
  if (!layouts.has(source.id)) return parsePage(source, body, pageUrl);
  requireValue(pageUrl === source.url, 'unverified_list_route');
  requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0, 4096)), 'blocked');
  const document = parseHTML(body).document;
  requireValue(![...document.querySelectorAll('meta[name]')].some(tag =>
    /^univnoti$/i.test(tag.getAttribute('name')) &&
    /\b(noindex|nofollow|none)\b/i.test(tag.getAttribute('content') ?? '')), 'blocked');
  const items = parseRound4UnlockedHtml(source, document, { notice: standaloneNotice, schoolURL, text, requireValue });
  requireValue(items.length > 0 && items.length <= 200, 'unexpected_count');
  const unique = new Map();
  mergeNotices(unique, items);
  return { items: [...unique.values()], nextUrl: null };
}
