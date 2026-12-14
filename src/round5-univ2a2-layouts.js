import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const scau='https://scau.ac.kr/Application/09_BBS/BF_Main.aspx?MRID=';
const shyu='https://shyu.ac.kr/fro_end/html/';
const suw='https://www.suwoncatholic.ac.kr/bbs/board.php?bo_table=';
const wdu='https://www.wdu.ac.kr/newscenter/';
const definitions=[
 ['scau_main','디지털서울문화예술대학교','공지사항','일반',scau+'135&URID=126','scau'],
 ['scau_academic','디지털서울문화예술대학교','학사','학사',scau+'136&URID=126','scau'],
 ['scau_scholarship','디지털서울문화예술대학교','장학/대출','장학',scau+'137&URID=126','scau'],
 ['shyu_career','서울한영대학교','취업','취업/인턴',shyu+'dep_05/5130.php','shyu','job'],
 ['shyu_scholarship','서울한영대학교','장학금안내','장학',shyu+'dep_03/3120.php','shyu','scholarship'],
 ['shyu_main','서울한영대학교','공지사항','일반',shyu+'dep_05/5110.php','shyu','notice'],
 ['songwon_admission','송원대학교','입학공지','기타','https://iphak.songwon.ac.kr/sb/SE_Board.asp?boardID=NEWS&pgKey=33','songwon'],
 ['songwon_main','송원대학교','공지사항','일반','https://www.songwon.ac.kr/sb/SE_Board.asp?boardID=NOTICE&pgKey=64','songwon'],
 ['suwoncatholic_main','수원가톨릭대학교','공지사항','일반',suw+'free','suwon'],
 ['suwoncatholic_academic','수원가톨릭대학교','학사정보','학사',suw+'free2','suwon'],
 ['wdu_academic','원광디지털대학교','학사공지','학사',wdu+'academicList.do','wdu'],
 ['wdu_main','원광디지털대학교','공지사항','일반',wdu+'generalList.do','wdu'],
];
const configs=new Map(definitions.map(([id,school,label,category,url,family,board])=>[id,{school,label,category,url,family,board}]));
export const round5Univ2a2Candidates=()=>definitions.map(([id,university_id,label,category,url])=>({id,university_id,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',channels:[{id,label,category,campus:null}]}));
const need=(v,c)=>{if(!v)throw new SourceError(c);return v;};
const text=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const one=(p,s,check=need)=>{const a=[...p.querySelectorAll(s)];check(a.length===1,'structure_changed');return a[0];};
const clean=(n,s)=>{const c=n.cloneNode(true);c.querySelectorAll(s).forEach(x=>x.remove());return text(c);};
const digit=/^[1-9]\d{0,19}$/;
function config(source,check=need){
 const c=configs.get(source.id);if(!c)return null;
 check(source.url===c.url&&source.university_id===c.school&&source.allowed_hosts?.length===1&&source.allowed_hosts[0]===new URL(c.url).hostname&&source.channels?.length===1&&source.channels[0].id===source.id&&source.channels[0].category===c.category,'unverified_list_route');
 return c;
}
function validateDetail(source,url,c,check=need){
 const list=new URL(c.url),p=url.searchParams,q=list.searchParams;
 const eq=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
 const id=k=>p.getAll(k).length===1&&digit.test(p.get(k));
 check(url.origin===list.origin&&!url.hash,'bad_detail_url');
 for(const k of new Set(p.keys()))check(p.getAll(k).length===1,'bad_detail_url');
 const path=url.pathname===list.pathname;
 switch(c.family){
 case 'scau':check(url.pathname===list.pathname.replace('BF_Main','BF_View')&&eq('MRID',q.get('MRID'))&&eq('URID',q.get('URID'))&&id('BF_ROWID'),'bad_detail_url');break;
 case 'shyu':check(path&&eq('pagekind','c')&&eq('bbsid',c.board)&&id('bbs_idx'),'bad_detail_url');break;
 case 'songwon':check(path&&eq('action','view')&&eq('boardID',q.get('boardID'))&&eq('pgKey',q.get('pgKey'))&&id('SEQ'),'bad_detail_url');break;
 case 'suwon':check(path&&eq('bo_table',q.get('bo_table'))&&id('wr_id'),'bad_detail_url');break;
 case 'wdu':check(url.pathname===list.pathname.replace('List.do','View.do')&&id('SEQ')&&(source.id==='wdu_main'?eq('BOARDSEQ','2038'):!p.has('BOARDSEQ')),'bad_detail_url');break;
 }
 for(const [k,v] of p)check(!/^(act|mode|action)$/i.test(k)||!/^(fdn|download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout)$/i.test(v),'not_a_notice');
}
export function normalizeRound5Univ2a2Identity(source,url,check=need){
 const c=config(source,check);if(!c||url.href===source.url)return;
 validateDetail(source,url,c,check);
 const keys={scau:['MRID','URID','BF_ROWID'],shyu:['pagekind','bbsid','bbs_idx'],songwon:['action','boardID','pgKey','SEQ'],suwon:['bo_table','wr_id'],wdu:source.id==='wdu_main'?['BOARDSEQ','SEQ']:['SEQ']}[c.family];
 url.search=new URLSearchParams(keys.map(k=>[k,url.searchParams.get(k)]));url.searchParams.sort();
}
export function assertPublicRound5Univ2a2Page(document,body){
 const visible=text(document.querySelector('title'))+' '+text(document.body).slice(0,4000);
 need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*[-:]?\s*forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|verify\s+(?:you are|that you are)\s+human/i.test(visible),'blocked');
 need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(text(document.querySelector('title'))),'login_wall');
 need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr').length<3),'login_wall');
 need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
 need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
 need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
}
export function parseRound5Univ2a2Html(source,document,{notice,schoolURL:toURL,requireValue:check}){
 const c=config(source,check);if(!c)return null;
 const selector={scau:'table.board_list',shyu:'table.table01',songwon:'table.tbb_ltype01',suwon:'table',wdu:'table.listTbType01'}[c.family];
 const tables=[...document.querySelectorAll(selector)].filter(t=>[...t.querySelectorAll('thead th')].some(h=>text(h)==='제목'));
 check(tables.length===1,'missing_table');
 const table=tables[0],headers=[...table.querySelectorAll('thead th')].map(text);
 const ti=headers.indexOf('제목'),di=headers.findIndex(h=>/^(등록일|작성일|날짜)$/.test(h));
 check(ti>=0&&di>=0&&headers.filter(h=>/^(등록일|작성일|날짜)$/.test(h)).length===1,'table_changed');
 const rows=[...table.querySelectorAll('tbody tr')];check(rows.length>0&&rows.length<=100,'unexpected_count');
 const items=[];
 for(const row of rows){
  const cells=[...row.children];check(cells.length===headers.length&&cells.every(n=>n.localName==='td'),'table_changed');
  const a=one(cells[ti],'a[href]',check);
  let raw=a.getAttribute('href');
  if(c.family==='scau'){
   const m=check(/^javascript:frmView\(\s*'([1-9]\d{0,19})',\s*'N',\s*''\s*\);?$/.exec(raw),'bad_detail_url');
   const u=new URL(source.url);u.pathname=u.pathname.replace('BF_Main','BF_View');u.searchParams.set('BF_ROWID',m[1]);raw=u.href;
  }
  const url=toURL(source,raw,{stripSession:true});
  if(c.family==='songwon'&&url.searchParams.getAll('action').length===1&&url.searchParams.get('action')==='read')url.searchParams.set('action','view');
  validateDetail(source,url,c,check);
  const title=clean(a,'.new,.skip,.sound_only,.sr-only,.blind,script,style');
  const date=text(cells[di]);
  check(title&&title.length<=1000,'bad_title');
  const partial=c.family==='suwon'&&/^\d{2}-\d{2}$/.test(date);
  if(partial)check(publicationDate('2000-'+date),'bad_date');
  else check(publicationDate(date),'bad_date');
  const item=notice(source,[source.id],title,url.href,date);
  if(partial)item.list_month_day=date;
  items.push(item);
 }
 return items;
}
export function needsRound5Univ2a2Dates(source){return config(source)?.family==='suwon';}
export function round5Univ2a2OriginalMetadata(source,document){
 const c=need(config(source),'bad_source');
 let title,date;
 switch(c.family){
 case 'scau':title=text(one(document,'#lb_Subject'));date=need(text(one(document,'#lb_WDT')).match(/\b\d{4}\.\d{2}\.\d{2}\b/),'metadata_mismatch')[0];break;
 case 'shyu':{
  const n=one(document,'.view-tit');title=clean(n,'.inf,.new');
  const dates=[...n.querySelectorAll('.inf li')].map(text).map(v=>v.match(/\b\d{4}\.\d{2}\.\d{2}\b/)?.[0]).filter(Boolean);need(dates.length===1,'metadata_mismatch');date=dates[0];break;
 }
 case 'songwon':title=text(one(document,'.titleDS'));date=text(one(document,'.bd_Subheader .insertDT'));date=need(date.match(/\d{4}\.\d{2}\.\d{2}/),'metadata_mismatch')[0];break;
 case 'suwon':{
  title=text(one(document,'#bo_v_title .bo_v_tit'));
  const raw=clean(one(document,'#bo_v_info .if_date'),'.sound_only');
  const m=need(/^(\d{2}|\d{4})-(\d{2})-(\d{2}) (?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.exec(raw),'metadata_mismatch');
  // The modern GnuBoard template emits YY-MM-DD. Explicit 20xx policy for this reviewed school only.
  date=(m[1].length===2?'20'+m[1]:m[1])+'-'+m[2]+'-'+m[3];break;
 }
 case 'wdu':title=text(one(document,'.info > p.title'));{
  const dates=[...document.querySelectorAll('.info > p')].map(text).filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v));need(dates.length===1,'metadata_mismatch');date=dates[0];break;
 }
 }
 return {title,date:need(publicationDate(date),'metadata_mismatch')};
}
export function verifyRound5Univ2a2Original(source,item,body){
 const d=parseHTML(body).document;assertPublicRound5Univ2a2Page(d,body);
 const m=round5Univ2a2OriginalMetadata(source,d);
 need(m.title===item.title,'metadata_title_mismatch');
 need(item.published_at?m.date===item.published_at:m.date.slice(5)===item.list_month_day,'metadata_date_mismatch');
 return m.date;
}
export function completeRound5Univ2a2Date(source,item,body){
 need(needsRound5Univ2a2Dates(source)&&!item.published_at&&item.list_month_day,'metadata_mismatch');
 item.published_at=verifyRound5Univ2a2Original(source,item,body);delete item.list_month_day;return item;
}
function standaloneNotice(source,channel_ids,title,href,date){
 const u=schoolURL(source,href,{stripSession:true}),original_url=u.href;
 normalizeRound5Univ2a2Identity(source,u);
 return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
 need(config(source)&&pageUrl===source.url,'unverified_list_route');
 const d=parseHTML(body).document;assertPublicRound5Univ2a2Page(d,body);
 const items=parseRound5Univ2a2Html(source,d,{notice:standaloneNotice,schoolURL,requireValue:need});
 const m=new Map();mergeNotices(m,items);return {items:[...m.values()],nextUrl:null};
}
