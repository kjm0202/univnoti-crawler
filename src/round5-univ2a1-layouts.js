import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { publicationDate, schoolURL, SourceError, mergeNotices } from './parser.js';

const entries = [];
function add(school, family, id, label, category, url, extra={}) {
  entries.push([id,{school,family,label,category,url,...extra}]);
}
for(const [id,label,category,bbs,mi] of [
  ['academic','학사 공지','학사',1081,1280],['scholarship','장학 공지','장학',1083,3004],
  ['main','공지사항','일반',1082,1309],['recruit','채용','취업/인턴',1084,1311],
  ['external','대외소식','비교과/행사',1103,1315]
]) add('서울교육대학교','snue','snue_'+id,label,category,'https://www.snue.ac.kr/snue/na/ntt/selectNttList.do?bbsId='+bbs+'&mi='+mi);
for(const [id,label,category,pCode,cat] of [
  ['main','일반공지','일반','PR040010000',1],['academic','학사공지','학사','PR040020000',6],
  ['scholarship','장학공지','장학','PR040040000',10],['bid','입찰공지','기타','PR040050000',12]
]) add('인제대학교','inje','inje_'+id,label,category,'https://www.inje.ac.kr/kor/setRoute/B_Page.asp?pCode='+pCode+'&varCat='+cat);
add('인제대학교','oia','inje_international','국제교류 공지사항','국제교류','https://oia.inje.ac.kr/%EC%9D%BC%EB%B0%98%EA%B3%B5%EC%A7%80/');
for(const [id,label,category,board,page,prefix] of [
  ['main','공지사항','일반','NOTICE','mcu0701000000',''],
  ['academic','학사정보','학사','UNIVNOTICE','mcu0704000000',''],
  ['scholarship','장학게시판','장학','SCHOLARSHIP','mcu0708000000',''],
  ['dorm','기숙사 공지사항','기숙사','DORMITORY_NOTICE','dormitory0302000000','/dormitory'],
  ['admission','입학 공지사항','기타','IPSI_NOTICE','ipsi0501000000','/ipsi']
]) add('목포가톨릭대학교','mcu','mcu_'+id,label,category,'https://www.mcu.ac.kr'+prefix+'/bb/bbBoard.php?boardID='+board+'&pageID='+page);
for(const [id,label,category,path] of [
  ['main','일반공지','일반','support/notice-all'],['academic','학사공지','학사','academic/academic-notice'],
  ['scholarship','장학공지','장학','academic/notice-of-scholarship'],['recruit','채용공고','취업/인턴','academic/employment-notice']
]) add('세종사이버대학교','sjcu','sjcu_'+id,label,category,'https://home.sjcu.ac.kr/ko/'+path+'.do');
for(const [id,label,category,menu,mgr] of [
  ['main','통합 공지사항','일반','MN016','423'],['notice','공지사항','일반','MN291','1'],
  ['academic','학사 안내','학사','MN292','419']
]) add('영산대학교','ysu','ysu_'+id,label,category,'https://www.ysu.ac.kr/kor/CMS/Board/Board.do?mCode='+menu,{mgr});
for(const [id,label,category,board] of [
  ['main','공지사항','일반',1],['academic','학부 학사공지','학사',2],
  ['seminary','신학대학원 학사공지','학사',3],['graduate','대학원 학사공지','학사',4],
  ['scholarship','장학금/학자금안내','장학',26]
]) add('부산장신대학교','bpu','bpu_'+id,label,category,'https://www.bpu.ac.kr/Board/BoardList.aspx?BoardMstNo='+board);

export const round5Univ2a1Routes=Object.freeze(Object.fromEntries(entries));
export const round5Univ2a1Candidates=()=>entries.map(([id,r])=>({
  id,university_id:r.school,label:r.label,url:r.url,allowed_hosts:[new URL(r.url).hostname],
  adapter:'html',channels:[{id,label:r.label,category:r.category,campus:null}]
}));
const need=(v,c)=>{if(!v)throw new SourceError(c);return v};
const txt=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const digits=/^[1-9]\d{0,19}$/;
function configFor(source,requireValue=need) {
  const r=round5Univ2a1Routes[source.id];if(!r)return null;
  requireValue(source.university_id===r.school&&source.url===r.url&&source.adapter==='html'&&
    source.channels?.length===1&&source.channels[0].id===source.id&&source.allowed_hosts?.length===1&&
    source.allowed_hosts[0]===new URL(r.url).hostname,'unverified_list_route');
  return r;
}
function detail(source,url,r,requireValue) {
  const list=new URL(r.url),p=url.searchParams,q=list.searchParams;
  const eq=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
  const id=k=>digits.test(p.get(k)??'')&&eq(k,p.get(k));
  requireValue(url.origin===list.origin&&!url.hash,'bad_detail_url');
  for(const k of new Set([...p.keys()].map(x=>x.toLowerCase())))requireValue([...p.keys()].filter(x=>x.toLowerCase()===k).length===1,'bad_detail_url');
  let path=list.pathname, keys, optional=[];
  switch(r.family){
    case 'snue':path=path.replace('List.do','Info.do');keys=['bbsId','nttSn'];optional=['mi'];requireValue(eq('bbsId',q.get('bbsId'))&&eq('mi',q.get('mi'))&&id('nttSn'),'bad_detail_url');break;
    case 'inje':keys=['varCat','bMode','varKey'];optional=['pCode','page'];requireValue(eq('pCode',q.get('pCode'))&&eq('varCat',q.get('varCat'))&&eq('bMode','view')&&id('varKey'),'bad_detail_url');break;
    case 'oia':keys=['uid','mod'];optional=['pageid'];requireValue(id('uid')&&eq('mod','document'),'bad_detail_url');break;
    case 'mcu':keys=['boardID','action','SEQ'];optional=['pageID','movePage'];requireValue(eq('boardID',q.get('boardID'))&&eq('pageID',q.get('pageID'))&&eq('action','view')&&id('SEQ'),'bad_detail_url');break;
    case 'sjcu':keys=['mode','articleNo'];optional=['article.offset','articleLimit'];requireValue(eq('mode','view')&&id('articleNo'),'bad_detail_url');break;
    case 'ysu':keys=['mCode','mode','mgr_seq','board_seq'];requireValue(eq('mCode',q.get('mCode'))&&eq('mode','view')&&eq('mgr_seq',r.mgr)&&id('board_seq'),'bad_detail_url');break;
    case 'bpu':path=path.replace('BoardList.aspx','BoardView.aspx');keys=['BoardMstNo','BoardNo'];optional=['CategoryNo','PageNo','KeyWord','KeyField','CategoryYN'];requireValue(eq('BoardMstNo',q.get('BoardMstNo'))&&id('BoardNo'),'bad_detail_url');break;
  }
  requireValue(url.pathname===path&&[...p.keys()].every(k=>keys.includes(k)||optional.includes(k)),'bad_detail_url');
  return keys;
}
export function normalizeRound5Univ2a1Identity(source,url,requireValue=need){
  const r=configFor(source,requireValue);if(!r||url.href===source.url)return;
  const keys=detail(source,url,r,requireValue);
  url.search=new URLSearchParams(keys.map(k=>[k,url.searchParams.get(k)]));url.searchParams.sort();
}
const dateHeaders=/^(등록일|작성일|작성일자|날짜)$/;
function tableRows(d,requireValue,anchorSelector){
  const tables=[...d.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].some(n=>txt(n)==='제목'));
  requireValue(tables.length===1,'missing_table');
  const t=tables[0],heads=[...t.querySelectorAll('thead th')].map(txt);
  const ti=heads.indexOf('제목'),di=heads.findIndex(h=>dateHeaders.test(h));
  requireValue(di>=0,'table_changed');
  return [...t.querySelectorAll('tbody tr')].map(row=>{
    const cells=[...row.children];requireValue(cells.length===heads.length,'table_changed');
    return {row,links:[...cells[ti].querySelectorAll(anchorSelector)],date:txt(cells[di])};
  });
}
function selectRows(d,rowsSelector,linkSelector,dateSelector,requireValue){
  return [...d.querySelectorAll(rowsSelector)].map(row=>{
    const dates=[...row.querySelectorAll(dateSelector)];
    requireValue(dates.length===1,'table_changed');
    return {row,links:[...row.querySelectorAll(linkSelector)],date:txt(dates[0]).replace(/작성일자$/,'').trim()};
  });
}
function rowsFor(r,d,requireValue){
  switch(r.family){
    case 'snue':return tableRows(d,requireValue,'a.nttInfoBtn[data-id]');
    case 'bpu':return tableRows(d,requireValue,'a[href]');
    case 'inje':return selectRows(d,'.bdList01 > div','dl.title a[href]','dl.subInfo .date',requireValue);
    case 'oia':return selectRows(d,'tbody tr:has(td.kboard-list-title)','td.kboard-list-title a[href]','td.kboard-list-date',requireValue);
    case 'mcu':return selectRows(d,'.list_body > ul > li','span.subject a[href]','span.date',requireValue);
    case 'sjcu':return [...d.querySelectorAll('tr:has(td.b-td-title)')].map(row=>({row,links:[...row.querySelectorAll('td.b-td-title a.b-title[href]')],date:txt(row.lastElementChild).match(/^(\d{4}\.\d{2}\.\d{2})\s+\d+$/)?.[1]??''}));
    case 'ysu':return r.mgr==='419'?selectRows(d,'ul.pds-list > li','.subject .stitle a[href]','.date',requireValue):tableRows(d,requireValue,'.stitle a[href]');
  }
}
export function parseRound5Univ2a1Html(source,document,{notice,schoolURL,requireValue}){
  const r=configFor(source,requireValue);if(!r)return null;
  const rows=rowsFor(r,document,requireValue);
  requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
  const items=[];
  for(const {links,date} of rows){
    requireValue(links.length===1,'missing_link');
    const a=links[0];let href=a.getAttribute('href');
    if(r.family==='snue'){
      const id=a.getAttribute('data-id');requireValue(digits.test(id??'')&&href==='javascript:','bad_detail_url');
      const u=new URL(source.url);u.pathname=u.pathname.replace('List.do','Info.do');u.searchParams.set('nttSn',id);href=u.href;
    }
    // Skip approved external referrals without following them or adding trusted hosts.
    if(source.id==='inje_main'&&/^https:\/\/cms\.inje\.ac\.kr\/ilac\/community\/notice\.do(?:\?|$)/.test(href))continue;
    if(source.id==='inje_main'&&/^https:\/\/(?:injemuseum\.imweb\.me\/(?:home|article)\/\?|hackathon2026\.fleecylake\.chatgpt\.site\/$)/.test(href))continue;
    const u=schoolURL(source,href,{stripSession:true});detail(source,u,r,requireValue);
    const node=a.cloneNode(true);node.querySelectorAll('.new,.sr-only,.blind,.sound_only,.b-m-con,.kboard-default-new-notify,.kboard-new-notify,script,style').forEach(n=>n.remove());
    const title=txt(node);requireValue(title&&title.length<=1000,'bad_title');
    requireValue(publicationDate(date),'bad_date');
    items.push(notice(source,[source.id],title,u.href,date));
  }
  requireValue(items.length>0,'unexpected_count');return items;
}
export function assertPublicRound5Univ2a1Page(document,body){
  const first=txt(document.querySelector('title'))+' '+txt(document.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(first),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(txt(document.querySelector('title'))),'login_wall');
  need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr').length<3),'login_wall');
  need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
  need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
}
function standaloneNotice(source,channel_ids,title,href,date){
  const u=schoolURL(source,href,{stripSession:true}),original_url=u.href;
  need(original_url.length<=2048,'bad_detail_url');normalizeRound5Univ2a1Identity(source,u);
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  need(configFor(source)&&pageUrl===source.url,'unverified_list_route');
  const document=parseHTML(body).document;assertPublicRound5Univ2a1Page(document,body);
  const items=parseRound5Univ2a1Html(source,document,{notice:standaloneNotice,schoolURL,requireValue:need});
  const merged=new Map();mergeNotices(merged,items);return {items:[...merged.values()],nextUrl:null};
}
