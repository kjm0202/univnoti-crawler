// Exact reviewed public board routes. List content stays in memory.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseHTML} from 'linkedom';
import {SourceError, schoolURL, publicationDate, mergeNotices, parsePage} from './parser.js';

const definitions = [];
function add(id, university_id, label, category, url, family) {
  definitions.push({family, source: {id, university_id, label, url,
    allowed_hosts: [new URL(url).hostname], adapter: 'html',
    channels: [{id, label, category, campus: null}]}});
}
for (const [id, code, label, category] of [
  ['main','050103','일반공지','일반'], ['academic','050104','학사공지','학사'],
  ['scholarship','050105','장학공지','장학'], ['jobs','050109','취업공지','취업/인턴'],
]) add('gimcheon_'+id,'김천대학교',label,category,
  'https://www.gimcheon.ac.kr/_prog/bbs/?code='+code+'&site_dvs_cd=gimcheon&menu_dvs_cd='+code,'gimcheon');
for (const [id, mId, label, category] of [
  ['main','156','일반공지','일반'], ['academic','157','학부공지','학사'],
  ['graduate','158','대학원공지','학사'], ['doctoral','159','박사과정공지','학사'],
  ['scholarship','160','장학/학자금','장학'], ['jobs','162','취업게시판','취업/인턴'],
]) add('mtu_'+id,'감리교신학대학교',label,category,'https://www.mtu.ac.kr/mtu/board/list.do?mId='+mId,'mtu');
for (const [id, path, label, category] of [
  ['academic','life/notice','학사/수업 공지사항','학사'],
  ['main','life/notice2','일반/취창업 공지사항','일반'],
  ['scholarship','life/tuition_notice','장학/등록금 공지사항','장학'],
  ['recruit','campus/recruit','채용/입찰','취업/인턴'],
  ['innovation','campus/inno_notice','혁신사업단 공지사항','비교과/행사'],
]) add('bible_'+id,'한국성서대학교',label,category,'https://www.bible.ac.kr/ko/'+path,'bible');
add('stu_lms','서울신학대학교','e-Campus 공지사항','학사','https://ecampus.stu.ac.kr/mod/ubboard/view.php?id=1','lms');
add('gimcheon_lms','김천대학교','LMS 공지사항','학사','https://cyber.gimcheon.ac.kr/mod/ubboard/view.php?id=1&page=1','lms');
for (const [id,bbs,key,label,category] of [
  ['main','1','384','대학소식','일반'], ['academic','3','309','학사공지','학사'],
  ['jobs','76','354','취업정보','취업/인턴'], ['foundation','211','1180','학교법인 공지사항','기타'],
]) add('gyu_'+id,'강릉영동대학교',label,category,'https://www.gyu.ac.kr/gyu/selectBbsNttList.do?bbsNo='+bbs+'&key='+key,'gyu');
add('hywoman_anchor','한양여자대학교','앵커사업단 공지사항','비교과/행사','https://anchor.hywoman.ac.kr/notice/','anchor');

// Filled only after the isolated live verification has passed.
const approved = new Set(["gimcheon_main","gimcheon_academic","gimcheon_scholarship","gimcheon_jobs","mtu_main","mtu_academic","mtu_graduate","mtu_doctoral","mtu_scholarship","mtu_jobs","bible_academic","bible_main","bible_scholarship","bible_recruit","bible_innovation","stu_lms","gimcheon_lms","hywoman_anchor"]);
const draftMap = new Map(definitions.map(d=>[d.source.id,d]));
export const draftDescriptors = definitions.map(d=>d.source);
export const reviewDescriptors = draftDescriptors.filter(s=>approved.has(s.id));
const check = (v, code) => { if (!v) throw new SourceError(code); return v; };
const txt = n => n?.textContent.replace(/\s+/g,' ').trim() ?? '';
const digits = /^\d{1,20}$/;
function same(source,d,req=check) { req(isDeepStrictEqual(source,d.source),'unverified_list_route'); }
function one(node,selector,req=check) {
  const found=[...node.querySelectorAll(selector)]; req(found.length===1,'structure_changed'); return found[0];
}
function clean(node) {
  const copy=node.cloneNode(true);
  copy.querySelectorAll('.blind,.sr-only,.sound_only,.new,.new_icon,.ico_new,.icon-new,.pcNone,.mobile-info,script,style').forEach(n=>n.remove());
  return txt(copy);
}
function date(node,req=check) {
  const raw=typeof node==='string'?node:txt(node);
  const m=req(/^(?:(?:작성일|등록일|게시일|날짜|일자)\s*[:：]?\s*)?(\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?|\d{4}년\s*\d{1,2}월\s*\d{1,2}일)(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(raw),'bad_date');
  return req(publicationDate(m[1].replace(/(?<=\d[./-])\s+/g,'')),'bad_date');
}
const wall = /contrary to the Web firewall|보안\s*정책에 의해.{0,40}(?:거부|차단)|접근이?\s*차단되었습니다|접속이?\s*차단되었습니다|웹\s*방화벽|access denied|403\s*[-–:]?\s*forbidden|request blocked|the requested url was rejected|접근 권한이 없습니다|비정상적인 접근|사이트 접근이 제한|verify you are human|just a moment|로그인이 필요합니다|login required/i;
export function blockedDocument(body,doc=parseHTML(body).document) {
  const heading=txt(doc.querySelector('title'))+' '+txt(doc.querySelector('h1'));
  return wall.test(body.slice(0,4096)) || wall.test(heading) ||
    !!doc.querySelector('meta[http-equiv="refresh" i]') ||
    [...doc.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')) ||
    (!!doc.querySelector('input[type=password]')&&/^(?:로그인|login|인증)(?:\s|$)/i.test(heading.trim()));
}
function eq(u,k,v){return u.searchParams.getAll(k).length===1&&u.searchParams.get(k)===v;}
function num(u,k){return u.searchParams.getAll(k).length===1&&digits.test(u.searchParams.get(k));}
function detail(d,source,value,toURL=schoolURL,req=check) {
  const u=toURL(source,value,{stripSession:true}), l=new URL(source.url);
  req(u.origin===l.origin&&!u.hash,'bad_detail_url');
  const keys=[...u.searchParams.keys()]; req(new Set(keys.map(k=>k.toLowerCase())).size===keys.length,'bad_detail_url');
  let valid=false, keep=[];
  switch(d.family) {
  case 'gimcheon':
    keep=['mode','site_dvs_cd','menu_dvs_cd','code','no'];
    valid=u.pathname===l.pathname&&eq(u,'mode','V')&&eq(u,'site_dvs_cd','gimcheon')&&eq(u,'menu_dvs_cd',l.searchParams.get('code'))&&eq(u,'code',l.searchParams.get('code'))&&num(u,'no');break;
  case 'mtu':
    keep=['mId','brdIdx']; valid=u.pathname==='/mtu/board/view.do'&&eq(u,'mId',l.searchParams.get('mId'))&&num(u,'brdIdx');break;
  case 'bible':
    valid=u.pathname.startsWith(l.pathname+'/view/')&&digits.test(u.pathname.slice((l.pathname+'/view/').length));break;
  case 'lms':
    keep=['id','bwid']; valid=u.pathname==='/mod/ubboard/article.php'&&eq(u,'id','1')&&num(u,'bwid');break;
  case 'gyu':
    keep=['key','bbsNo','nttNo']; valid=u.pathname==='/gyu/selectBbsNttView.do'&&eq(u,'key',l.searchParams.get('key'))&&eq(u,'bbsNo',l.searchParams.get('bbsNo'))&&num(u,'nttNo');break;
  case 'anchor':
    keep=['bd'];valid=/^\/notice\/view\/\d{1,20}$/.test(u.pathname)&&eq(u,'bd','notice');break;
  }
  req(valid,'bad_detail_url');
  // Only the known identity and public pagination/search parameters may occur.
  req(keys.every(k=>keep.includes(k)||['page','p','pageIndex','searchCtgry','searchCnd','searchKrwd','integrDeptCode','searchOption','searchItem','ts_category'].includes(k)),'bad_detail_url');
  return {u,keep};
}
function normalize(d,source,url,req=check) {
  same(source,d,req); if(url.href===source.url)return;
  const {keep}=detail(d,source,url.href,schoolURL,req);
  for(const k of [...url.searchParams.keys()])if(!keep.includes(k))url.searchParams.delete(k);
}
export function normalizeRound6B4Identity(source,url,req=check) {
  const d=draftMap.get(source.id); if(d&&approved.has(source.id))normalize(d,source,url,req);
}
function parseDraftHtml(d,source,document,{notice,schoolURL:toURL,requireValue:req}) {
  same(source,d,req);
  let rows, make;
  switch(d.family) {
  case 'gimcheon':
    rows=[...document.querySelectorAll('tbody tr')].filter(r=>r.querySelector('td.title a'));
    make=r=>[clean(one(r,'td.title a',req)),one(r,'td.title a',req).getAttribute('href'),date(one(r,'td.reg_date',req),req)];break;
  case 'mtu':
    rows=[...document.querySelectorAll('tbody tr')].filter(r=>r.querySelector('td.tltle a.fn_btn_view'));
    make=r=>[clean(one(r,'td.tltle a.fn_btn_view',req)),one(r,'td.tltle a.fn_btn_view',req).getAttribute('href'),date(one(r,'td.date',req),req)];break;
  case 'bible':
    rows=[...document.querySelectorAll('li.tbody')].filter(r=>r.querySelector('span.title a'));
    make=r=>[clean(one(r,'span.title a',req)),one(r,'span.title a',req).getAttribute('href'),date(one(r,'span.reg_date time',req),req)];break;
  case 'lms':
    rows=[...document.querySelectorAll('tbody tr')].filter(r=>[...r.querySelectorAll('a[href]')].some(a=>/\/mod\/ubboard\/article\.php\?/.test(a.getAttribute('href')??'')));
    make=r=>{const t=[...r.querySelectorAll('td')];req(t.length===5,'structure_changed');const a=one(t[1],'a[href]',req);return [clean(a),a.getAttribute('href'),date(t[3],req)];};break;
  case 'gyu':
    rows=[...document.querySelectorAll('tbody tr')].filter(r=>r.querySelector('td.p-subject a'));
    make=r=>{const a=one(r,'td.p-subject a',req);const cells=[...r.querySelectorAll('td')];return [clean(a),a.getAttribute('href'),date(cells.at(-1),req)];};break;
  case 'anchor':
    rows=[...document.querySelectorAll('tbody tr')].filter(r=>r.querySelector('td.alignLeft a'));
    make=r=>{const cells=[...r.querySelectorAll('td')];req(cells.length===4,'structure_changed');const a=one(r,'td.alignLeft a',req);const m=req(/^javascript:movePageView\((\d{1,20})\);?$/.exec(a.getAttribute('href')??''),'bad_detail_url');return [clean(a),'/notice/view/'+m[1]+'?bd=notice&page=1&searchOption=&searchItem=',date(cells[2],req)];};break;
  }
  req(rows?.length>0&&rows.length<=200,'unexpected_count');
  return rows.map(r=>{const [title,url,day]=make(r);req(title&&title.length<=1000,'bad_title');
    const {u}=detail(d,source,url,toURL,req);return notice(source,[source.channels[0].id],title,u.href,day);
  });
}
export function parseRound6B4Html(source,document,helpers) {
  const d=draftMap.get(source.id);
  return d&&approved.has(source.id)?parseDraftHtml(d,source,document,helpers):null;
}
export function parseDraftPage(source,body,pageUrl=source.url) {
  const d=check(draftMap.get(source.id),'unverified_list_route');
  same(source,d);check(pageUrl===source.url,'unverified_list_route');
  const doc=parseHTML(body).document;check(!blockedDocument(body,doc),'blocked');
  const items=parseDraftHtml(d,source,doc,{schoolURL,text:txt,requireValue:check,
    notice:(s,channel_ids,title,value,day)=>{
      const {u}=detail(d,s,value);const original_url=u.href;normalize(d,s,u);u.searchParams.sort();
      return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:day,channel_ids};
    }});
  const unique=new Map();mergeNotices(unique,items);return {items:[...unique.values()],nextUrl:null};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  if(!approved.has(source.id))return parsePage(source,body,pageUrl);
  return parseDraftPage(source,body,pageUrl);
}
export function matchOriginal(source,body,item) {
  const d=check(draftMap.get(source.id),'unverified_list_route');same(source,d);
  const doc=parseHTML(body).document;
  if(blockedDocument(body,doc))return {title_matches:false,date_matches:false,blocked:true};
  const selectors={
    gimcheon:['.bd_detail_tit h2','.bd_detail_tit li.date'],
    mtu:['.board-view .title-area h4','.board-view .board-view-date dd'],
    bible:['.header h5','.header li.date time'],
    lms:['.ubboard_view .subject h3','.ubboard_view .info .date'],
    gyu:['table.p-table .p-table__subject_text','table.p-table .p-author__info .p-date,table.p-table .p-author__info .date'],
    anchor:['.viewContainer > h3','.viewContainer-info li'],
  }[d.family];
  const titles=[...doc.querySelectorAll(selectors[0])].map(n=>clean(n).replace(/^\[공지\]\s*/,''));
  const days=[...doc.querySelectorAll(selectors[1])].map(n=>{
    try{return date(n);}catch{return null;}
  });
  return {title_matches:titles.includes(item.title.replace(/^\[공지\]\s*/,'')),date_matches:days.includes(item.published_at),title_nodes:titles.length,date_nodes:days.length};
}

