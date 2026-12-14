import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseHTML} from 'linkedom';
import {SourceError,schoolURL,publicationDate,mergeNotices,parsePage} from './parser.js';

const make=(id,university_id,label,category,url)=>({id,university_id,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',channels:[{id,label,category,campus:null}]});
const dju=(id,label,category,mi,bbsId)=>make('dju_'+id,'대전대학교',label,category,'https://www.dju.ac.kr/dju/na/ntt/selectNttList.do?mi='+mi+'&bbsId='+bbsId);
export const draftDescriptors=[
  dju('main','대전대소식','일반',1188,1040),
  dju('academic','학사공지','학사',1165,1861),
  dju('scholarship','장학','장학',3957,1853),
  dju('employment','취업정보','취업/인턴',1192,1044),
  dju('recruitment','채용공고','취업/인턴',6561,2574),
  dju('seminar','세미나 교육 연구','비교과/행사',1189,1041),
  make('kcu_admission','숭실사이버대학교','입학공지','기타','https://go.kcu.ac/dscsn/notice/notice')
];
const gjcu=(id,label,category,code,subNum)=>({
  id,university_id:'국제사이버대학교',label,url:'https://www.gjcu.ac.kr/api/getBoardList',
  allowed_hosts:['www.gjcu.ac.kr'],adapter:'json',
  board_url:'https://www.gjcu.ac.kr/05_uniLife/index?pageNum=1&subNum='+subNum,
  request:{method:'POST',encoding:'json',fields:{code,pageNumber:'1',rowsPerPage:'14'}},
  channels:[{id,label,category,campus:null}]
});
// Requires integration of the exact public JSON POST request contract by the prime.
// Kept separate from currently valid catalog candidates.
export const pendingGjcuDescriptors=[
  gjcu('gjcu_main','공지사항','일반','C0',1),
  gjcu('gjcu_news','학교 소식','기타','C1',2)
];
const layouts=new Map([...draftDescriptors,...pendingGjcuDescriptors].map(s=>[s.id,s]));
const check=(v,code)=>{if(!v)throw new SourceError(code);return v;};
const txt=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const digits=/^\d{1,20}$/;
const key=(u,k,v)=>u.searchParams.getAll(k).length===1&&u.searchParams.get(k)===v;
const idKey=(u,k)=>u.searchParams.getAll(k).length===1&&digits.test(u.searchParams.get(k));
function exact(source,requireValue=check){
  const reviewed=layouts.get(source.id);
  requireValue(reviewed&&isDeepStrictEqual(source,reviewed),'unverified_list_route');
}
function detailURL(source,value,toURL=schoolURL,requireValue=check){
  const u=toURL(source,value),l=new URL(source.url);
  requireValue(u.origin===l.origin&&!u.hash,'bad_detail_url');
  if(source.id.startsWith('dju_')){
    requireValue(u.pathname==='/dju/na/ntt/selectNttInfo.do'&&idKey(u,'nttSn')&&key(u,'bbsId',l.searchParams.get('bbsId'))&&key(u,'mi',l.searchParams.get('mi'))&&[...u.searchParams.keys()].length===3,'bad_detail_url');
  }else if(source.id.startsWith('gjcu_')){
    requireValue(u.pathname==='/05_uniLife/showBoardDetail'&&key(u,'code',source.request.fields.code)&&idKey(u,'num')&&[...u.searchParams.keys()].length===2,'bad_detail_url');
  }else{
    requireValue(u.pathname==='/dscsn/notice/detail'&&key(u,'depthName','notice')&&idKey(u,'boardNum')&&[...u.searchParams.keys()].length===2,'bad_detail_url');
  }
  return u;
}
function date(value,requireValue=check){
  requireValue(/^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?$/.test(value),'bad_date');
  return requireValue(publicationDate(value.replace(/\s/g,'')),'bad_date');
}
export function blockedDocument(body,doc){
  const wall=/(?:contrary to the Web firewall|보안\s*정책에 의해.{0,40}(?:거부|차단)|접근이?\s*차단되었습니다|접속이?\s*차단되었습니다|access denied|403\s*[-–:]?\s*forbidden|request blocked|the requested url was rejected|접근 권한이 없습니다|비정상적인 접근|사이트 접근이 제한|verify you are human|just a moment)/i;
  const heading=txt(doc.querySelector('title'))+' '+txt(doc.querySelector('h1'));
  return wall.test(body.slice(0,4096))||wall.test(heading)||wall.test(txt(doc.body).slice(0,650))||!!doc.querySelector('meta[http-equiv="refresh" i]')||!!(doc.querySelector('input[type=password]')&&/로그인|login|인증/i.test(heading));
}
export function normalizeRound6B2Identity(source,url,requireValue=check){
  if(!layouts.has(source.id))return;
  exact(source,requireValue);
  if(url.href===source.url)return;
  detailURL(source,url.href,schoolURL,requireValue);
}
export function parseRound6B2Html(source,document,{notice,schoolURL:toURL,requireValue}){
  if(!layouts.has(source.id)||source.adapter!=='html')return null;
  exact(source,requireValue);
  const dju=source.id.startsWith('dju_');
  const selector=dju?'tbody tr td.al > a.nttInfoBtn':'tbody tr td.txtL > a[onclick]';
  const links=[...document.querySelectorAll(selector)];
  requireValue(links.length>0&&links.length<=200,'unexpected_count');
  const tables=new Set(links.map(a=>a.closest('table')));
  requireValue(tables.size===1,'structure_changed');
  const table=links[0].closest('table');
  const expected=table.querySelectorAll('tbody tr');
  requireValue(expected.length===links.length,'structure_changed');
  const result=[];
  for(const a of links){
    const row=a.closest('tr');
    requireValue(row.children.length===5&&row.querySelectorAll(selector.split('tbody tr ')[1]).length===1,'structure_changed');
    const title=txt(a), list=new URL(source.url);
    let u;
    if(dju){
      const id=a.getAttribute('data-id');
      requireValue(digits.test(id??'')&&a.getAttribute('href')==='javascript:','bad_detail_url');
      u=new URL('/dju/na/ntt/selectNttInfo.do',list);
      u.search=new URLSearchParams({nttSn:id,bbsId:list.searchParams.get('bbsId'),mi:list.searchParams.get('mi')});
    }else{
      const m=/^moveNoticeDetail\('notice',\s*(\d{1,20})\)$/.exec(a.getAttribute('onclick')??'');
      requireValue(m&&a.getAttribute('href')==='#','bad_detail_url');
      u=new URL('/dscsn/notice/detail',list);
      u.search=new URLSearchParams({depthName:'notice',boardNum:m[1]});
    }
    requireValue(title&&title.length<=1000,'bad_title');
    const original=detailURL(source,u.href,toURL,requireValue);
    result.push(notice(source,[source.channels[0].id],title,original.href,date(txt(row.children[3]),requireValue)));
  }
  return result;
}
export function parseRound6B2Json(source,data,{notice,schoolURL:toURL,requireValue}){
  if(!source.id.startsWith('gjcu_')||!layouts.has(source.id))return null;
  exact(source,requireValue);
  const rows=data?.boardList;
  requireValue(Array.isArray(rows)&&rows.length>0&&rows.length<=14,'unexpected_count');
  return rows.map(r=>{
    requireValue(r&&typeof r.title==='string'&&typeof r.date==='string'&&typeof r.regist_date==='string'&&String(r.code)===source.request.fields.code&&digits.test(String(r.seq)),'bad_json_item');
    const title=r.title.replace(/\s+/g,' ').trim();
    requireValue(title&&title.length<=1000,'bad_title');
    const published=publicationDate(r.regist_date);
    requireValue(published&&published.slice(2).replaceAll('-','.')===r.date,'bad_date');
    const u=new URL('/05_uniLife/showBoardDetail',source.url);
    u.search=new URLSearchParams({code:source.request.fields.code,num:String(r.seq)});
    return notice(source,[source.channels[0].id],title,detailURL(source,u.href,toURL,requireValue).href,published);
  });
}
export function parseBatchPage(source,body,pageUrl=source.url){
  if(!layouts.has(source.id))return parsePage(source,body,pageUrl);
  exact(source);check(pageUrl===source.url,'unverified_list_route');
  const helpers={schoolURL,requireValue:check,notice:(s,channel_ids,title,value,published_at)=>{
    const u=detailURL(s,value);
    const original_url=u.href;
    u.searchParams.sort();
    return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at,channel_ids};
  }};
  let items;
  if(source.adapter==='json'){
    let data;try{data=JSON.parse(body);}catch{throw new SourceError('bad_json');}
    items=parseRound6B2Json(source,data,helpers);
  }else{
    const doc=parseHTML(body).document;
    check(!blockedDocument(body,doc),'blocked');
    items=parseRound6B2Html(source,doc,helpers);
  }
  const unique=new Map();mergeNotices(unique,items);
  return {items:[...unique.values()],nextUrl:null};
}
