import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { mergeNotices, parsePage, publicationDate, schoolURL, SourceError, paginationKey } from './parser.js';

// Bind each verified public list to its actual institution, board and article route.
const layouts = new Map();
function add(id, school, host, label, category, path, spec) {
  const source = { id, university_id: school, label, url: new URL(path, 'https://' + host).href,
    allowed_hosts: [host], adapter: 'html', channels: [{ id, label, category, campus: null }] };
  if (spec.family === 'grad') source.identity = 'gnuboard';
  layouts.set(id, { source, ...spec });
}
for (const [suffix, label, category, nav, code] of [
  ['academic','학사공지','학사','dhu1574335880','schoolnotice'],
  ['main','일반공지','일반','dhu1574335874','notice'],
  ['scholarship','장학공지','장학','dhu1574335885','scholarshipnotice'],
  ['education','교육공지','학사','dhu1574335895','edu'],
  ['exchange','국제교류 모집공고','국제교류','exc1574831872','f6D985bpak3J'],
]) {
  const exchange = suffix === 'exchange';
  add('dhu_' + suffix, '대구한의대학교', 'www.dhu.ac.kr', label, category,
    (exchange ? '/HOME/exchange/sub.htm' : '/pages/sub.htm') + '?nav_code=' + nav,
    { family: exchange ? 'exchange' : 'dhu', table: exchange ? 'ex_bbs_data_exchange' : 'cs_bbs_data', nav, code });
}
for (const [suffix, label, path, code] of [
  ['admission','입학공지','01','ipsiNotice'], ['admission_resources','입학자료실','06','ipsiDataroom'],
]) add('kbsu_' + suffix, '경북과학대학교', 'ipsi.kbsu.ac.kr', label, '기타', '/admission/board/' + path + '.htm',
  { family: 'kbsu', table: 'cs_bbs_data', code });
for (const [suffix, label, category, path, board] of [
  ['main','공지사항','일반','/ht_ml/w_03ed/3010.php','main3010'],
  ['admission','대학 입학공지','기타','/admission/w_03ed/3000.php','site3000'],
  ['theology_admission','신학대학원 입학공지','기타','/admission/w_04ed/4100.php','site4100'],
  ['graduate_admission','대학원 입학공지','기타','/admission/w_05ed/5100.php','site5100'],
]) add('sjs_' + suffix, '서울장신대학교', 'www.sjs.ac.kr', label, category, path, { family: 'sjs', board });
for (const [suffix, label, category] of [['academic','학사일정','학사'],['main','공지내용','일반']]) {
  add('grad_sunhakup_' + suffix, '선학유피대학원대학교', 'www.sunhakup.ac.kr', label, category,
    '/bbs/board.php?bo_table=04_community01&sca=' + encodeURIComponent(label), { family: 'grad', filter: label });
}
// Overall and category channels intentionally overlap; the canonical article
// identity is independent of the selected category and pagination context.
for (const [suffix, label, category, filter, marker] of [
  ['all','전체공지','일반',null,null], ['main','일반','일반','0','일반'],
  ['academic','학사','학사','1','학사'], ['student','학생','학생생활','2','학생'],
  ['volunteer','봉사','비교과/행사','3','봉사'], ['scholarship','등록/장학','장학','4','등록/장학'],
  ['external','외부','기타','8','외부'], ['international','국제교류','국제교류','9','국제교류'],
  ['international_students','국제학생','국제교류','10','국제학생'],
  ['job','취업정보','취업/인턴',null,null],
]) add('kw_' + suffix, '광운대학교', 'www.kw.ac.kr', label, category,
  '/ko/life/' + (suffix === 'job' ? 'job' : 'notice') + '.jsp' + (filter === null ? '' : '?srCategoryId=' + filter),
  { family: 'kw', filter, marker });

export const round4RescueSources = [...layouts.values()].map(l => l.source);
const requireValue = (v, code) => { if (!v) throw new SourceError(code); return v; };
const norm = s => (s ?? '').replace(/\s+/g, ' ').trim();
const text = node => norm(node?.textContent);
const digits = /^[1-9]\d{0,19}$/;
const keyIs = (u, k, v) => u.searchParams.getAll(k).length === 1 && u.searchParams.get(k) === v;
const numeric = (u, k) => u.searchParams.getAll(k).length === 1 && digits.test(u.searchParams.get(k) ?? '');
const keys = (u, allowed) => !u.hash && [...u.searchParams.keys()].every(k => allowed.includes(k) && u.searchParams.getAll(k).length === 1);
function only(root, selector, require, code = 'missing_link') {
  const found = root.querySelectorAll(selector);
  require(found.length === 1, code);
  return found[0];
}
function layoutFor(source, require) {
  const l = layouts.get(source.id);
  if (!l) return null;
  const expected = l.source;
  require(source.university_id === expected.university_id && source.url === expected.url &&
    source.adapter === 'html' && source.allowed_hosts.length === 1 && source.allowed_hosts[0] === expected.allowed_hosts[0] &&
    source.channels.length === 1 && source.channels[0].id === expected.channels[0].id &&
    source.identity === expected.identity, 'unverified_list_route');
  return l;
}
const encodedFamilies = ['dhu','exchange','kbsu'];
const encodedKeys = ['idx','startPage','listNo','table','nav_code','code','search_item','search_order','order_list','list_scale','view_level','view_cate','view_cate2'];
function encodedFields(l, url, require) {
  require(keys(url, ['mode','mv_data']) && keyIs(url,'mode','view') && url.searchParams.has('mv_data'), 'bad_detail_url');
  const raw = url.searchParams.get('mv_data');
  require(raw.length <= 1800 && /^[A-Za-z0-9+/]+={0,2}\|\|$/.test(raw), 'bad_detail_url');
  const b64 = raw.slice(0,-2), bytes = Buffer.from(b64,'base64');
  require(bytes.toString('base64') === b64, 'bad_detail_url');
  const fields = new URLSearchParams(bytes.toString('utf8'));
  require([...fields.keys()].every(k => encodedKeys.includes(k) && fields.getAll(k).length === 1) &&
    digits.test(fields.get('idx') ?? '') && fields.get('table') === l.table && fields.get('code') === l.code &&
    (l.nav ? fields.get('nav_code') === l.nav : !fields.has('nav_code')), 'bad_detail_url');
  return fields;
}
function checkedDetail(l, source, raw, schoolURL, require) {
  const list = new URL(source.url), url = schoolURL(source, raw, { stripSession: true });
  require(url.origin === list.origin && url.pathname === list.pathname && !url.hash, 'bad_detail_url');
  if (encodedFamilies.includes(l.family)) encodedFields(l,url,require);
  else if (l.family === 'sjs') {
    require(keys(url,['pagetype','bbs_idx','pageno','pagekind','bbsid','cafeid','ref_code','keyword','keyfield','category','qstr','gopage']) &&
      numeric(url,'bbs_idx') && keyIs(url,'bbsid',l.board) && keyIs(url,'pagekind','c') &&
      (!url.searchParams.has('gopage') || url.searchParams.get('gopage') === list.pathname + '?') &&
      ['pagetype','cafeid','ref_code','keyword','keyfield','category','qstr'].every(k => !url.searchParams.get(k)), 'bad_detail_url');
  } else if (l.family === 'grad') {
    require(keys(url,['bo_table','wr_id','sca','page','sfl','stx','sop','spt','sst','sod']) &&
      keyIs(url,'bo_table','04_community01') && numeric(url,'wr_id') && keyIs(url,'sca',l.filter), 'bad_detail_url');
  } else if (l.family === 'kw') {
    require(keys(url,['BoardMode','DUID','tpage','searchKey','searchVal','srCategoryId','MaxRows']) &&
      keyIs(url,'BoardMode','view') && numeric(url,'DUID') && keyIs(url,'srCategoryId',l.filter ?? ''), 'bad_detail_url');
  }
  return url;
}

export function normalizeRound4RescueIdentity(source, url, require = requireValue) {
  const l = layoutFor(source, require);
  if (!l) return;
  // The production identity function also normalizes the list URL; leave it alone.
  if (url.href === source.url) return;
  if (encodedFamilies.includes(l.family) && url.searchParams.get('mode') === 'view') {
    const f = encodedFields(l,url,require);
    const stable = new URLSearchParams(['idx','table',...(l.nav ? ['nav_code'] : []),'code'].map(k => [k,f.get(k)]));
    url.searchParams.set('mv_data',Buffer.from(stable.toString()).toString('base64')+'||');
  } else if (l.family === 'sjs' && numeric(url,'bbs_idx')) {
    for (const k of [...url.searchParams.keys()]) if (!['bbs_idx','bbsid'].includes(k)) url.searchParams.delete(k);
  } else if (l.family === 'grad' && numeric(url,'wr_id')) {
    for (const k of [...url.searchParams.keys()]) if (!['bo_table','wr_id'].includes(k)) url.searchParams.delete(k);
  } else if (l.family === 'kw' && numeric(url,'DUID')) {
    for (const k of [...url.searchParams.keys()]) if (!['BoardMode','DUID'].includes(k)) url.searchParams.delete(k);
  }
}
function cleanTitle(node, require) {
  const copy = require(node,'missing_title').cloneNode(true);
  copy.querySelectorAll('img,svg,script,style,.ico-new,.ico-file,.category,.new,.blind,.sound_only,[aria-hidden="true"]').forEach(n => n.remove());
  return require(text(copy),'missing_title');
}
// DHU can put unescaped single quotes inside a single-quoted title attribute.
// Accept the visible title only if every remaining token is accounted for.
function splitDhuTitle(anchor, title, attr) {
  const [href, name, ...tail] = anchor.getAttributeNames();
  return href === 'href' && name === 'title' && tail.length > 0 &&
    tail.every(key => anchor.getAttribute(key) === '') &&
    title.startsWith(attr + " '") && title.split("'").length === 3 &&
    title.slice(attr.length + 2).toLowerCase() + "'" === tail.join(' ');
}
// Only a visibly truncated title may be compared by a meaningful exact prefix.
// No substring/fuzzy comparison, arbitrary suffix removal or date inference.
export function titleMatchKind(listTitle, originalTitle) {
  const a = norm(listTitle), b = norm(originalTitle);
  if (a && a === b) return 'exact_normalized';
  if (!/(?:\.{2,}|…+)$/u.test(a)) return null;
  const prefix = a.replace(/\s*(?:\.{2,}|…+)$/u,'').trim();
  return prefix.length >= 12 && b.length >= prefix.length && b.startsWith(prefix) ? 'explicit_ellipsis_prefix' : null;
}
function fullDate(value, require) {
  const m = require(/^(\d{4})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})\.?$/.exec(norm(value)), 'bad_date');
  const date = publicationDate(m.slice(1).join('-'));
  return require(date, 'bad_date');
}
function kwDate(node, require) {
  const m = require(/(?:^|\|)\s*작성일\s*:?\s*(\d{4}[./-]\s*\d{1,2}[./-]\s*\d{1,2})(?:\s*\||$)/.exec(text(node)), 'missing_date');
  return fullDate(m[1],require);
}
function gradCategory(row, anchor, source, require) {
  // The template comments out the public category link but still supplies it
  // for every row, including global pins. Treat only that exact inert link as
  // category metadata; never evaluate script or infer category from its title.
  const matches = [...anchor.parentElement.childNodes].filter(n => n.nodeType === 8)
    .flatMap(n => [...parseHTML(n.data).document.querySelectorAll('a.bo_cate_link[href]')]);
  const a = require(matches.length === 1 && matches[0], 'missing_category');
  const url = schoolURL(source,a.getAttribute('href'));
  const label = text(a);
  require(url.pathname === '/bbs/board.php' && keys(url,['bo_table','sca']) && keyIs(url,'bo_table','04_community01') &&
    ['학사일정','공지내용'].includes(label) && keyIs(url,'sca',label), 'bad_category');
  return label;
}
function tableRows(document, selector, require, header) {
  const tables = [...document.querySelectorAll(selector)].filter(t => !header ||
    [...t.querySelectorAll('thead th')].map(text).join('|') === header);
  const t = require(tables.length === 1 && tables[0], 'missing_table');
  const rows = [...t.querySelectorAll('tr')].filter(r => r.closest('table') === t && r.querySelector('td'));
  return require(rows.length && rows.length <= 200 && rows, 'unexpected_count');
}
export function parseRound4RescueHtml(source, document, { notice, schoolURL, requireValue: require }) {
  const l = layoutFor(source, require);
  if (!l) return null;
  const family = l.family;
  let rows;
  if (family === 'dhu') rows = tableRows(document,'.board-list > table.table',require,'번호|제목|첨부|작성자|작성일|조회');
  else if (family === 'exchange') rows = tableRows(document,'table',require,'번호|제목|첨부|작성자|작성일|조회');
  else if (family === 'kbsu') rows = tableRows(document,'.board_list > table',require,'번호|제목|첨부|작성자|등록일|조회');
  else if (family === 'sjs') rows = tableRows(document,'table.board_table',require,'번호|제목|작성일|조회');
  else if (family === 'grad') rows = tableRows(document,'.tbl_wrap.list_table01 > table',require,'번호|제목|날짜|조회');
  else {
    const box = only(document,'.board-list-box',require,'missing_table');
    rows = [...box.querySelectorAll('ul > li')].filter(r => r.querySelector('.board-text'));
    require(rows.length && rows.length <= 200,'unexpected_count');
  }
  return rows.flatMap(row => {
    let a, title, date;
    if (encodedFamilies.includes(family)) {
      a = only(row,'td.subject > a[href]',require);
      title = cleanTitle(a,require);
      const attr = norm(a.getAttribute('title'));
      if (attr && !(source.id === 'dhu_main' && splitDhuTitle(a, title, attr))) {
        require(titleMatchKind(title,attr),'bad_title');
        title = attr;
      }
      if (family === 'dhu') {
        const cells = [...row.children].filter(n => ['td','th'].includes(n.localName));
        require(cells.length === 6,'table_changed');
        date = fullDate(text(cells[4]),require);
      } else date = fullDate(text(only(row,'td.date',require,'missing_date')),require);
    } else if (family === 'sjs') {
      a = only(row,'td.board_tit > a[href]',require);
      title = cleanTitle(a,require);
      date = fullDate(text(only(row,'td.date',require,'missing_date')),require);
    } else if (family === 'grad') {
      a = only(row,'td > a[href*="wr_id="]',require);
      const cat = gradCategory(row,a,source,require);
      if (cat !== l.filter) {
        require(row.querySelector('.notiIcon'),'bad_category');
        return [];
      }
      title = cleanTitle(a,require);
      const cells = [...row.children].filter(n => n.localName === 'td');
      require(cells.length === 4,'table_changed');
      date = fullDate(text(cells[2]),require);
    } else {
      a = only(row,'.board-text > a[href]',require);
      if (l.marker) require(text(only(a,'strong.category',require,'missing_category')) === '[' + l.marker + ']','bad_category');
      title = cleanTitle(a,require);
      date = kwDate(only(row,'.board-text > p.info',require,'missing_date'),require);
    }
    const detail = checkedDetail(l,source,a.getAttribute('href'),schoolURL,require);
    return [notice(source,[source.channels[0].id],title,detail.href,date)];
  });
}

// Verify the exact original metadata elements used in the observed CMS. The
// two-digit GnuBoard detail date is checked against the full authoritative list
// date, including both year suffix digits (no guessing a century from today).
export function verifyRound4RescueOriginal(source, item, body) {
  const l = requireValue(layoutFor(source,requireValue),'unverified_list_route');
  const d = checkedDocument(body);
  let titleSelector, dateSelector, rawDate, date;
  if (l.family === 'dhu') { titleSelector='.board-view-title .subject'; dateSelector='.board-view-title .date'; }
  else if (l.family === 'exchange') { titleSelector='.board_view > .title'; dateSelector='.board_view > .desc dd'; }
  else if (l.family === 'kbsu') { titleSelector='.board_view > h2'; dateSelector='.board_info dd.date'; }
  else if (l.family === 'sjs') { titleSelector='tr.view_title > td'; dateSelector='tr.view_info dd'; }
  else if (l.family === 'grad') { titleSelector='header.boardTop #board_tlt'; dateSelector='header.boardTop #board_info'; }
  else { titleSelector='.board-view-box li.title > p.title'; dateSelector='.board-view-box li.title > p.info'; }
  const titleNode = only(d,titleSelector,requireValue,'missing_original_title');
  if (l.family === 'kw' && l.marker) requireValue(text(only(titleNode,'strong.category',requireValue,'missing_category')) === '[' + l.marker + ']','bad_category');
  const title = cleanTitle(titleNode,requireValue);
  const dateNodes = [...d.querySelectorAll(dateSelector)];
  if (l.family === 'kw') date = kwDate(only(d,dateSelector,requireValue,'missing_original_date'),requireValue);
  else if (l.family === 'grad') {
    rawDate = text(only(d,dateSelector,requireValue,'missing_original_date'));
    const m = requireValue(/^작성일\s+(\d{2})-(\d{2})-(\d{2})\s+\d{2}:\d{2}\s*\/\s*조회/.exec(rawDate),'missing_original_date');
    const year = item.published_at.slice(0,4);
    requireValue(year.slice(2) === m[1], 'original_date_mismatch');
    date = fullDate([year,m[2],m[3]].join('-'),requireValue);
  } else {
    // SJS and exchange place the date in a dl with other metadata. Match the
    // explicit date label, never an arbitrary date from the article body.
    const selected = dateNodes.filter(n => /^(?:\d{4}[./-]\s*\d{1,2}[./-]\s*\d{1,2})\.?$/.test(text(n)) &&
      (!['sjs','exchange'].includes(l.family) || /^(?:작성일|등록일|게시일|날짜|일자)$/.test(text(n.previousElementSibling))));
    date = fullDate(text(requireValue(selected.length === 1 && selected[0],'missing_original_date')),requireValue);
  }
  const kind = titleMatchKind(item.title,title);
  return { title_matches: Boolean(kind), title_match_kind: kind, date_matches: date === item.published_at,
    original_date_present: true, list_date_authoritative: true, title_selectors: [titleSelector], date_selectors: [dateSelector] };
}
function checkedDocument(body) {
  requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)),'blocked');
  const d = parseHTML(body).document;
  requireValue(![...d.querySelectorAll('meta[name]')].some(n => /^univnoti$/i.test(n.getAttribute('name')) &&
    /\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content') ?? '')),'blocked');
  return d;
}
function standaloneNotice(source, channel_ids, title, href, date) {
  const url = schoolURL(source,href,{stripSession:true});
  const original_url = url.href;
  normalizeRound4RescueIdentity(source,url);
  for (const k of [...url.searchParams.keys()]) if (paginationKey.test(k) || /^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k)) url.searchParams.delete(k);
  url.searchParams.sort();
  requireValue(url.href !== source.url && original_url.length <= 2048 && title.length <= 1000,'bad_detail_url');
  return { canonical_key:createHash('sha256').update(url.href).digest('hex'), title, original_url,
    published_at:publicationDate(date), channel_ids };
}
export function parseBatchPage(source, body, pageUrl=source.url) {
  if (!layouts.has(source.id)) return parsePage(source,body,pageUrl);
  requireValue(pageUrl === source.url,'unverified_list_route');
  const items = parseRound4RescueHtml(source,checkedDocument(body),{notice:standaloneNotice,schoolURL,text,requireValue});
  requireValue(items.length > 0 && items.length <= 200,'unexpected_count');
  const unique = new Map(); mergeNotices(unique,items);
  return { items:[...unique.values()], nextUrl:null };
}
