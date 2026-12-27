// Round 4 robots/graduate public board layouts. Only exact observed routes are
// accepted. No page JavaScript is evaluated and no authenticated link is read.
import { parseHTML } from 'linkedom';
import { mergeNotices, parsePage, schoolURL, SourceError } from './parser.js';

const layouts = new Map();
const channel = (id, label, category) => ({ id, label, category, campus: null });
function add(id, university_id, label, url, category, layout, options = {}) {
  const source = { id, university_id, label, url: new URL(url).href,
    allowed_hosts: [new URL(url).hostname], adapter: 'html',
    channels: [channel(id, label, category)], ...options };
  layouts.set(id, { source, ...layout });
}
function grouped(id, entries) {
  return { group: 'category', channels: [
    ...entries.map(([suffix, label, category]) => channel(id + '_' + suffix, label, category)),
    channel(id + '_other', '기타', '기타'),
  ] };
}
const cms = (id, school, label, host, path, mCode, mgr, category, options) =>
  add(id, school, label, 'https://' + host + path + '?mCode=' + mCode, category,
    { kind: 'cms', mCode, mgr, table: host === 'www.dnue.ac.kr' ? 'table.board-list-table' : 'table.bdListTbl' }, options);
cms('dnue_main', '대구교육대학교', '공지사항', 'www.dnue.ac.kr', '/kor/CMS/Board/Board.do', 'MN168', '1', '일반');
cms('dnue_academic', '대구교육대학교', '학사공지', 'www.dnue.ac.kr', '/kor/CMS/Board/Board.do', 'MN226', '30', '학사');
cms('dnue_scholarship', '대구교육대학교', '장학공지', 'www.dnue.ac.kr', '/kor/CMS/Board/Board.do', 'MN169', '31', '장학');
cms('daedong_main', '대동대학교', '공지사항', 'www.daedong.ac.kr', '/www/CMS/Board/Board.do', 'MN082', '48', '일반', grouped('daedong_main', [
  ['general','공지','일반'], ['promotion','홍보','기타'], ['scholarship','장학','장학'],
  ['volunteer','봉사','비교과/행사'], ['hire','채용','취업/인턴'],
]));

function k2(id, school, label, host, site, menu, board, category, external) {
  add(id, school, label, 'https://' + host + '/' + site + '/' + menu + '/subview.do', category,
    { kind: 'k2', site, board, external, legacy: site === 'web' });
}
const bu = (id, label, menu, board, category, external) =>
  k2('bu_' + id, '백석대학교', label, 'www.bu.ac.kr', 'web', menu, board, category, external);
bu('main', '대학공지', 3484, 836, '일반');
bu('academic', '학사공지', 6556, 788, '학사');
bu('scholarship', '장학공지', 6559, 818, '장학', 'bu_scholarship');
bu('registration', '등록 공지사항', 3469, 821, '학사');
bu('military', '병무 및 예비군 공지사항', 3470, 822, '학생생활');
bu('career', '취업진로지원처 공지사항', 3381, 825, '취업/인턴', 'bu_career');
bu('scampus', 'S-Campus 공지사항', 3495, 838, '기타');

const bscu = (id, label, menu, board, category, external) =>
  k2('bscu_' + id, '백석문화대학교', label, 'www.bscu.ac.kr', 'web', menu, board, category, external);
bscu('academic', '학사공지', 2438, 514, '학사');
bscu('scholarship', '장학안내 공지사항', 2449, 520, '장학', 'bscu_scholarship');
bscu('registration', '등록 공지사항', 2455, 521, '학사');
bscu('military', '병무 및 예비군 공지사항', 2456, 522, '학생생활');
bscu('teaching', '교수학습개발원 공지사항', 6033, 1486, '비교과/행사');
bscu('main', '백석커뮤니티 공지사항', 2478, 526, '일반');

for (const [id, label, menu, master, category] of [
  ['songho_main','교내공지사항','73','1','일반'],
  ['songho_academic','학사공지','74','6','학사'],
]) add(id, '송호대학교', label, 'https://www.songho.ac.kr/songho/bbs/index.do?menu_idx=' + menu + '&master_idx=' + master,
  category, { kind: 'songho', menu, master });

add('shinsung_main', '신성대학교', '공지사항', 'https://www.shinsung.ac.kr/board/list.aspx?board_code=3002',
  '일반', { kind: 'shinsung' }, grouped('shinsung_main', [
    ['general','일반','일반'], ['academic','학사','학사'], ['scholarship','장학','장학'],
    ['hire','취업','취업/인턴'], ['bid','입찰','기타'],
  ]));
add('hansei_main', '한세대학교', '공지사항', 'https://hansei.ac.kr/view.do?no=11698', '일반', { kind: 'hansei' });

const hknu = (id, label, menu, board, category) =>
  k2('hknu_' + id, '한경국립대학교', label, 'www.hknu.ac.kr', 'kor', menu, board, category);
hknu('main', '한경공지', 561, 69, '일반');
hknu('academic', '학사공지', 562, 70, '학사');
hknu('scholarship', '장학공지', 563, 71, '장학');
hknu('archive_main', '(구)한국복지대학교 공지사항', 5934, 593, '일반');
hknu('archive_scholarship', '(구)한국복지대학교 장학공지', 5935, 594, '장학');
hknu('archive_academic', '(구)한국복지대학교 학사공지', 5936, 595, '학사');
add('hknu_hire', '한경국립대학교', '채용정보', 'https://www.hknu.ac.kr/kor/567/subview.do',
  '취업/인턴', { kind: 'hknuHire' });
add('hknu_admission', '한경국립대학교', '입학공지', 'https://ipsi.hknu.ac.kr/help/notice_list.php',
  '기타', { kind: 'hknuAdmission' });

k2('sungkyul_main', '성결대학교', '일반공지', 'www.sungkyul.ac.kr', 'skukr', 349, 87, '일반');
add('sungkyul_notice', '성결대학교', '공지사항', 'https://www.sungkyul.ac.kr/bbs/skukr/97/rssList.do?row=50',
  '일반', { kind: 'rss' }, { adapter: 'rss', board_url: 'https://www.sungkyul.ac.kr/skukr/342/subview.do' });
k2('sungkyul_cei', '성결대학교', '교육혁신지원센터 공지', 'www.sungkyul.ac.kr', 'cei', 3640, 1264, '비교과/행사');

for (const [id, label, path, category] of [
  ['jeju_main','공지사항','/square/notice.htm','일반'],
  ['jeju_academic','학사공지','/square/bachelor.htm','학사'],
  ['jeju_scholarship','장학공지','/square/scholarship.htm','장학'],
  ['jeju_hire','채용정보','/job/employ/advertise.htm','취업/인턴'],
  ['jeju_job_notice','취업지원 공지사항','/job/tell/notice.htm','취업/인턴'],
]) add(id, '제주국제대학교', label, 'https://www.jeju.ac.kr' + path, category, { kind: 'jeju' });

for (const [id, label, path, category] of [
  ['grad_gufot_main','대학생활 공지사항','/대학생활/공지사항/','일반'],
  ['grad_gufot_lifelong','평생교육원 공지사항','/부속기관/평생교육원/공지사항/','비교과/행사'],
]) add(id, '구세군사관대학원대학교', label, 'https://gufot.ac.kr' + path, category, { kind: 'kboard' });

add('grad_assist_main', '서울과학종합대학원대학교', '공지사항',
  'https://intro.assist.ac.kr/news/articleList.html?sc_sub_section_code=S2N14', '일반', { kind: 'assist' });
add('grad_assist_admission', '서울과학종합대학원대학교', '입학안내',
  'https://intro.assist.ac.kr/news/articleList.html?sc_sub_section_code=S2N13&view_type=sm', '기타', { kind: 'assist' });

for (const [id,label,board,category] of [
  ['grad_sgcp_admission_info','입학안내','sub2_1_a','기타'],
  ['grad_sgcp_main','일반공지','sub5_1_a','일반'],
  ['grad_sgcp_admission','입시공지','sub5_1_b','기타'],
  ['grad_sgcp_scholarship','장학공지','sub5_1_c','장학'],
  ['grad_sgcp_event','행사공지','sub5_1_d','비교과/행사'],
]) add(id, '서울상담심리대학원대학교', label, 'https://sgcp.ac.kr:54532/bbs/board.php?bo_table=' + board,
  category, { kind: 'gnuboard', board }, { identity: 'gnuboard' });

export const round4RobotsSources = [...layouts.values()].map(({ source }) => source);

const number = /^[1-9]\d{0,19}$/;
const full = /^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/;
const own = (url, list) => url.origin === list.origin;
const oneParam = (url, name, check) => url.searchParams.getAll(name).length === 1 && check(url.searchParams.get(name));
const allowedParams = (url, names) => [...url.searchParams.keys()].every(key => names.includes(key) && url.searchParams.getAll(key).length === 1);
const equal = expected => actual => actual === expected;
function one(node, selector, requireValue) {
  const found = node.querySelectorAll(selector);
  requireValue(found.length === 1, 'layout_changed');
  return found[0];
}
function tableRows(document, selector, requireValue) {
  const table = one(document, selector, requireValue);
  const rows = [...table.querySelectorAll('tbody > tr')];
  requireValue(rows.length > 0 && rows.length <= 200, 'unexpected_count');
  return rows;
}
function titleOf(node, text, extra = '') {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('img,script,style,.new,.ico-new,.blind,.sr-only,.sound_only,.kboard-comments-count,.b-notice,.file' + (extra ? ',' + extra : '')).forEach(n => n.remove());
  return text(copy);
}
function channelsFor(source, label, requireValue) {
  if (!source.group) return [source.channels[0].id];
  requireValue(label, 'missing_category');
  const channel = source.channels.find(c => c.label === label) ?? source.channels.find(c => c.label === '기타');
  return [requireValue(channel, 'unknown_category').id];
}
// The observed, explicit external-link rows do not have a school-hosted
// article. Do not follow them or silently accept unknown off-site link forms.
function externalRow(kind, anchor) {
  const href = anchor.getAttribute('href');
  if (anchor.getAttribute('onclick')) return false;
  if (kind === 'bscu_scholarship') return href === 'http://www.kosaf.go.kr';
  if (kind === 'bu_scholarship') return href === 'https://www.rhof.or.kr/' ||
    /^https:\/\/ecfcsf\.or\.kr\/bbs\/board\.php\?bo_table=notice&wr_id=[1-9]\d*$/.test(href);
  if (kind === 'bu_career') return /^http:\/\/best\.bu\.ac\.kr\?[a-zA-Z0-9]+$/.test(href);
  return false;
}
export function parseRound4RobotsHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = layouts.get(source.id);
  if (!layout || layout.kind === 'rss') return null;
  const list = new URL(source.url), expected = layout.source;
  requireValue(source.university_id === expected.university_id && list.href === expected.url &&
    source.adapter === 'html' && source.allowed_hosts.length === 1 &&
    source.allowed_hosts[0] === list.hostname && source.group === expected.group &&
    source.identity === expected.identity &&
    JSON.stringify(source.channels) === JSON.stringify(expected.channels), 'unverified_list_route');
  const checkedURL = (href) => {
    const url = schoolURL(source, href, { stripSession: true });
    requireValue(own(url, list) && !url.hash, 'bad_detail_url');
    return url;
  };
  function item(title, url, date, label) {
    requireValue(full.test(date), 'bad_date');
    return notice(source, channelsFor(source, label, requireValue), title, url.href, date);
  }
  function simple(row, anchorSelector, dateSelector, detail, categorySelector, extractTitle = a => titleOf(a, text)) {
    const a = one(row, anchorSelector, requireValue);
    const date = text(one(row, dateSelector, requireValue));
    const href = detail(a, row);
    if (!href) return [];
    return [item(extractTitle(a), href, date, categorySelector ? text(one(row, categorySelector, requireValue)) : undefined)];
  }
  if (layout.kind === 'cms') {
    return tableRows(document, layout.table, requireValue).flatMap(row => {
      // DNUE also displays a plain span for entries without a public article.
      // The display number is not a board_seq and cannot be used to build a URL.
      if (source.id === 'dnue_main' && !row.querySelector('a, [href], [onclick]') &&
          !row.matches('[href], [onclick]') && row.children.length === 5 &&
          ['num', 'subject', 'writer', 'date', 'cnt'].every((name, i) => row.children[i].matches('td.' + name)) &&
          number.test(text(row.querySelector('td.num'))) &&
          text(row.querySelector('td.subject > p.stitle:only-child > span:only-child')) &&
          /^\d{4}\.\d{2}\.\d{2}$/.test(text(row.querySelector('td.date')))) return [];
      return simple(row, 'td.subject a', 'td.date', a => {
        const u = checkedURL(a.getAttribute('href'));
        requireValue(u.pathname === list.pathname && allowedParams(u, ['mCode','mode','mgr_seq','board_seq']) &&
          oneParam(u,'mCode',equal(layout.mCode)) && oneParam(u,'mode',equal('view')) &&
          oneParam(u,'mgr_seq',equal(layout.mgr)) && oneParam(u,'board_seq',v => number.test(v)), 'bad_detail_url');
        return u;
      }, source.group ? 'td.cate' : undefined);
    });
  }
  if (layout.kind === 'k2') {
    const table = layout.legacy ? 'table.artclTable.artclHorNum1' : 'table.board-table.horizon1';
    const title = layout.legacy ? 'td._artclTdTitle a' : 'td.td-subject a';
    const date = layout.legacy ? 'td._artclTdRdate' : 'td.td-date';
    return tableRows(document, table, requireValue).flatMap(row => simple(row, title, date, a => {
      if (externalRow(layout.external, a)) return null;
      const u = checkedURL(a.getAttribute('href'));
      requireValue(new RegExp('^/bbs/' + layout.site + '/' + layout.board + '/[1-9]\\d{0,19}/artclView\\.do$').test(u.pathname) &&
        !u.search, 'bad_detail_url');
      return u;
    }, undefined, a => titleOf(a, text).replace(/^\[\s*일\s*반\s*공\s*지\s*\]\s*/, '')));
  }
  if (layout.kind === 'songho') {
    const form = one(document, 'form#bbs', requireValue);
    requireValue(form.getAttribute('action') === 'index.do' &&
      one(form,'input[name=menu_idx]',requireValue).getAttribute('value') === layout.menu &&
      one(form,'input[name=master_idx]',requireValue).getAttribute('value') === layout.master, 'unverified_detail_route');
    // The list form's viewBbs() GET targets this fixed sibling route.
    return tableRows(form, 'table', requireValue).flatMap(row => simple(row, 'td.subject a','td.date', a => {
      const match = requireValue(/^viewBbs\(([1-9]\d{0,19})\);$/.exec(a.getAttribute('onclick')), 'missing_link');
      requireValue(a.getAttribute('href') === 'javascript:void(0);', 'bad_detail_url');
      return checkedURL('/songho/bbs/view.do?menu_idx=' + layout.menu + '&master_idx=' + layout.master + '&bbs_idx=' + match[1]);
    }));
  }
  if (layout.kind === 'shinsung') {
    return tableRows(document, 'table.table', requireValue).flatMap(row => simple(row, 'td.subject a', 'td:nth-child(5)', a => {
      const u = checkedURL(a.getAttribute('href'));
      requireValue(u.pathname === '/board/read.aspx' && allowedParams(u,['board_idx','board_code','g1']) &&
        oneParam(u,'board_code',equal('3002')) && oneParam(u,'board_idx',v=>number.test(v)) &&
        oneParam(u,'g1',equal('')), 'bad_detail_url');
      return u;
    }, 'td:nth-child(2)'));
  }
  if (layout.kind === 'hansei') {
    const form = one(document, 'form[name=pst_form]', requireValue);
    for (const [key,value] of [['no','11698'],['siteId','SITE003'],['bbsId','BRD0616']])
      requireValue(one(form,'input[name=' + key + ']',requireValue).getAttribute('value') === value, 'unverified_detail_route');
    return tableRows(document, 'table.tbl01.board_type01.allCheck', requireValue).flatMap(row => simple(row, 'td.title a', 'td.date', a => {
      const match = requireValue(/^javascript:show\(([1-9]\d{0,19})\);$/.exec(a.getAttribute('onclick')), 'missing_link');
      requireValue(a.getAttribute('href') === '#none', 'bad_detail_url');
      return checkedURL('/view.do?no=11698&pgMode=show&pstSn=' + match[1] + '&siteId=SITE003&bbsId=BRD0616');
    }));
  }
  if (layout.kind === 'hknuHire') {
    const form = one(document,'form[name=viewForm]',requireValue);
    requireValue(one(form,'input[name=layout]',requireValue).getAttribute('value') === '6b6f7240403536374040666e637431','unverified_detail_route');
    return tableRows(document, 'table.board-table.horizon1', requireValue).flatMap(row => simple(row, 'td.td-subject a.artclLinkView', 'td.td-date', a => {
      const match = requireValue(/^javascript:jf_viewArtcl\('kor', '([1-9]\d{0,19})'\);$/.exec(a.getAttribute('href')), 'missing_link');
      // The official public detail handler redirects to this encoded GET
      // route. Only its fixed observed route and the numeric ID are encoded.
      const enc = Buffer.from('fnct1|@@|' + encodeURIComponent('/ggilRecruit/kor/' + match[1] + '/view.do?')).toString('base64');
      return checkedURL(list.pathname + '?enc=' + encodeURIComponent(enc));
    }));
  }
  if (layout.kind === 'hknuAdmission') {
    const rows = [...document.querySelectorAll('.board > .board__item')];
    requireValue(rows.length > 0 && rows.length <= 200, 'unexpected_count');
    return rows.flatMap(row => simple(row,'a.item__title','.item__date', a => {
      const u = checkedURL(a.getAttribute('href'));
      requireValue(u.pathname === '/help/notice_view.php' &&
        allowedParams(u,['bn','m_type','nPage','f','s']) && oneParam(u,'bn',v=>number.test(v)), 'bad_detail_url');
      for (const key of ['m_type','nPage','f','s']) u.searchParams.delete(key);
      return u;
    }, undefined, a => titleOf(a, text, '.item__cate')));
  }
  if (layout.kind === 'jeju') {
    const table = one(document, 'table.table.list', requireValue);
    const headers = [...table.querySelectorAll('thead th')].map(text);
    requireValue(headers.length === 5 && headers[1] === '제목' && headers[3] === '작성일', 'layout_changed');
    return [...table.querySelectorAll('tbody > tr')].flatMap(row => {
      requireValue(row.querySelectorAll('td').length === headers.length,'layout_changed');
      return simple(row,'td:nth-child(2) a','td:nth-child(4)', a => {
        const u = checkedURL(a.getAttribute('href'));
        requireValue(u.pathname === list.pathname && allowedParams(u,['act','seq']) &&
          oneParam(u,'act',equal('view')) && oneParam(u,'seq',v=>number.test(v)), 'bad_detail_url');
        return u;
      });
    });
  }
  if (layout.kind === 'kboard') {
    const rows = [...document.querySelectorAll('tbody > tr')].filter(r=>r.querySelector('td.kboard-list-title'));
    requireValue(rows.length > 0 && rows.length <= 200, 'unexpected_count');
    return rows.map(row => {
      const a = one(row,'td.kboard-list-title a',requireValue);
      const title = titleOf(one(a,'.kboard-default-cut-strings',requireValue),text);
      const date = text(one(row,'.contents-item.kboard-date',requireValue));
      const u = checkedURL(a.getAttribute('href'));
      requireValue(decodeURIComponent(u.pathname) === decodeURIComponent(list.pathname) &&
        allowedParams(u,['uid','mod','pageid']) && oneParam(u,'mod',equal('document')) &&
        oneParam(u,'uid',v=>number.test(v)), 'bad_detail_url');
      u.pathname = list.pathname;
      u.searchParams.delete('pageid');
      return item(title,u,date);
    });
  }
  if (layout.kind === 'assist') {
    const rows = [...document.querySelectorAll('section#section-list ul.type2 > li')];
    requireValue(rows.length > 0 && rows.length <= 200, 'unexpected_count');
    return rows.flatMap(row => simple(row,'h4.titles a','span.byline em',a=>{
      const u=checkedURL(a.getAttribute('href'));
      requireValue(u.pathname === '/news/articleView.html' && allowedParams(u,['idxno']) &&
        oneParam(u,'idxno',v=>number.test(v)), 'bad_detail_url');
      return u;
    }));
  }
  if (layout.kind === 'gnuboard') {
    const form = one(document,'form#fboardlist',requireValue);
    requireValue(one(form,'input[name=bo_table]',requireValue).getAttribute('value') === layout.board, 'unverified_detail_route');
    return tableRows(form,'table',requireValue).map(row => {
      const anchors = [...row.querySelectorAll('td.td_subject a[href]')].filter(a => !a.classList.contains('bo_cate_link'));
      requireValue(anchors.length === 1,'missing_article_link');
      const a = anchors[0], u = checkedURL(a.getAttribute('href'));
      requireValue(u.pathname === list.pathname && allowedParams(u,['bo_table','wr_id','sca','page','sfl','stx','sop','sst','sod','spt','page_rows','device']) &&
        oneParam(u,'bo_table',equal(layout.board)) && oneParam(u,'wr_id',v=>number.test(v)), 'bad_detail_url');
      for (const key of [...u.searchParams.keys()]) if (!['bo_table','wr_id'].includes(key)) u.searchParams.delete(key);
      return item(titleOf(a,text),u,text(one(row,'td.td_datetime',requireValue)));
    });
  }
  throw new SourceError('invalid_list');
}

const requireValue = (value, code) => {
  if (!value) throw new SourceError(code);
  return value;
};
const text = node => node?.textContent.replace(/\s+/g,' ').trim() ?? '';
const escape = value => value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// Before integration, feed only normalized rows into the same production
// notice validation, date conversion and identity implementation. The synthetic
// source ID avoids redispatch to this adapter after integration as well.
export function parseBatchPage(source, body, pageUrl = source.url) {
  const layout = layouts.get(source.id);
  if (!layout || layout.kind === 'rss') return parsePage(source, body, pageUrl);
  requireValue(pageUrl === source.url, 'unverified_list_route');
  try {
    requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)), 'blocked');
    const document = parseHTML(body).document;
    requireValue(![...document.querySelectorAll('meta[name]')].some(t=>/^univnoti$/i.test(t.getAttribute('name')) &&
      /\b(noindex|nofollow|none)\b/i.test(t.getAttribute('content') ?? '')), 'blocked');
    const notice = (s, ids, title, href, date) => {
      const normalized = { ...s, id: 'round4_robots_normalized', group: undefined,
        channels: [s.channels.find(c=>c.id === ids[0])] };
      // The normalized GnuBoard row has an article URL, so production's
      // tableArticleAnchor and identity rules remain active.
      const result = parsePage(normalized, '<table><thead><tr><th>제목</th><th>작성일</th></tr></thead><tbody><tr><td><a href="' +
        escape(href) + '">' + escape(title) + '</a></td><td>' + escape(date) + '</td></tr></tbody></table>').items[0];
      return { ...result, channel_ids: ids };
    };
    const items = parseRound4RobotsHtml(source, document, { notice, schoolURL, text, requireValue });
    requireValue(items.length > 0 && items.length <= 200, 'unexpected_count');
    const unique = new Map();
    mergeNotices(unique,items);
    return { items: [...unique.values()], nextUrl: null };
  } catch (error) {
    if (error instanceof SourceError) throw error;
    throw new SourceError('invalid_list');
  }
}
