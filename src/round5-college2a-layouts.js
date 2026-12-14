import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { decode } from 'html-entities';
import { parseHTML } from 'linkedom';
import { SourceError, mergeNotices, paginationKey, publicationDate, schoolURL } from './parser.js';

// The exact reviewed route, school and menu must agree with the descriptor.
// JSON endpoints are shared by boards; their POST fields identify the board.
const layouts = new Map();
const add = (family, id, school, label, category, url, extra = {}) => {
  const { board_url, request, campus = null } = extra;
  const source = { id, university_id: school, label, url,
    ...(board_url ? { board_url } : {}),
    allowed_hosts: [new URL(url).hostname], adapter: request ? 'json' : 'html',
    ...(request ? { request } : {}),
    channels: [{ id, label, category, campus }] };
  layouts.set(id, { family, source });
};
for (const [suffix, label, category, board] of [
  ['main','대학공지사항','일반','11'],
  ['career','채용/모집공고','취업/인턴','14'],
  ['student','학생게시판','학생생활','21'],
  ['scholarship','장학안내','장학','13'],
]) add('ansan','ansan_'+suffix,'안산대학교',label,category,'https://www.ansan.ac.kr/www/board/'+board);

for (const [suffix,label,category,host,site,menu] of [
  ['main','공지사항','일반','info','ko','2117'],
  ['scholarship','장학안내','장학','info','ko','2267'],
  ['admission','입학공지','기타','ipsi','ipsi','3192'],
  ['news','입학 대학소식','비교과/행사','ipsi','ipsi','2253'],
]) {
  const origin = 'https://'+host+'.yit.ac.kr';
  add('yit','yit_'+suffix,'여주대학교',label,category,origin+'/ajax/CM_BB01_SVC/CM_BB01_R01.do',{
    board_url:origin+'/'+site+'/cms/CM_BB01_CON/CM_BB01_L01.do?MENU_SN='+menu,
    request:{method:'POST',encoding:'form',fields:{pageNo:'1',recordCountPerPage:'10',LIST_DIV:'1',
      MENU_SN:menu,LIST_GB:'Y',PUBLISH_GB:'Y',FC_SEARCH_GB:'ALL',FC_SEARCH_CONTENTS:'',
      paginationJsFunction:'linkPage'}},
  });
}
for (const [suffix,label,category,host,site,board,menu] of [
  ['main','공지사항','일반','www','kr','17841','kr_040201000000'],
  ['scholarship','장학공지','장학','www','kr','158797','kr_040202000000'],
  ['admission','입학공지','기타','iphak','iphak','169433','iphak_060100000000'],
]) add('yonam','yonam_'+suffix,'연암대학교',label,category,
  'https://'+host+'.yonam.ac.kr/user/boardList.do?handle='+board+'&siteId='+site+'&id='+menu);

for (const [suffix,label,category,site,menu,board,size] of [
  ['main','공지사항','일반','representation','M0006000500000000','BBS00000000000000041','15'],
  ['academic','학사공지','학사','representation','M0004000100000000','BBS00000000000000081','15'],
  ['scholarship','장학 공지사항','장학','representation','M0005000100000000','BBS00000000000000087','15'],
  ['external','교외공지','비교과/행사','representation','M0006001200000000','BBS00000000000000841','20'],
  ['admission','입학공지','기타','ipsi','M0012000000000000','BBS00000000000000164','15'],
  ['dorm','생활관 공지사항','기숙사','dorm','M0115000100000000','BBS00000000000000553','16'],
]) add('jbsc','jbsc_'+suffix,'전북과학대학교',label,category,'https://www.jbsc.ac.kr/portal/bbs/article_list.ajax',{
  board_url:'https://www.jbsc.ac.kr/portal/'+site+'/bbs/list.do?menuId='+menu,
  request:{method:'POST',encoding:'form',fields:{pageIndex:'1',pageSize:size,searchCondition:'1',
    searchKeyword:'',boardId:board,menuId:menu,date:'',category:''}},
});

for (const [prefix,region,campus,path,entries] of [
  ['kopo1','I','서울정수','jungsu',[['main','공지사항','일반','254'],['career','취업게시판','취업/인턴','12455']]],
  ['kopo2','II','인천','incheon',[['main','공지사항','일반','6900'],['admission','입학공지','기타','6848']]],
  ['kopo3','III','춘천','chuncheon',[['main','공지사항','일반','4827']]],
  ['kopo4','IV','대전','daejeon',[['main','공지사항','일반','5427']]],
  ['kopo5','V','광주','gwangju',[['main','공지사항','일반','4649'],['career','취업정보','취업/인턴','11761']]],
  ['kopo6','VI','대구','daegu',[['main','공지사항','일반','4178'],['admission','입학공지','기타','4112']]],
  ['kopo7','VII','창원','changwon',[['main','공지사항','일반','3403'],['admission','입학공지','기타','3351']]],
  ['kopo_spec',null,'반도체융합','semi',[['main','공지사항','일반','3303']]],
]) {
  const school = region ? '한국폴리텍 '+region+' 대학' : '한국폴리텍 특성화대학';
  for (const [suffix,label,category,menu] of entries) add('kopo',prefix+'_'+suffix,school,
    campus+'캠퍼스 '+label,category,'https://www.kopo.ac.kr/'+path+'/board.do?menu='+menu,{campus:campus+'캠퍼스'});
}
export const reviewDescriptors = [...layouts.values()].map(l=>l.source);

const requireValue = (v, code) => { if (!v) throw new SourceError(code); return v; };
const text = n => n?.textContent.replace(/\s+/g,' ').trim() ?? '';
const digit = v => typeof v === 'string' && /^\d{1,20}$/.test(v);
const key = (u,k,v) => u.searchParams.getAll(k).length===1 && u.searchParams.get(k)===v;
const numeric = (u,k) => u.searchParams.getAll(k).length===1 && digit(u.searchParams.get(k));
function layoutFor(source, check) {
  const layout=layouts.get(source.id);
  if(layout) check(isDeepStrictEqual(source, layout.source),'unverified_list_route');
  return layout;
}
function exactKeys(u,keys) {
  return [...u.searchParams.keys()].length===keys.length &&
    keys.every(k=>u.searchParams.getAll(k).length===1);
}
function detailURL(layout, source, href, schoolURL, check) {
  const u=schoolURL(source,href,{stripSession:true}), list=new URL(source.board_url??source.url);
  check(!u.hash && u.origin===list.origin,'bad_detail_url');
  const {family}=layout;
  let ok=false;
  if(family==='ansan') {
    const board=list.pathname.split('/').at(-1);
    ok=new RegExp('^/www/boardview/'+board+'/[0-9]{1,20}$').test(u.pathname)&&!u.search;
  } else if(family==='yonam') {
    ok=u.pathname==='/user/boardList.do' && exactKeys(u,['command','page','boardId','boardSeq','id']) &&
      key(u,'command','view')&&numeric(u,'page')&&key(u,'boardId',list.searchParams.get('handle'))&&
      numeric(u,'boardSeq')&&key(u,'id',list.searchParams.get('id'));
  } else if(family==='kopo') {
    ok=u.pathname===list.pathname && exactKeys(u,['menu','mode','post']) &&
      key(u,'menu',list.searchParams.get('menu'))&&key(u,'mode','view')&&numeric(u,'post');
  } else if(family==='yit') {
    const fields=Object.entries(source.request.fields).filter(([k])=>k!=='paginationJsFunction');
    ok=u.pathname===list.pathname.replace('_L01.do','_V01.do')&&
      exactKeys(u,['BBS_SN','SRT',...fields.map(([k])=>k)])&&
      numeric(u,'BBS_SN')&&numeric(u,'SRT')&&fields.every(([k,v])=>key(u,k,v));
  } else if(family==='jbsc') {
    ok=u.pathname===list.pathname.replace('/list.do','/view.do')&&exactKeys(u,['menuId','boardSeq'])&&
      key(u,'menuId',list.searchParams.get('menuId'))&&numeric(u,'boardSeq');
  }
  return check(ok,'bad_detail_url')&&u;
}
export function normalizeRound5College2aIdentity(source,url,check=requireValue) {
  const layout=layoutFor(source,check);
  if(!layout || url.href===source.url) return;
  detailURL(layout,source,url.href,schoolURL,check);
  // The YIT sort order and list form context can change without changing the article.
  if(layout.family==='yit') for(const k of [...url.searchParams.keys()])
    if(!['BBS_SN','MENU_SN'].includes(k)) url.searchParams.delete(k);
}
function only(parent,selector,check,code='missing_link') {
  const nodes=[...parent.querySelectorAll(selector)];
  return check(nodes.length===1,code)&&nodes[0];
}
function tableRows(document,selector,check) {
  const table=only(document,selector,check,'missing_table');
  const headers=[...table.querySelectorAll('thead th')].map(text);
  const titleIndex=headers.indexOf('제목'),dateIndex=headers.findIndex(h=>['작성일','등록일','게시일'].includes(h));
  check(titleIndex>=0 && dateIndex>=0,'table_changed');
  return [...table.querySelectorAll('tbody tr')].map(row=>{
    const cells=[...row.children];
    check(cells.length===headers.length,'table_changed');
    return {row,cell:cells[titleIndex],date:cells[dateIndex]};
  });
}
export function parseRound5College2aHtml(source,document,helpers) {
  const {notice,schoolURL,text,requireValue:check}=helpers;
  const layout=layoutFor(source,check); if(!layout||source.adapter!=='html')return null;
  const {family}=layout, list=new URL(source.url);
  let selector=family==='ansan'?'table#tablelist':family==='kopo'?'table.tbl_list':null;
  if(family==='yonam') {
    const tables=[...document.querySelectorAll('table')].filter(t=>
      [...t.querySelectorAll('thead th')].some(h=>text(h)==='제목') &&
      [...t.querySelectorAll('thead th')].some(h=>text(h)==='작성일'));
    check(tables.length===1,'missing_table');
    // Reuse the strict header/cell parser on the one observed board table.
    selector='table';
    document={querySelectorAll:()=>tables};
  }
  const rows=tableRows(document,selector,check);
  return rows.map(({row,cell,date})=>{
    let a,href;
    if(family==='kopo') {
      check(cell.classList.contains('b_subject'),'table_changed');
      a=only(cell,'a[onclick]',check);
      const m=check(/^fn_board_detail\('(\d{1,20})'\);?\s*return false;?$/.exec(a.getAttribute('onclick')??''),'missing_link');
      const u=new URL(list);u.searchParams.set('mode','view');u.searchParams.set('post',m[1]);href=u.href;
    } else {
      a=only(cell,'a[href]',check);
      href=a.getAttribute('href');
    }
    const title=text(a),stamp=text(date);
    check(title&&publicationDate(stamp),'missing_date');
    const u=detailURL(layout,source,href,schoolURL,check);
    return notice(source,[source.channels[0].id],title,u.href,stamp);
  });
}
export function parseRound5College2aJson(source,data,helpers) {
  const {notice,schoolURL,requireValue:check}=helpers;
  const layout=layoutFor(source,check);if(!layout||source.adapter!=='json')return null;
  check(data&&Array.isArray(data.list),'invalid_list');
  const {family}=layout, fields=source.request.fields, list=new URL(source.board_url);
  if(family==='jbsc')check(data.isSuccess===true,'invalid_list');
  const result=[];
  for(const row of data.list) {
    check(row&&typeof row==='object'&&!Array.isArray(row),'invalid_list');
    let title,stamp,u;
    if(family==='yit') {
      // Explicit private rows never become notices; unknown access flags fail closed.
      const secret=String(row.SECRET_AT);
      if(/^(?:Y|1|true)$/i.test(secret))continue;
      check(/^(?:N|0|false)$/i.test(secret),'invalid_list');
      check(typeof row.SJ==='string'&&digit(String(row.BBS_SN))&&digit(String(row.SRT))&&typeof row.REG_DT==='string','invalid_list');
      title=decode(row.SJ);stamp=row.REG_DT;
      u=new URL(list);u.pathname=u.pathname.replace('_L01.do','_V01.do');u.search='';
      u.searchParams.set('BBS_SN',String(row.BBS_SN));u.searchParams.set('SRT',String(row.SRT));
      for(const [k,v] of Object.entries(fields))if(k!=='paginationJsFunction')u.searchParams.set(k,v);
    } else {
      if(row.secretYn==='Y'||row.useYn==='N')continue;
      check(row.secretYn==='N'&&row.useYn==='Y'&&row.boardId===fields.boardId&&
        typeof row.title==='string'&&digit(String(row.boardSeq))&&/^\d{8}$/.test(String(row.createDt)),'invalid_list');
      title=decode(row.title);stamp=String(row.createDt).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
      u=new URL(list);u.pathname=u.pathname.replace('/list.do','/view.do');u.searchParams.set('boardSeq',String(row.boardSeq));
    }
    check(title.trim()&&publicationDate(stamp),'missing_date');
    result.push(notice(source,[source.channels[0].id],title,detailURL(layout,source,u.href,schoolURL,check).href,stamp));
  }
  return result;
}
function standaloneNotice(source,channel_ids,rawTitle,href,date) {
  const url=schoolURL(source,href,{stripSession:true}),original_url=url.href;
  normalizeRound5College2aIdentity(source,url,requireValue);
  const title=rawTitle.replace(/\s+/g,' ').trim(),published_at=publicationDate(date);
  requireValue(title&&title.length<=1000&&original_url.length<=2048&&published_at,'invalid_list');
  for(const k of [...url.searchParams.keys()])if(paginationKey.test(k)||/^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k))url.searchParams.delete(k);
  url.searchParams.sort();
  return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,original_url,published_at,channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  try {
    requireValue(layoutFor(source,requireValue)&&pageUrl===source.url,'unverified_list_route');
    requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)),'blocked');
    const helpers={notice:standaloneNotice,schoolURL,text,requireValue};
    let items;
    if(source.adapter==='json')items=parseRound5College2aJson(source,JSON.parse(body),helpers);
    else {
      const doc=parseHTML(body).document;
      requireValue(![...doc.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
      items=parseRound5College2aHtml(source,doc,helpers);
    }
    requireValue(items.length>0&&items.length<=200,'unexpected_count');
    const unique=new Map();mergeNotices(unique,items);
    return {items:[...unique.values()],nextUrl:null};
  } catch(error) {
    if(error instanceof SourceError)throw error;
    throw new SourceError('invalid_list');
  }
}
