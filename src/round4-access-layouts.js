// Round 4 public access layouts. Restrict every adapter to the reviewed school,
// list route and detail identifier. No page JavaScript or session state is used.
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { parsePage, publicationDate, schoolURL, mergeNotices, paginationKey, SourceError } from './parser.js';

const rowsFor = (d, selector, requireValue) =>
  requireValue([...d.querySelectorAll(selector)].length, 'missing_rows') && [...d.querySelectorAll(selector)];
const one = (node, selector, requireValue, code = 'layout_changed') => {
  const matches = node.querySelectorAll(selector);
  requireValue(matches.length === 1, code);
  return matches[0];
};
const cleanTitle = (node, text) => {
  const clone = node.cloneNode(true);
  clone.querySelectorAll('script,style,img,svg,.new,.blind,.sr-only,.sound_only,.mobile-info,.mobile-icon-notice').forEach(n => n.remove());
  return text(clone);
};
const number = (url, key) => url.searchParams.getAll(key).length === 1 && /^[1-9]\d{0,19}$/.test(url.searchParams.get(key));
const exact = (url, key, value) => url.searchParams.getAll(key).length === 1 && url.searchParams.get(key) === value;
const full = (date, requireValue) => requireValue(/^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?$/.test(date), 'missing_full_date') && date.replace(/\s/g, '');
const ordered = url => {const u = new URL(url); u.searchParams.sort(); return u.href;};
const kartsUrl = (cats, board = '000000000007') => 'https://www.karts.ac.kr/cop/bbs/selectBoardList.do?bbsId=BBSMSTR_' + board +
  cats.map(n => '&searchCateList=BBSCTG_000102' + String(n).padStart(2, '0') + '00000').join('');
const kycuUrl = n => 'https://www.kycu.ac.kr/cop/bbs/BBSMSTR_' + String(n).padStart(12,'0') + '/selectBoardList.do';
const kumohUrl = n => 'https://www.kumoh.ac.kr/ko/sub06_' + n + '.do';
const sehanUrl = n => 'https://www.sehan.ac.kr/sehan/' + n + '/subview.do';
const paekcheUrl = b => 'https://www.paekche.ac.kr/ict/pms/board.php?bo_table=' + b;
const pknuUrl = cd => 'https://www.pknu.ac.kr/main/163?pageIndex=1&bbsId=2&searchCondition=title&searchKeyword=&cd=' + cd;

const layouts = new Map([
  ['pknu_main', ['국립부경대학교','https://www.pknu.ac.kr/main/163','pknu']],
  ...[['pknu_general',10001],['pknu_extracurricular',10002],['pknu_academic',10003],['pknu_scholarship',10004],['pknu_jobs',10007]].map(([id,cd])=>[id,['국립부경대학교',pknuUrl(cd),'pknu',String(cd)]]),
  ...[['sehan_general',227,17],['sehan_academic',228,18],['sehan_scholarship',229,19],['sehan_jobs',230,20]].map(([id,n,b])=>[id,['세한대학교',sehanUrl(n),'sehan',b]]),
  ...[['kycu_academic',191],['kycu_all',67],['kycu_scholarship',192],['kycu_parttime',551],['kycu_foundation',562]].map(([id,n])=>[id,['건양사이버대학교',kycuUrl(n),'kycu']]),
  ['kmou_home', ['국립한국해양대학교','https://www.kmou.ac.kr/kmou/main.do?mi=5019','kmou']],
  ['wsu_admission', ['우송대학교','https://ent.wsu.ac.kr/board/index.jsp?code=einfo0101&page=1&s_category_id=29_0208092712','wsu']],
  ['wsu_admission_all', ['우송대학교','https://ent.wsu.ac.kr/board/index.jsp?code=einfo0101','wsu']],
  ['wsu_transfer', ['우송대학교','https://ent.wsu.ac.kr/board/index.jsp?code=etrans0101','wsu']],
  ['wsu_foreign', ['우송대학교','https://ent.wsu.ac.kr/board/index.jsp?code=foreign0101','wsu']],
  ...[['kumoh_news','01_01_03'],['kumoh_general','01_01_01'],['kumoh_president','05_02'],['kumoh_jobs','01_02']].map(([id,n])=>[id,['국립금오공과대학교',kumohUrl(n),'kumoh']]),
  ...[['paekche_main','main_notice'],['paekche_academic','main_hn']].map(([id,b])=>[id,['백제예술대학교',paekcheUrl(b),'paekche']]),
  ['kookje_main',['국제대학교','https://www.kookje.ac.kr/kor/index.php?pCode=knotice','kookje']],
  ['kookje_scholarship',['국제대학교','https://www.kookje.ac.kr/kor/index.php?pCode=kloan','kookje']],
  ...[['karts_youth',[5,6]],['karts_special',[10,7,8,9,1]],['karts_graduate',[3,1]],['karts_undergraduate',[2,1]],['karts_performance',[],'000000000035']].map(([id,c,b])=>[id,['한국예술종합학교',kartsUrl(c,b),'karts']]),
]);
const kmouChannels = new Map([
  ['2032','kmou_general'], ['2033','kmou_academic'], ['2035','kmou_recruitment'],
  ['4933','kmou_jobs'], ['5691','kmou_scholarship'], ['1455','kmou_press'],
]);

// The aggregated KYCU list exposes the same nttId as its original categorized
// board. The original URL is retained; only identity is normalized.
// KARTS admission filters overlap on the common category; category/navigation
// fields do not identify the article itself.
export function normalizeRound4AccessIdentity(source, url, requireValue = (v,c) => { if (!v) throw new SourceError(c); return v; }) {
  const layout = layouts.get(source.id);
  if (!layout || source.university_id !== layout[0] || ordered(source.url) !== ordered(layout[1])) return;
  if (['kycu_all','kycu_academic','kycu_scholarship'].includes(source.id) && /\/selectBoardArticle\.do$/.test(url.pathname)) {
    requireValue(number(url,'nttId'), 'bad_detail_url');
    const id = url.searchParams.get('nttId');
    url.pathname = '/cop/bbs/selectBoardArticle.do';
    url.search = '';
    url.searchParams.set('nttId', id);
  }
  if (layout[2] === 'pknu' && url.pathname === '/main/163' && exact(url,'action','view')) {
    requireValue(number(url,'no'), 'bad_detail_url');
    const id = url.searchParams.get('no');
    url.search = '';
    url.searchParams.set('action','view');
    url.searchParams.set('no',id);
  }
  if (layout[2] === 'karts' && url.pathname === '/cop/bbs/selectBoardArticle.do') {
    requireValue(number(url,'nttNo') && /^BBSMSTR_\d{12}$/.test(url.searchParams.get('bbsId') ?? ''), 'bad_detail_url');
    const id = url.searchParams.get('nttNo'), board = url.searchParams.get('bbsId');
    url.search = '';
    url.searchParams.set('bbsId',board);
    url.searchParams.set('nttNo',id);
  }
}

export function parseRound4AccessHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = layouts.get(source.id);
  if (!layout) return null;
  const [school, listUrl, kind, board] = layout, list = new URL(listUrl);
  requireValue(source.university_id === school && ordered(source.url) === ordered(listUrl) &&
    source.adapter === 'html' && source.allowed_hosts.length === 1 && source.allowed_hosts[0] === list.hostname &&
    !source.pagination && !source.request, 'unverified_list_route');
  const channel = source.channels[0].id;
  const detail = (a, predicate) => {
    const href = requireValue(a.getAttribute('href'), 'missing_link');
    const u = schoolURL(source, href, { stripSession: true });
    requireValue(u.origin === list.origin && !u.hash && predicate(u), 'bad_detail_url');
    return u;
  };
  const item = (title, u, date, ids = [channel]) => notice(source, ids, requireValue(title,'missing_title'), u.href, full(date,requireValue));

  if (kind === 'kmou') {
    const boxes = rowsFor(document, '.notice .notibox', requireValue);
    const seen = new Set();
    const result = [];
    for (const box of boxes) {
      const top = one(box, '.top_list > a[href]', requireValue);
      const anchors = [top, ...box.querySelectorAll('.list_box li > a[href]')];
      requireValue(anchors.length > 1, 'missing_rows');
      const topURL = detail(top, u => u.pathname === '/kmou/na/ntt/selectNttInfo.do' && number(u,'nttSn') && number(u,'mi'));
      const mi = topURL.searchParams.get('mi'), id = requireValue(kmouChannels.get(mi), 'unknown_channel');
      requireValue(!seen.has(id), 'duplicate_channel'); seen.add(id);
      const configured = source.channels.find(c => c.id === id);
      // Each known box is validated, but only independently verified channels
      // may be subscribed to. Unknown or changed feed routes fail closed.
      for (const a of anchors) {
        const u = detail(a, u => u.pathname === '/kmou/na/ntt/selectNttInfo.do' && number(u,'nttSn') && exact(u,'mi',mi));
        const dateNode = a === top ? one(a, 'dd.date', requireValue) : one(a.parentElement, '.date', requireValue);
        const title = a === top ? cleanTitle(one(a,'dt',requireValue), text) : cleanTitle(a,text);
        const date = full(text(dateNode),requireValue);
        if (configured) result.push(item(title,u,date,[id]));
      }
    }
    requireValue(source.channels.every(c => seen.has(c.id)), 'missing_channel');
    return result;
  }
  if (kind === 'karts') {
    const rows = rowsFor(document,'.notic_table > ul > li',requireValue);
    const bbs = list.searchParams.get('bbsId'), categories = list.searchParams.getAll('searchCateList');
    return rows.map(row => {
      const a = one(row,'a[href]',requireValue,'missing_link');
      const u = detail(a,u => u.pathname === '/cop/bbs/selectBoardArticle.do' && number(u,'nttNo') &&
        exact(u,'bbsId',bbs) && (categories.length ? categories.includes(u.searchParams.get('ctgryId')) &&
          u.searchParams.getAll('ctgryId').length === 1 : !u.searchParams.has('ctgryId')));
      // Public detail URL needs only the article and board identifiers plus its
      // original category. Repeated list filter arguments are navigation state.
      u.searchParams.delete('searchCateList');
      return item(cleanTitle(one(row,'.ntc_txt_in',requireValue),text),u,text(one(row,'.ntc_date .mont',requireValue)));
    });
  }

  const generic = (selector, titleSelector, dateSelector, predicate, specificTitle) => {
    const rows = rowsFor(document, selector, requireValue);
    return rows.map(row => {
      const a = one(row,titleSelector,requireValue,'missing_link');
      const u = detail(a,predicate);
      const titleNode = specificTitle ? one(a,specificTitle,requireValue,'missing_title') : a;
      return item(cleanTitle(titleNode,text),u,text(one(row,dateSelector,requireValue,'missing_date')));
    });
  };
  if (kind === 'kycu') return generic('table.basic_table tbody tr','td.left a[href]','td.date',
    u => u.pathname === list.pathname.replace('selectBoardList.do','selectBoardArticle.do') && number(u,'nttId'));
  if (kind === 'kumoh') return generic('table tbody tr','td.title a[href]','td.date',
    u => u.pathname === list.pathname && exact(u,'mode','view') && number(u,'articleNo'), '.title-wrapper');
  if (kind === 'sehan') return generic('table.board-table tbody tr','td.td-title a[href]','td.td-date',
    u => new RegExp('^/bbs/sehan/' + board + '/[1-9]\\d{0,19}/artclView\\.do$').test(u.pathname) && !u.search, 'strong');
  if (kind === 'pknu') {
    if (board) {
      const select = one(document,'form#frmSearch select#cd',requireValue);
      requireValue(select.getAttribute('name') === 'cd' && select.querySelector('option[selected]')?.getAttribute('value') === board, 'unverified_category');
    }
    return generic('table.brdList tbody tr:has(td.bdlTitle)','td.bdlTitle a[href]','td.bdlDate',
      u => u.pathname === list.pathname && exact(u,'action','view') && number(u,'no'));
  }
  if (kind === 'wsu') return generic('table.table-hover.hidden-sm.hidden-xs tbody tr',list.searchParams.get('code') === 'einfo0101'?'td:nth-child(3) a[href]':'td:nth-child(2) a[href]','td.date',
    u => u.pathname === '/board/read.jsp' && exact(u,'code',list.searchParams.get('code')) && number(u,'id'));
  if (kind === 'paekche') return generic('table#stop tbody tr','td.td_subject a[href]','td.td_datetime_',
    u => u.pathname === list.pathname && exact(u,'bo_table',list.searchParams.get('bo_table')) && number(u,'wr_id') &&
    !['mode','act','action','w'].some(k => u.searchParams.has(k)));
  if (kind === 'kookje') return generic('table.isDataList tbody tr:has(td.subject)','td.subject a[href]','td.date',
    u => u.pathname === list.pathname && exact(u,'pCode',list.searchParams.get('pCode')) && exact(u,'mode','view') && number(u,'idx'));
  return null;
}

// Standalone worker verifier: mirror the production helper contract without
// editing parser.js. Once integrated, the same adapter runs via parsePage.
export function parseBatchPage(source, body, pageUrl = source.url) {
  if (!layouts.has(source.id)) return parsePage(source,body,pageUrl);
  const requireValue = (v, code) => { if (!v) throw new SourceError(code); return v; };
  const text = n => n?.textContent.replace(/\s+/g,' ').trim() ?? '';
  requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)), 'blocked');
  const document = parseHTML(body).document;
  requireValue(![...document.querySelectorAll('meta[name]')].some(n =>
    /^univnoti$/i.test(n.getAttribute('name')) && /\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content') ?? '')), 'blocked');
  const notice = (src, ids, title, href, date) => {
    const u = schoolURL(src,href,{stripSession:true});
    requireValue(u.href.length <= 2048 && title.length <= 1000, 'bad_item');
    const original_url = u.href;
    const params = new Map();
    for (const [k,v] of u.searchParams) {
      const key = k.toLowerCase();
      requireValue(!params.has(key) || params.get(key) === v, 'bad_detail_url');
      params.set(key,v);
      requireValue(!(/^(act|mode|action)$/i.test(k) && /^(fdn|download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout)$/i.test(v)), 'not_a_notice');
    }
    normalizeRound4AccessIdentity(src,u,requireValue);
    if (src.identity === 'gnuboard') for (const k of ['sca','sfl','stx','sop','spt','sst','sod','page_rows','device']) u.searchParams.delete(k);
    for (const k of [...u.searchParams.keys()]) if (paginationKey.test(k) || /^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    const published_at = requireValue(publicationDate(date), 'bad_date');
    return { canonical_key:createHash('sha256').update(u.href).digest('hex'), title, original_url, published_at, channel_ids:ids };
  };
  const items = parseRound4AccessHtml(source,document,{notice,schoolURL,text,requireValue});
  requireValue(items.length > 0 && items.length <= 200, 'unexpected_count');
  const unique = new Map(); mergeNotices(unique,items);
  return { items:[...unique.values()], nextUrl:null };
}
