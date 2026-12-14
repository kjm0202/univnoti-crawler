import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { publicationDate, schoolURL, SourceError, mergeNotices } from './parser.js';

const routes = new Map();
function add(id, school, label, category, url, family, board) {
  routes.set(id, Object.freeze({school, label, category, url, family, board}));
}
add('kku_admission','건국대학교(글로컬)','입학공지','기타','https://enter.kku.ac.kr/notice/','kku','');
for (const [id,label,category,board] of [
  ['main','일반공지','일반','292'],
  ['academic','학사공지','학사','293'],
  ['scholarship','장학공지','장학','294'],
  ['events','행사모집','비교과/행사','295'],
]) add('cup_'+id,'부산가톨릭대학교',label,category,'https://www.cup.ac.kr/entrance/home/front/board/List'+board+'.do','cup',board);
add('cup_admission','부산가톨릭대학교','입학공지','기타','https://ipsi.cup.ac.kr/cup/ipsi/front/board/List329.do','cup','329');
add('ltu_portal','루터대학교','교육포털 공지사항','일반','https://luniverse.ltu.ac.kr/cc/lms/front/boardItem/doListView.dunet?board_no=14&mnid=20120658883','ltu','14');
for (const [id,label,category,board] of [
  ['academic','학사공지','학사','bWFpbl9oYWtzYQ=='],
  ['main','행정공지','일반','bWFpbl9hZG0='],
  ['admission','입학공지','기타','bWFpbl9pcHNp'],
]) add('chu_'+id,'제주한라대학교',label,category,'https://chu.ac.kr/m/waybbs/waybbs.php?board_id='+encodeURIComponent(board),'chu',board);

export function round6B1Candidates() {
  return [...routes].map(([id,r])=>({id, university_id:r.school, label:r.label,
    url:r.url, allowed_hosts:[new URL(r.url).hostname], adapter:'html',
    channels:[{id,label:r.label,category:r.category,campus:null}]}));
}
function need(value, code) { if (!value) throw new SourceError(code); return value; }
const text = n => n?.textContent.replace(/\s+/g,' ').trim() ?? '';
const digits = /^\d+$/;
function route(source) {
  const r=routes.get(source.id);
  if (!r) return null;
  need(source.university_id===r.school && source.url===r.url && source.adapter==='html' &&
    source.allowed_hosts.length===1 && source.allowed_hosts[0]===new URL(r.url).hostname &&
    source.channels.length===1 && source.channels[0].id===source.id &&
    source.channels[0].category===r.category, 'unverified_list_route');
  return r;
}
function singleton(root,selector) {
  const nodes=[...root.querySelectorAll(selector)];
  need(nodes.length===1,'table_changed');
  return nodes[0];
}
function safeDate(raw, family) {
  if (family==='chu') {
    const ds=raw.match(/\b20\d\d[.\-/]\d{1,2}[.\-/]\d{1,2}\b/g)??[];
    need(ds.length===1,'bad_date');
    return ds[0];
  }
  need(/^20\d\d[.\-/]\d{1,2}[.\-/]\d{1,2}\.?$/.test(raw),'bad_date');
  return raw;
}
function getId(u,k) {
  const values=u.searchParams.getAll(k);
  need(values.length===1 && digits.test(values[0]),'bad_detail_url');
  return values[0];
}
export function normalizeRound6B1Identity(source,url) {
  const r=route(source); if(!r || url.href===source.url)return;
  const list=new URL(r.url);
  // Identity is the school-owned board and article ID, independent of UI search fields.
  need(url.origin===list.origin && !url.hash && !url.pathname.includes(';'),'bad_detail_url');
  let params;
  if(r.family==='kku') {
    need(url.pathname==='/notice/view.php','bad_detail_url');
    params={bn:getId(url,'bn')};
    need([...url.searchParams.keys()].every(k=>['bn','m_type','nPage','f','s'].includes(k)),'bad_detail_url');
  } else if(r.family==='cup') {
    need(url.pathname===list.pathname.replace('List','View') && getId(url,'boardMngNo')===r.board,'bad_detail_url');
    params={boardMngNo:r.board,boardNo:getId(url,'boardNo')};
    need([...url.searchParams.keys()].every(k=>Object.hasOwn(params,k)),'bad_detail_url');
  } else if(r.family==='ltu') {
    need(url.pathname===list.pathname.replace('doListView','doViewBoardItem') && getId(url,'board_no')===r.board &&
      getId(url,'mnid')===list.searchParams.get('mnid'),'bad_detail_url');
    params={board_no:r.board,boarditem_no:getId(url,'boarditem_no'),mnid:list.searchParams.get('mnid')};
    need([...url.searchParams.keys()].every(k=>Object.hasOwn(params,k)),'bad_detail_url');
  } else {
    need(url.pathname==='/m/waybbs/view.php' && url.searchParams.getAll('board_id').length===1 &&
      url.searchParams.get('board_id')===r.board,'bad_detail_url');
    params={board_id:r.board,no:getId(url,'no')};
    need([...url.searchParams.keys()].every(k=>['cms','board_id','sel_type','s_t','s_w','s_c','key','keyword','p','category','no'].includes(k)),'bad_detail_url');
  }
  url.search=new URLSearchParams(params).toString();
  url.searchParams.sort();
}
export function assertRound6B1PublicPage(doc,body) {
  const prefix=text(doc.querySelector('title'))+' '+text(doc.body).slice(0,4000);
  need(!/contrary to the Web firewall|웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*-?\s*forbidden|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|captcha\s*(?:verification|required)|verify\s+(?:that )?you are human/i.test(prefix),'blocked');
  need(![...doc.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(!doc.querySelector('meta[http-equiv="refresh" i]'),'unexpected_redirect');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(text(doc.querySelector('title'))),'login_wall');
  need(!doc.querySelector('#cf-challenge-running,form[action*="challenge"]'),'blocked');
  // Passive password fields in admissions navigation and portal menu are not walls.
  const hasRows=!!doc.querySelector('.board__item,table tbody tr,.board_list li,.board_view_tit,.board_view_title,#td_boarditem_title,.head__title');
  need(hasRows || !doc.querySelector('input[type=password],iframe[src*="captcha"],.g-recaptcha'),'login_wall');
  need(hasRows || !/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body),'netfunnel_gate');
}
export function parseRound6B1Html(source,doc,{notice}) {
  const r=route(source); if(!r)return null;
  assertRound6B1PublicPage(doc,doc.toString());
  const items=[];
  function emit(a,href,rawDate) {
    const title=r.family==='chu' ? text(a).replace(/^\[일반\]\[공지\]\s+/, '') : text(a);
    const url=schoolURL(source,href);
    need(title && title.length<=1000,'bad_title');
    normalizeRound6B1Identity(source,new URL(url.href));
    const date=safeDate(rawDate,r.family);
    need(publicationDate(date),'bad_date');
    items.push(notice(source,[source.id],title,url.href,date));
  }
  if(r.family==='kku') {
    const board=singleton(doc,'.board');
    for(const row of board.querySelectorAll('.board__item')) {
      const a=singleton(row,'a.item__title[href]');
      emit(a,a.getAttribute('href'),text(singleton(row,'.item__date')));
    }
  } else if(r.family==='cup') {
    const tables=[...doc.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('th')].map(text).join(',')==='번호,제목,작성일,조회수');
    need(tables.length===1,'table_changed');
    for(const row of tables[0].querySelectorAll('tbody tr')) {
      const cells=[...row.children];
      need(cells.length===4&&cells.every(n=>n.localName==='td'),'table_changed');
      const a=singleton(cells[1],'a[href]');
      const href=a.getAttribute('href');
      // Official board contains an explicit external video; it has no school original.
      if(r.board==='295' && /^https:\/\/youtu\.be\/[A-Za-z0-9_-]+(?:\?si=[A-Za-z0-9_-]+)?$/.test(href) && !a.hasAttribute('onclick') && a.getAttribute('target')==='_blank')continue;
      need(href==='javascript:void(0);','bad_detail_url');
      const onclick=a.getAttribute('onclick')??'';
      const m=r.board==='329'
        ? /^javascript:fn_Detail\('(\d+)','(\d+)'\);$/.exec(onclick)
        : /^javascript:fn_View\('(\d+)','(\d+)','065000000000000','([NY]?)'\);$/.exec(onclick);
      need(m&&m[1]===r.board,'bad_detail_url');
      if(m[3]==='Y')continue; // password-required posts are never requested.
      const u=new URL(r.url.replace('List','View'));
      u.search=new URLSearchParams({boardMngNo:m[1],boardNo:m[2]}).toString();
      emit(a,u.href,text(cells[2]));
    }
  } else if(r.family==='ltu') {
    const t=singleton(doc,'table.table_list_basic');
    for(const row of t.querySelectorAll('tbody tr')) {
      const a=singleton(row,'td.list_title a[name="btn_board_view"]');
      need(a.getAttribute('href')==='#'&&digits.test(a.id),'bad_detail_url');
      const u=new URL(r.url.replace('doListView','doViewBoardItem'));
      u.searchParams.set('boarditem_no',a.id);
      emit(a,u.href,text(singleton(row,'td.list_date')));
    }
  } else {
    const t=singleton(doc,'ul.board_list');
    for(const row of t.querySelectorAll(':scope > li')) {
      const a=singleton(row,'a[href]');
      emit(singleton(a,'.name'),a.getAttribute('href'),text(singleton(a,'.sub_info')));
    }
  }
  need(items.length>0&&items.length<=200,'unexpected_count');
  return items;
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  need(route(source)&&pageUrl===source.url,'unverified_list_route');
  const doc=parseHTML(body).document;
  const items=parseRound6B1Html(source,doc,{notice:(s,channel_ids,title,href,date)=>{
    const url=schoolURL(s,href),original_url=url.href;
    normalizeRound6B1Identity(s,url);
    return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,
      original_url,published_at:publicationDate(date),channel_ids};
  }});
  const merged=new Map();mergeNotices(merged,items);
  return {items:[...merged.values()],nextUrl:null};
}
