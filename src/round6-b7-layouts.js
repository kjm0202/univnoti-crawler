import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseHTML} from 'linkedom';
import {mergeNotices, publicationDate, schoolURL, SourceError} from './parser.js';

const descriptor = (id, university_id, label, category, url) => ({
  id, university_id, label, url, allowed_hosts: [new URL(url).hostname],
  adapter: 'html', channels: [{id, label, category, campus: null}],
});
const defs = [
  ['art',descriptor('iccu_art_notice','인천가톨릭대학교','조형예술대학 공지사항','일반','https://art.iccu.ac.kr/community/notice.php')],
  ['shin',descriptor('iccu_shin_academic','인천가톨릭대학교','신학대학 학사공지','학사','https://shin.iccu.ac.kr/bbs/bbs.php?code=notice&ct=%ED%95%99%EC%82%AC')],
  ['shin',descriptor('iccu_shin_general','인천가톨릭대학교','신학대학 일반공지','일반','https://shin.iccu.ac.kr/bbs/bbs.php?code=notice&ct=%EC%9D%BC%EB%B0%98')],
  ['shin',descriptor('iccu_shin_recruit','인천가톨릭대학교','신학대학 채용공지','취업/인턴','https://shin.iccu.ac.kr/bbs/bbs.php?code=notice&ct=%EC%B1%84%EC%9A%A9')],
  ['shin',descriptor('iccu_shin_bid','인천가톨릭대학교','신학대학 입찰공지','기타','https://shin.iccu.ac.kr/bbs/bbs.php?code=notice&ct=%EC%9E%85%EC%B0%B0')],
  ['kw',descriptor('kwangshin_main','광신대학교','공지사항','일반','https://www.kwangshin.ac.kr/front/boardList.do?brd_mgrno=180&menu_no=442')],
  ['kw',descriptor('kwangshin_career','광신대학교','채용정보 / 취업교육','취업/인턴','https://www.kwangshin.ac.kr/front/boardList.do?brd_mgrno=190&menu_no=466')],
  ['kw',descriptor('kwangshin_dorm','광신대학교','기숙사 공지 및 자료','기숙사','https://www.kwangshin.ac.kr/front/boardList.do?brd_mgrno=214&menu_no=598')],
  ['knuh',descriptor('knuh_main','한국전통문화대학교','공지사항','일반','https://www.knuh.ac.kr/mec/ots/brd/list.do?mnuBaseId=MNU0000146&topBaseId=MNU0000009&tplSer=2')],
  ['kijeon',descriptor('kijeon_main','전주기전대학','공지사항','일반','https://www.kijeon.ac.kr/kor/CMS/Board/Board.do?mCode=MN128'),'164'],
  ['kijeon',descriptor('kijeon_recruit','전주기전대학','채용정보','취업/인턴','https://www.kijeon.ac.kr/kor/CMS/Board/Board.do?mCode=MN055'),'138'],
];
const layouts = new Map(defs.map(d=>[d[1].id,d]));
export const reviewDescriptors=defs.map(d=>d[1]);
const check=(v,code)=>{if(!v)throw new SourceError(code);return v;};
const txt=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const one=(n,s,requireValue=check)=>{const a=[...n.querySelectorAll(s)];requireValue(a.length===1,'structure_changed');return a[0];};
const num=/^\d{1,20}$/;
const date=(n,requireValue=check)=>{const m=requireValue(/^(\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2})(?:\s+\d{2}:\d{2}(?::\d{2})?)?\.?$/.exec(txt(n)),'bad_date');return requireValue(publicationDate(m[1].replace(/\s/g,'')),'bad_date');};
const title=n=>{const c=n.cloneNode(true);c.querySelectorAll('.blind,.sr-only,.sound_only,.ico_new,.new,script,style').forEach(x=>x.remove());return txt(c);};
const exact=(source,d,requireValue=check)=>requireValue(isDeepStrictEqual(source,d[1]),'unverified_list_route');
const wall=/(?:contrary to the Web firewall|access denied|403\s*forbidden|웹\s*방화벽|접근이?\s*차단되었습니다|접속이?\s*차단되었습니다|verify you are human|captcha challenge|netfunnel\s*대기|보안\s*정책에 의해.{0,40}(?:거부|차단))/i;
function safeDocument(document,requireValue=check) {
  requireValue(!wall.test(txt(document.querySelector('title'))+' '+txt(document.body).slice(0,700))&&!document.querySelector('meta[http-equiv="refresh" i]'),'blocked');
}
function detail(d,source,value,toURL=schoolURL,requireValue=check){
  const u=toURL(source,value,{stripSession:true}), l=new URL(source.url);
  requireValue(u.origin===l.origin&&!u.hash,'bad_detail_url');
  const keys=[...u.searchParams.keys()];
  requireValue(new Set(keys.map(k=>k.toLowerCase())).size===keys.length,'bad_detail_url');
  const q=(k,v)=>u.searchParams.get(k)===v;
  const n=k=>num.test(u.searchParams.get(k)??'');
  let ok=false, keep=[], allowed=[];
  switch(d[0]){
    case 'art': keep=['admin_mode','no','table_name'];allowed=[...keep,'make','search','type','loc_mnu','page'];ok=u.pathname===l.pathname&&q('admin_mode','read')&&q('table_name','notice')&&n('no');break;
    case 'shin':keep=['boIdx','code','ct','mode'];allowed=[...keep,'page','SEARCH_COND','SEARCH_WORD'];ok=u.pathname===l.pathname&&q('code','notice')&&q('ct',l.searchParams.get('ct'))&&q('mode','v')&&n('boIdx');break;
    case 'kw':keep=['brd_mgrno','menu_no','brd_no'];allowed=keep;ok=u.pathname==='/front/boardView.do'&&q('brd_mgrno',l.searchParams.get('brd_mgrno'))&&q('menu_no',l.searchParams.get('menu_no'))&&n('brd_no');break;
    case 'knuh':keep=['mnuBaseId','topBaseId','tplSer','atcSer'];allowed=keep;ok=u.pathname===l.pathname.replace('/list.do','/view.do')&&['mnuBaseId','topBaseId','tplSer'].every(k=>q(k,l.searchParams.get(k)))&&n('atcSer');break;
    case 'kijeon':keep=['mCode','mode','mgr_seq','board_seq'];allowed=[...keep,'page'];ok=u.pathname===l.pathname&&q('mCode',l.searchParams.get('mCode'))&&q('mode','view')&&q('mgr_seq',d[2])&&n('board_seq');break;
  }
  requireValue(ok&&keys.every(k=>allowed.includes(k)),'bad_detail_url');
  return {u,keep};
}
export function normalizeRound6B7Identity(source,url,requireValue=check){
  const d=layouts.get(source.id);if(!d)return;exact(source,d,requireValue);
  if(url.href===source.url)return;
  const {keep}=detail(d,source,url.href,schoolURL,requireValue);
  for(const k of [...url.searchParams.keys()])if(!keep.includes(k))url.searchParams.delete(k);
}
export function parseRound6B7Html(source,document,{notice,schoolURL:toURL,text,requireValue=check}){
  const d=layouts.get(source.id);if(!d)return null;exact(source,d,requireValue);safeDocument(document,requireValue);
  let rows, make;
  const l=new URL(source.url);
  switch(d[0]){
    case 'art': rows=[...one(document,'table.board_list',requireValue).querySelectorAll('tbody tr')];make=r=>[one(r,'td.title a',requireValue),one(r,'td.date',requireValue)];break;
    case 'shin':{
      const links=[...document.querySelectorAll('li > div > a[href*="boIdx="]')];
      rows=links.map(a=>a.closest('li'));
      requireValue(new Set(rows).size===rows.length&&rows.length>0&&new Set(rows.map(r=>r.parentElement)).size===1,'structure_changed');
      make=r=>{const a=one(r,'div > a[href*="boIdx="]',requireValue);const ds=[...r.querySelectorAll('div > div')].filter(n=>/^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}$/.test(txt(n)));requireValue(ds.length===1,'bad_date');return [a,ds[0]];};break;
    }
    case 'kw':rows=[...one(document,'table.list_tb2',requireValue).querySelectorAll('tr')];make=r=>{const a=one(r,'td:first-child p a',requireValue), m=requireValue(/^javascript:fView\('(\d{1,20})'\);?$/.exec(a.getAttribute('href')??''),'bad_detail_url');const u=new URL('/front/boardView.do',l);for(const k of ['brd_mgrno','menu_no'])u.searchParams.set(k,l.searchParams.get(k));u.searchParams.set('brd_no',m[1]);return [a,one(r,'td:nth-child(2) span',requireValue),u.href];};break;
    case 'knuh':rows=[...one(document,'table.board_table_list',requireValue).querySelectorAll('tbody tr')];make=r=>{const a=one(r,'td.subject a',requireValue),m=requireValue(/^fnBrdView\('(\d{1,20})'\);?$/.exec(a.getAttribute('onclick')??''),'bad_detail_url');const u=new URL(l);u.pathname=u.pathname.replace('/list.do','/view.do');u.searchParams.set('atcSer',m[1]);return [a,one(r,'td.date',requireValue),u.href];};break;
    case 'kijeon':rows=[...one(document,'table.bdListTbl',requireValue).querySelectorAll('tbody tr')];make=r=>[one(r,'td.subject a',requireValue),one(r,'td.date',requireValue)];break;
  }
  requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
  return rows.map(row=>{const [a,dt,href]=make(row);const {u}=detail(d,source,href??a.getAttribute('href'),toURL,requireValue);const t=title(a);requireValue(t&&t.length<=1000,'bad_title');return notice(source,[source.channels[0].id],t,u.href,date(dt,requireValue));});
}
export function parseBatchPage(source,body,pageUrl=source.url){
  const d=layouts.get(source.id);check(d,'unverified_list_route');exact(source,d);check(pageUrl===source.url,'unverified_list_route');
  const items=parseRound6B7Html(source,parseHTML(body).document,{schoolURL,text:txt,requireValue:check,notice:(s,channel_ids,t,href,dt)=>{
    const u=new URL(href);normalizeRound6B7Identity(s,u);u.searchParams.sort();
    return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title:t,original_url:href,published_at:dt,channel_ids};
  }});
  const unique=new Map();mergeNotices(unique,items);return {items:[...unique.values()],nextUrl:null};
}
