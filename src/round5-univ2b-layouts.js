import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {checkCheongjuIdentity} from './cheongju.js';
import {publicationDate, schoolURL, SourceError, mergeNotices} from './parser.js';

const routes = {};
function add(id,school,label,category,url,family,extra={}) {
  routes[id]={school,label,category,url:new URL(url).href,family,...extra};
}
const cha='차의과학대학교',ch='청운대학교',cj='청주대학교',ptu='평택대학교';
add('cha_main',cha,'통합공지사항','일반','https://www.cha.ac.kr/대학생활/커뮤니티/공지사항/통합공지사항/','kboard',{board:19});
add('cha_teacher',cha,'교직과정 공지사항','학사','https://www.cha.ac.kr/대학생활/교직과정/공지사항/','kboard',{board:4});
add('cha_research',cha,'연구지원 공지사항','기타','https://www.cha.ac.kr/산학‧연구/연구지원/공지사항/','kboard',{board:7});
add('cha_admission',cha,'입시 통합 공지사항','기타','https://admission.cha.ac.kr/입시도우미/통합-공지사항/','kboard',{board:7});
add('cha_transfer',cha,'편입학 공지사항','기타','https://admission.cha.ac.kr/편입학/편입-공지사항/','kboard',{board:6});
add('chungwoon_main',ch,'통합 공지사항','일반','https://home.chungwoon.ac.kr/home/selectBbsNttList.do?key=820&bbsNo=44','ntt',{headers:['번호','캠퍼스','제목','첨부파일','작성자','작성일','조회수','카테고리']});
add('chungwoon_jobs',ch,'채용정보','취업/인턴','https://home.chungwoon.ac.kr/home/selectEmployInfoList.do?key=7240','employ',{headers:['번호','제목','업체명','모집인원','고용형태','접수기간','등록일']});
add('cju_main',cj,'통합 공지사항','일반','https://www.cju.ac.kr/www/selectBbsNttList.do?bbsNo=881&key=4577&','ntt',{headers:['번호','카테고리','제목','파일','작성자','작성일','조회수']});
add('cju_jobs',cj,'채용공고','취업/인턴','https://www.cju.ac.kr/www/selectBbsNttList.do?bbsNo=882&key=4579&','ntt',{headers:['번호','제목','작성자','작성일','조회수']});
for(const [id,label,category,site,host,menu,board] of [
  ['main','공지사항','일반','www','www.ptu.ac.kr',407,310],
  ['academic','학사안내','학사','www','www.ptu.ac.kr',409,312],
  ['scholarship','장학금안내','장학','www','www.ptu.ac.kr',410,313],
  ['graduate','대학원 공지사항','일반','graduate','graduate.ptu.ac.kr',3451,253],
]) add('ptu_'+id,ptu,label,category,'https://'+host+'/'+site+'/'+menu+'/subview.do','k2',{site,board,headers:['번호','제목','처리상태','작성자','작성일','조회수','첨부파일']});
export const round5Univ2bRoutes=Object.freeze(routes);
const text=node=>node?.textContent.replace(/\s+/g,' ').trim()??'';
const need=(value,code)=>{if(!value)throw new SourceError(code);return value;};
const digits=/^[1-9]\d{0,19}$/;
const clean=node=>{
  const copy=node.cloneNode(true);
  copy.querySelectorAll('img,script,style,.new,.ico-new,.blind,.sr-only,.sound_only,.kboard-comments-count,.kboard-default-new-notify,.kboard-new-document,.file').forEach(x=>x.remove());
  return text(copy);
};
export const round5Univ2bCandidates=()=>Object.entries(routes).map(([id,r])=>({
  id,university_id:r.school,label:r.label,url:r.url,allowed_hosts:[new URL(r.url).hostname],adapter:'html',
  channels:[{id,label:r.label,category:r.category,campus:null}],
}));
function configFor(source,requireValue=need){
  const r=routes[source.id];if(!r)return null;
  requireValue(source.university_id===r.school&&source.url===r.url&&
    source.allowed_hosts.length===1&&source.allowed_hosts[0]===new URL(r.url).hostname&&
    source.channels.length===1&&source.channels[0].id===source.id,'unverified_list_route');
  return r;
}
function detailRoute(source,url,r,requireValue){
  const list=new URL(r.url),p=url.searchParams,q=list.searchParams;
  const one=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
  const id=k=>digits.test(p.get(k)??'')&&one(k,p.get(k));
  requireValue(url.origin===list.origin&&!url.hash,'bad_detail_url');
  for(const k of new Set(p.keys()))requireValue(p.getAll(k).length===1,'bad_detail_url');
  switch(r.family){
    case 'kboard':
      requireValue(decodeURIComponent(url.pathname)===decodeURIComponent(list.pathname)&&one('mod','document')&&id('uid')&&
        [...p.keys()].every(k=>['mod','uid','pageid','category1','category2'].includes(k))&&
        (!p.has('pageid')||digits.test(p.get('pageid'))),'bad_detail_url');break;
    case 'ntt':
      requireValue(url.pathname===list.pathname.replace('List.do','View.do')&&one('bbsNo',q.get('bbsNo'))&&one('key',q.get('key'))&&id('nttNo')&&
        [...p.keys()].every(k=>['bbsNo','nttNo','key','pageIndex','pageUnit','searchCtgry','searchCnd','searchKrwd','integrDeptCode'].includes(k)),'bad_detail_url');break;
    case 'employ':
      requireValue(url.pathname===list.pathname.replace('List.do','View.do')&&one('key',q.get('key'))&&/^SCE\d{12}$/.test(p.get('sceKeyId')??'')&&
        [...p.keys()].every(k=>['key','sceKeyId'].includes(k)),'bad_detail_url');break;
    case 'k2':
      requireValue(new RegExp('^/bbs/'+r.site+'/'+r.board+'/[1-9]\\d{0,19}/artclView\\.do$').test(url.pathname)&&!url.search,'bad_detail_url');break;
    default:throw new SourceError('unverified_list_route');
  }
}
export function normalizeRound5Univ2bIdentity(source,url,requireValue=need){
  if(checkCheongjuIdentity(source,url))return;
  const r=configFor(source,requireValue);if(!r||url.href===source.url)return;
  detailRoute(source,url,r,requireValue);
  // KBoard UIDs belong to the WordPress installation, not a menu URL.
  const keys={kboard:['mod','uid'],ntt:['bbsNo','nttNo'],employ:['sceKeyId'],k2:[]}[r.family];
  const params=new URLSearchParams(keys.map(k=>[k,url.searchParams.get(k)]));
  if(r.family==='kboard')url.pathname='/';
  url.search=params;url.searchParams.sort();
}
export function parseRound5Univ2bHtml(source,document,{notice,schoolURL,requireValue}){
  const r=configFor(source,requireValue);if(!r)return null;
  let table,titleIndex,dateIndex,headers;
  if(r.family==='kboard'){
    const tables=[...document.querySelectorAll('#kboard-default-list table')].filter(t=>t.querySelector('td.kboard-list-title'));
    requireValue(tables.length===1&&document.querySelectorAll('#kboard-search-form-'+r.board).length===1,'table_changed');
    table=tables[0];
  }else{
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')===r.headers.join('|'));
    requireValue(tables.length===1,'table_changed');table=tables[0];
    headers=r.headers;titleIndex=headers.indexOf('제목');dateIndex=headers.findIndex(h=>/^(등록일|작성일)$/.test(h));
  }
  const rows=[...table.querySelectorAll('tbody tr')];
  requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
  const items=[];
  for(const row of rows){
    let titleCell,dateCell;
    if(r.family==='kboard'){
      requireValue(row.querySelectorAll('td.kboard-list-title').length===1&&row.querySelectorAll('td.kboard-list-date').length===1,'table_changed');
      titleCell=row.querySelector('td.kboard-list-title');dateCell=row.querySelector('td.kboard-list-date');
    }else{
      const cells=[...row.children];
      requireValue(cells.length===headers.length&&cells.every(c=>c.localName==='td'),'table_changed');
      titleCell=cells[titleIndex];dateCell=cells[dateIndex];
    }
    const anchors=[...titleCell.querySelectorAll('a[href]')];requireValue(anchors.length===1,'missing_link');
    const a=anchors[0];requireValue(!a.querySelector('.kboard-icon-lock'),'private_notice');
    const url=schoolURL(source,a.getAttribute('href'),{stripSession:true});detailRoute(source,url,r,requireValue);
    const titleNode=r.family==='kboard'?a.querySelector('.kboard-default-cut-strings'):r.family==='k2'?a.querySelector('strong'):a;
    requireValue(titleNode,'missing_title');
    const title=clean(titleNode),date=text(dateCell);requireValue(title&&title.length<=1000,'bad_title');
    requireValue(publicationDate(date),'bad_date');
    items.push(notice(source,[source.id],title,url.href,date));
  }
  return items;
}
export function assertPublicRound5Univ2bPage(document,body){
  const first=text(document.querySelector('title'))+' '+text(document.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(first),'blocked');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(text(document.querySelector('title'))),'login_wall');
  need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr').length<3&&!document.querySelector('.kboard-title h1')),'login_wall');
  need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
  need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
}
function standaloneNotice(source,channel_ids,title,href,date){
  const u=schoolURL(source,href,{stripSession:true});const original_url=u.href;
  need(original_url.length<=2048,'bad_detail_url');normalizeRound5Univ2bIdentity(source,u);
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  need(configFor(source)&&pageUrl===source.url,'unverified_list_route');
  const document=parseHTML(body).document;assertPublicRound5Univ2bPage(document,body);
  const items=parseRound5Univ2bHtml(source,document,{notice:standaloneNotice,schoolURL,requireValue:need});
  const merged=new Map();mergeNotices(merged,items);return {items:[...merged.values()],nextUrl:null};
}
