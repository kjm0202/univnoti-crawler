// Round 6 b3: reviewed public notice routes. No page JavaScript is executed.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseHTML} from 'linkedom';
import {SourceError, publicationDate, mergeNotices, parsePage} from './parser.js';

const make=(id,university_id,label,category,url,extra={})=>({id,university_id,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',channels:[{id,label,category,campus:null}],...extra});
const ggu=(id,label,category,path)=>({family:'ggu',source:make('ggu_'+id,'금강대학교',label,category,'https://www.ggu.ac.kr/'+path)});
const ccn=(id,label,category,path,sID,bcode)=>({family:'ccn',bcode,source:make('ccn_'+id,'기독간호대학교',label,category,'https://www.ccn.ac.kr'+path+'?sID='+sID)});
const cmu=(id,label,category,menu,conf)=>({family:'cmu',source:make('cmu_'+id,'창원문성대학교',label,category,'https://cmu.ac.kr/jsp/module/board/list01.do?conf_no='+conf+'&board_no=&category_cd=&menu_no='+menu,{board_url:'https://cmu.ac.kr/homepage/default/page/subLocation.do?menu_no='+menu})});
const duksung=(id,label,category,bsIdx,menuId)=>({family:'duksung',source:make('duksung_'+id,'덕성여자대학교',label,category,'https://www.duksung.ac.kr/bbs/ajax/boardList.do',{adapter:'json',board_url:'https://www.duksung.ac.kr/bbs/board.do?bsIdx='+bsIdx+'&menuId='+menuId,request:{method:'POST',encoding:'form',fields:{menuId,bsIdx,page:'1',bcIdx:'',searchCondition:'',searchKeyword:'',categoryAllYn:'Y'}}})});
export const draftDefinitions=[
 ggu('academic','학사공지','학사','sub01080101'),ggu('main','일반공지','일반','sub01080105'),ggu('events','비교과프로그램 운영공지','비교과/행사','sub01080107'),ggu('scholarship','장학공지','장학','sub01080108'),ggu('administration','행정공지','기타','sub01080102'),ggu('employment','취업공지','취업/인턴','sub01080103'),
 ccn('admission','입학공지','기타','/Admission/board.jsp','02','Ipsi_Notice'),ccn('main','공지사항','일반','/board.jsp','0501','Notice'),ccn('scholarship','장학안내','장학','/board.jsp','0515','janghak'),ccn('bid','입찰공고','기타','/board.jsp','0502','bid'),
 cmu('main','공지사항','일반','1001060101','5'),cmu('events','행사및모집','비교과/행사','1001060103','7'),cmu('employment','채용공고','취업/인턴','1001060107','10'),cmu('bid','입찰공고','기타','1001060108','11'),
 {family:'imweb',source:make('calvin_international','칼빈대학교','국제교육원 공지사항','국제교류','https://international.calvin.ac.kr/Notice')},
 {family:'masan',source:make('masan_lifelong','마산대학교','평생교육원 공지사항','기타','https://lifelong.masan.ac.kr/board/000001')},
 {family:'uos_oia',source:make('uos_international','서울시립대학교','국제교육원 공지사항','국제교류','https://oia.uos.ac.kr/koia/web/bbs/koia_not01/list')},
 {family:'duksung_admit',source:make('duksung_admission','덕성여자대학교','입학 공지사항','기타','https://enter.duksung.ac.kr/notice/')},
 {family:'duksung_sanhak',source:make('duksung_sanhak','덕성여자대학교','산학협력단 공지사항','기타','https://sanhak.duksung.ac.kr/board/notice')},
 duksung('academic','학사공지','학사','35','1058'),duksung('scholarship','장학공지','장학','36','1059'),duksung('employment','취업·창업','취업/인턴','37','1061'),duksung('events','행사·특강','비교과/행사','40','1062'),
];
// Populated only from successful live list + original verification.
const verifiedIds = ["ccn_admission","ggu_academic","masan_lifelong","ggu_main","ggu_events","ccn_main","ggu_scholarship","ccn_scholarship","ggu_administration","ccn_bid","ggu_employment","cmu_main","calvin_international","cmu_events","duksung_admission","duksung_sanhak","uos_international"];
const layouts=new Map(draftDefinitions.filter(d=>verifiedIds.includes(d.source.id)).map(d=>[d.source.id,d]));
export const reviewDescriptors=[...layouts.values()].map(d=>d.source);
const check=(v,code)=>{if(!v)throw new SourceError(code);return v;};
const txt=n=>(typeof n==='string'?n:n?.textContent??'').replace(/\s+/g,' ').trim();
const one=(node,selector,req=check)=>{const a=[...node.querySelectorAll(selector)];req(a.length===1,'structure_changed');return a[0];};
const digits=/^[1-9]\d{0,19}$/;
const route=(base,path,params={})=>{const u=new URL(path,base);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);return u.href;};
const date=(v)=>{let s=txt(v);if(/^\d\d\/\d\d\/\d\d$/.test(s))s='20'+s;return check(publicationDate(s),'bad_date');};
const wall=/access denied|request blocked|web application firewall|접근이? 차단되었습니다|서비스 이용을 제한|captcha challenge|로그인이 필요한 서비스|로그인 후 이용/i;
export function blockedRound6B3Document(body,doc=parseHTML(body).document){const heading=txt(doc.querySelector('title'))+' '+txt(doc.querySelector('h1'));return /\bNetFunnel_Action\s*\(/i.test(body)||wall.test(heading)||wall.test(txt(doc.body).slice(0,500))||!!doc.querySelector('meta[http-equiv="refresh" i]')||!!(doc.querySelector('input[type=password]')&&/로그인|login|인증/i.test(heading));}
function same(d,s,req=check){req(isDeepStrictEqual(s,d.source),'bad_source');}
function detail(d,s,value,req=check){
 const l=new URL(s.url);let u;try{u=new URL(value,l);}catch{throw new SourceError('bad_detail_url');}
 req(u.origin===l.origin&&!u.username&&!u.password&&!u.hash&&!u.port&&!/;jsessionid=/i.test(u.pathname),'bad_detail_url');
 const p=u.searchParams, exact=keys=>[...p.keys()].length===keys.length&&keys.every(k=>p.getAll(k).length===1), id=k=>digits.test(p.get(k)??'');
 let valid=false;
 switch(d.family){
 case 'ggu':valid=u.pathname.startsWith(l.pathname+'/view/id/')&&digits.test(u.pathname.slice(l.pathname.length+9))&&!u.search;break;
 case 'ccn':valid=u.pathname===l.pathname&&exact(['sID','btype','bcode','sctype','no'])&&p.get('sID')===l.searchParams.get('sID')&&p.get('btype')==='view'&&p.get('bcode')===d.bcode&&p.get('sctype')==='calendar'&&id('no');break;
 case 'cmu':valid=u.pathname==='/jsp/module/board/view01.do'&&exact(['conf_no','board_no','menu_no'])&&p.get('conf_no')===l.searchParams.get('conf_no')&&p.get('menu_no')===l.searchParams.get('menu_no')&&id('board_no');break;
 case 'imweb':valid=u.pathname===l.pathname+'/'&&exact(['bmode','idx','t'])&&p.get('bmode')==='view'&&p.get('t')==='board'&&id('idx');break;
 case 'masan':valid=/^\/boardview\/000001\/[1-9]\d{0,19}$/.test(u.pathname)&&!u.search;break;
 case 'uos_oia':valid=/^\/koia\/web\/bbs\/koia_not01\/[1-9]\d{0,19}$/.test(u.pathname)&&!u.search;break;
 case 'duksung_admit':valid=u.pathname==='/notice/view.php'&&exact(['bn','m_type','nPage','f','s'])&&id('bn')&&p.get('m_type')===''&&p.get('nPage')==='1'&&p.get('f')===''&&p.get('s')==='';break;
 case 'duksung_sanhak':valid=/^\/board\/notice\/view\/[1-9]\d{0,19}$/.test(u.pathname)&&exact(['search','page'])&&p.get('search')===''&&p.get('page')==='0';break;
 case 'duksung':valid=u.pathname==='/bbs/boardView.do'&&exact(['bsIdx','bIdx','page','menuId','bcIdx','searchCondition','searchKeyword'])&&p.get('bsIdx')===s.request.fields.bsIdx&&p.get('menuId')===s.request.fields.menuId&&p.get('page')==='1'&&p.get('bcIdx')==='0'&&p.get('searchCondition')==='SUBJECT'&&p.get('searchKeyword')===''&&id('bIdx');break;
 }
 req(valid,'bad_detail_url');return u;
}
function normalize(d,s,url,req=check){same(d,s,req);if(url.href===s.url)return;detail(d,s,url.href,req);if(d.family==='duksung_admit')for(const k of ['m_type','nPage','f','s'])url.searchParams.delete(k);if(d.family==='duksung_sanhak')for(const k of ['search','page'])url.searchParams.delete(k);if(d.family==='duksung')for(const k of ['page','bcIdx','searchCondition','searchKeyword'])url.searchParams.delete(k);}
export function normalizeRound6B3Identity(source,url,requireValue=check){const d=layouts.get(source.id);if(d)normalize(d,source,url,requireValue);}
// This exception is restricted to the exact reviewed board routes/menu code.
export function isRound6B3ReviewedMenuKey(source,url,key){const d=layouts.get(source.id);if(!d||d.family!=='ccn'||!isDeepStrictEqual(source,d.source)||key!=='sID')return false;const l=new URL(source.url);if(url.origin!==l.origin||url.pathname!==l.pathname||url.searchParams.getAll(key).length!==1||url.searchParams.get(key)!==l.searchParams.get(key))return false;if(url.href===l.href)return true;try{detail(d,source,url.href);return true;}catch{return false;}}
function htmlRows(d,s,doc,req=check){
 const l=new URL(s.url);let rows,make;
 switch(d.family){
 case 'ggu':
 rows=[...one(doc,'table.bbs',req).querySelectorAll('tbody tr')];
 make=r=>{req(r.children.length===5,'structure_changed');const a=one(r,'td:nth-child(3) a[href]',req);return [txt(a),a.getAttribute('href'),date(r.children[4])];};break;
 case 'ccn':
 rows=[...one(doc,'table.base',req).querySelectorAll('tbody tr')];
 make=r=>{req(r.children.length===6,'structure_changed');const a=one(r,'td.left a',req);const m=req(/^javascript:toPage\("(\d{1,20})"\);?$/.exec(a.getAttribute('href')??''),'bad_detail_url');return [txt(a),route(s.url,l.pathname,{sID:l.searchParams.get('sID'),btype:'view',bcode:d.bcode,sctype:'calendar',no:m[1]}),date(r.children[4])];};break;
 case 'cmu':
 rows=[...one(doc,'table.board_list',req).querySelectorAll('tbody tr')];
 make=r=>{req(r.children.length===5,'structure_changed');const cell=r.children[1],action=cell.hasAttribute('onclick')?cell:one(cell,'a[onclick]',req),m=req(/^btnView\('(\d{1,20})','([YN])','[^']*','[^']*',\s*'[^']*',\s*'([YN])',\s*'[^']*',\s*'[^']*'\);?$/.exec(action.getAttribute('onclick')??''),'bad_detail_url');if(m[2]!=='N'||m[3]!=='N')return null;const rawDate=txt(r.children[3]);const day=/^([01]\d|2[0-3]):[0-5]\d$/.test(rawDate)?null:date(rawDate);return [txt(one(cell,'.jemok_span',req)),route(s.url,'/jsp/module/board/view01.do',{conf_no:l.searchParams.get('conf_no'),board_no:m[1],menu_no:l.searchParams.get('menu_no')}),day];};break;
 case 'imweb':
 rows=[...one(doc,'.li_board',req).querySelectorAll(':scope > ul.li_body')];
 make=r=>{const lock=r.querySelector('.bt-lock');if(lock&&!/^display:\s*none;?$/.test(lock.getAttribute('style')??''))return null;const a=one(r,'a.list_text_title',req),raw=new URL(a.getAttribute('href'),s.url);req(raw.origin===l.origin&&raw.pathname===l.pathname+'/'&&raw.searchParams.get('bmode')==='view'&&raw.searchParams.get('t')==='board'&&digits.test(raw.searchParams.get('idx')??'')&&[...raw.searchParams.keys()].every(k=>['q','bmode','idx','t'].includes(k)&&raw.searchParams.getAll(k).length===1),'bad_detail_url');return [txt(a.querySelector('span')??a),route(s.url,l.pathname+'/',{bmode:'view',idx:raw.searchParams.get('idx'),t:'board'}),date(one(r,'.time',req))];};break;
 case 'masan':
 rows=[...one(doc,'table.table-board',req).querySelectorAll('tbody tr')];
 make=r=>{req(r.children.length===5,'structure_changed');const a=one(r,'td.text-left a[href]',req);return [txt(a),a.getAttribute('href'),date(r.children[3])];};break;
 case 'uos_oia':
 rows=[...one(doc,'ul.brd-lstp1',req).querySelectorAll(':scope > li')];
 make=r=>{const a=one(r,'a[href*="/koia/web/bbs/koia_not01/"]',req),u=new URL(a.getAttribute('href'),s.url);req(u.origin===l.origin&&/^\/koia\/web\/bbs\/koia_not01\/[1-9]\d{0,19}$/.test(u.pathname)&&[...u.searchParams.keys()].every(k=>['cp','sortOrder','sortDirection','bcId','baNotice','baCommSelec','baOpenDay','baUse'].includes(k)&&u.searchParams.getAll(k).length===1)&&u.searchParams.get('bcId')==='koia_not01','bad_detail_url');const dt=[...r.querySelectorAll('.da p span')].filter(n=>/^20\d\d[-./]\s*\d{1,2}[-./]\s*\d{1,2}$/.test(txt(n)));req(dt.length===1,'bad_date');return [txt(a),route(s.url,u.pathname),date(dt[0])];};break;
 case 'duksung_admit':
 rows=[...one(doc,'ul.posts-list',req).querySelectorAll(':scope > li.posts-item')];
 make=r=>{const a=one(r,'a.posts-name[href]',req),u=new URL(a.getAttribute('href'),s.url);req(u.origin===l.origin&&u.pathname==='/notice/view.php','bad_detail_url');return [txt(a),u.href,date(one(r,'.data-item.date .body',req))];};break;
 case 'duksung_sanhak':
 rows=[...one(doc,'ul.list-row',req).querySelectorAll(':scope > li')];
 make=r=>{const a=one(r,'a[href*="/board/notice/view/"]',req);const dt=[...r.querySelectorAll('ul.list-info li')].filter(n=>/^20\d\d[-./]\s*\d{1,2}[-./]\s*\d{1,2}$/.test(txt(n)));req(dt.length===1,'bad_date');return [txt(one(r,'.list-text .title',req)),a.getAttribute('href'),date(dt[0])];};break;
 default:return null;
 }
 req(rows.length>0&&rows.length<=200,'unexpected_count');return rows.map(make).filter(Boolean);
}
function jsonRows(d,s,j,req=check){
 if(d.family!=='duksung')return null;
 req(j?.resultCode==='0'&&Array.isArray(j.noticeList)&&Array.isArray(j.resultList),'bad_json_item');
 const rows=[...j.noticeList,...j.resultList];req(rows.length>0&&rows.length<=200,'unexpected_count');
 return rows.map(r=>{req(r&&r.BS_IDX===s.request.fields.bsIdx&&digits.test(r.B_IDX??'')&&['N','Y'].includes(r.DEL_YN)&&typeof r.SUBJECT==='string'&&typeof r.WRITE_DATE==='string','bad_json_item');if(r.DEL_YN!=='N')return null;
 const title=txt(parseHTML('<html><body>'+r.SUBJECT+'</body></html>').document.body);return [title,route(s.url,'/bbs/boardView.do',{bsIdx:r.BS_IDX,bIdx:r.B_IDX,page:'1',menuId:s.request.fields.menuId,bcIdx:'0',searchCondition:'SUBJECT',searchKeyword:''}),date(r.WRITE_DATE)];}).filter(Boolean);
}
function parseRows(d,s,rows,helpers){const req=helpers.requireValue??check;same(d,s,req);req(rows?.length>0,'unexpected_count');return rows.map(([title,value,day])=>{const u=detail(d,s,value,req);req(title&&title.length<=1000,'bad_title');return helpers.notice(s,[s.channels[0].id],title,u.href,day);});}
export function parseRound6B3Html(source,doc,helpers){const d=layouts.get(source.id);return d&&source.adapter==='html'?parseRows(d,source,htmlRows(d,source,doc,helpers.requireValue),helpers):null;}
export function parseRound6B3Json(source,j,helpers){const d=layouts.get(source.id);return d&&source.adapter==='json'?parseRows(d,source,jsonRows(d,source,j,helpers.requireValue),helpers):null;}
export function parseDraftPage(d,body,pageUrl=d.source.url){const s=d.source;check(pageUrl===s.url,'unverified_list_route');let rows;if(s.adapter==='json'){check(!wall.test(body.slice(0,200)),'blocked');rows=jsonRows(d,s,JSON.parse(body));}else{const doc=parseHTML(body).document;check(!blockedRound6B3Document(body,doc),'blocked');rows=htmlRows(d,s,doc);}
 const items=parseRows(d,s,rows,{requireValue:check,notice:(source,channel_ids,title,value,published_at)=>{const u=detail(d,source,value),original_url=u.href;normalize(d,source,u);u.searchParams.sort();return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at,channel_ids};}});const unique=new Map();mergeNotices(unique,items);return {items:[...unique.values()],nextUrl:null};
}
export function parseBatchPage(source,body,pageUrl=source.url){const d=layouts.get(source.id);if(!d)return parsePage(source,body,pageUrl);same(d,source);return parseDraftPage(d,body,pageUrl);}
