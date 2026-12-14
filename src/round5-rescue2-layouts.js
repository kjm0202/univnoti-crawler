import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const channel=(id,label,category)=>({id,label,category,campus:null});
const make=(id,university_id,label,url,category,channels)=>({
  id,university_id,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',
  ...(channels?{group:'category',channels}: {channels:[channel(id,label,category)]})
});
const gknuChannels=[
  ['school','학교소식','일반'],['academic','학사안내','학사'],['admin','일반행정','일반'],
  ['recruit','채용정보','취업/인턴'],['scholarship','장학안내','장학'],['people','경국인','학생생활'],
  ['events','행사안내','비교과/행사'],['other','기타','기타']
].map(([key,label,category])=>channel('gknu_'+key,label,category));
const gnueContent='4a9f18ab7591d6de017597f300cd0378';
const gnueBoard='4a9f18ab7591d6de0175b12f26260e43';
const routes=[
  make('gknu_main','국립경국대학교','공지사항','https://www.gknu.ac.kr/main/board/index.do?menu_idx=26&manage_idx=1','일반',gknuChannels),
  make('gjue_lms','공주교육대학교','LMS 공지사항','https://lms.gjue.ac.kr/ilos/community/notice_list.acl','일반'),
  make('gjue_main','공주교육대학교','일반공지','https://www.gjue.ac.kr/kor/article/BBSMSTR_000000000106','일반'),
  make('gjue_academic','공주교육대학교','학사공지','https://www.gjue.ac.kr/kor/article/BBSMSTR_000000000107','학사'),
  make('gjue_scholarship','공주교육대학교','장학공지','https://www.gjue.ac.kr/kor/article/BBSMSTR_000000000108','장학'),
  make('gjue_recruit','공주교육대학교','채용공지','https://www.gjue.ac.kr/kor/article/BBSMSTR_000000000111','취업/인턴'),
  make('gnue_cec','광주교육대학교','시민교육대학 공지사항','https://cec.gnue.ac.kr/planweb/board/list.9is?contentUid='+gnueContent+'&boardUid='+gnueBoard+'&contentUid='+gnueContent,'일반'),
  make('daegu_academic','대구대학교','학사공지','https://daegu.ac.kr/article/DG159/list?pageIndex=1','학사'),
  make('daegu_events','대구대학교','교내행사공지','https://daegu.ac.kr/article/DG161/list','비교과/행사'),
  make('daegu_recruit','대구대학교','채용공고','https://daegu.ac.kr/article/DG163/list','취업/인턴'),
  make('daegu_scholarship','대구대학교','장학/취업/복지/등록','https://daegu.ac.kr/article/DG169/list','장학'),
  make('dgau_academic','대구예술대학교','학사소식','https://www.dgau.ac.kr/notice_aff','학사'),
  make('dgau_main','대구예술대학교','공지사항','https://www.dgau.ac.kr/covid_not','일반'),
  make('dgau_employment','대구예술대학교','취업정보','https://www.dgau.ac.kr/notice_job','취업/인턴'),
  make('dgau_scholarship','대구예술대학교','장학(대출)','https://www.dgau.ac.kr/notice_sch','장학'),
  make('dgau_recruit','대구예술대학교','채용공고','https://www.dgau.ac.kr/notice_rec','취업/인턴'),
];
export const round5Rescue2Candidates=()=>structuredClone(routes);
const byId=new Map(routes.map(s=>[s.id,s]));
const text=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const need=(v,code)=>{if(!v)throw new SourceError(code);return v};
const digits=/^[1-9]\d{0,19}$/;
const stripBadges='.new,.file,.blind,.sr-only,.sound_only,.ico_new,.ico_file,script,style';
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
function config(source,req=need){
  const expected=byId.get(source.id);
  if(!expected)return null;
  req(JSON.stringify(stable(source))===JSON.stringify(stable(expected)),'unverified_list_route');
  return expected;
}
function detail(source,url,req){
  const list=new URL(source.url),p=url.searchParams;
  const one=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
  const id=k=>digits.test(p.get(k)??'')&&one(k,p.get(k));
  const permitted=keys=>[...p.keys()].every(k=>keys.includes(k)&&p.getAll(k).length===1);
  req(url.origin===list.origin&&!url.hash,'bad_detail_url');
  if(source.id==='gknu_main'){
    req(url.pathname==='/main/board/view.do'&&one('menu_idx','26')&&one('manage_idx','1')&&id('board_idx')&&permitted(['menu_idx','manage_idx','board_idx']),'bad_detail_url');
  }else if(source.id==='gjue_lms'){
    req(url.pathname==='/ilos/community/notice_view_form.acl'&&id('ARTL_NUM')&&permitted(['ARTL_NUM','SCH_KEY','SCH_TARGET','SCH_VALUE','display','start'])&&['SCH_KEY','SCH_TARGET','SCH_VALUE'].every(k=>!p.has(k)||p.get(k)==='')&&['display','start'].every(k=>!p.has(k)||digits.test(p.get(k))),'bad_detail_url');
  }else if(source.id.startsWith('gjue_')){
    req(new RegExp('^'+list.pathname+'/[1-9]\\d{0,19}$').test(url.pathname)&&!url.search,'bad_detail_url');
  }else if(source.id==='gnue_cec'){
    req(url.pathname==='/planweb/board/view.9is'&&one('boardUid',gnueBoard)&&one('contentUid',gnueContent)&&one('portalBoardId','BBSMSTR_000000000677')&&/^[a-f0-9]{32}$/.test(p.get('dataUid')??'')&&id('nttId')&&permitted(['boardUid','contentUid','portalBoardId','dataUid','nttId','layoutUid'])&&(!p.has('layoutUid')||p.get('layoutUid')===''),'bad_detail_url');
  }else if(source.id.startsWith('daegu_')){
    req(new RegExp('^'+list.pathname.replace('/list','/detail/')+'[1-9]\\d{0,19}$').test(url.pathname)&&permitted(['pageIndex'])&&(!p.has('pageIndex')||digits.test(p.get('pageIndex'))),'bad_detail_url');
  }else if(source.id.startsWith('dgau_')){
    req(new RegExp('^'+list.pathname+'/[1-9]\\d{0,19}$').test(url.pathname)&&!url.search,'bad_detail_url');
  }
}
export function normalizeRound5Rescue2Identity(source,url,requireValue=need){
  if(!config(source,requireValue))return false;
  if(url.href===new URL(source.url).href){url.searchParams.sort();return true;}
  detail(source,url,requireValue);
  if(source.id==='gjue_lms')for(const k of ['SCH_KEY','SCH_TARGET','SCH_VALUE','display','start'])url.searchParams.delete(k);
  if(source.id==='daegu_academic'||source.id.startsWith('daegu_'))url.searchParams.delete('pageIndex');
  if(source.id==='gnue_cec')for(const k of ['layoutUid','contentUid'])url.searchParams.delete(k);
  url.searchParams.sort();
  return true;
}
function listTable(document,source,req){
  const selectors=source.id==='gjue_lms'?'table.bbslist':source.id==='gnue_cec'?'table.board_list':source.id.startsWith('daegu_')?'table.board_tbl_list':'table';
  const tables=[...document.querySelectorAll(selectors)].filter(t=>[...t.querySelectorAll('thead th')].some(th=>text(th)==='제목'));
  req(tables.length===1,'missing_table');
  const table=tables[0],headers=[...table.querySelectorAll('thead th')].map(text);
  const title=headers.indexOf('제목'),date=headers.findIndex(h=>/^(작성일|등록일)$/.test(h)),category=headers.indexOf('구분');
  req(title>=0&&date>=0&&(source.id!=='gknu_main'||category>=0),'table_changed');
  return {table,headers,title,date,category};
}
export function parseRound5Rescue2Html(source,document,helpers){
  const {notice,schoolURL:trustedURL,requireValue:req}=helpers;
  if(!config(source,req))return null;
  if(source.id.startsWith('gjue_')&&source.id!=='gjue_lms'){
    const list=new URL(source.url),board=list.pathname.split('/').at(-1);
    const containers=[...document.querySelectorAll('.notice_list.div_'+board+' > ul')];
    req(containers.length===1,'missing_table');
    const rows=[...containers[0].children],header=rows.shift();
    req(header?.classList.contains('thead')&&text(header.querySelector('.subject'))==='제목'&&text(header.querySelector('.date'))==='등록일','table_changed');
    req(rows.length>0&&rows.length<=200,'unexpected_count');
    return rows.map(row=>{
      req(row.localName==='li'&&row.children.length===6,'table_changed');
      const a=req(row.querySelector('p.subject > a[href="#"]'),'missing_link');
      const m=req(/^article\.view\('([1-9]\d{0,19})'\);\s*return false;$/.exec(a.getAttribute('onclick')??''),'missing_id');
      const url=trustedURL(source,list.pathname+'/'+m[1],{stripSession:true});detail(source,url,req);
      const subject=a.cloneNode(true);subject.querySelectorAll(stripBadges).forEach(n=>n.remove());
      const title=text(subject),date=text(row.querySelector('p.date'));
      req(title&&title.length<=1000&&publicationDate(date),'bad_date_or_title');
      return notice(source,[source.id],title,url.href,date);
    });
  }
  const {table,headers,title,date,category}=listTable(document,source,req);
  const rows=[...table.querySelectorAll('tbody tr')];
  req(rows.length>0&&rows.length<=200,'unexpected_count');
  return rows.map(row=>{
    const cells=[...row.children];req(cells.length===headers.length&&cells.every(c=>c.localName==='td'),'table_changed');
    const as=[...cells[title].querySelectorAll(source.id==='gjue_lms'?'a.site-link[href]':'a[href]')];
    req(as.length===1,'missing_link');
    const a=as[0];let href=a.getAttribute('href');
    let ids=[source.channels[0].id];
    if(source.id==='gknu_main'){
      const m=req(/^viewBoard\(([1-9]\d{0,19})\);?$/.exec(a.getAttribute('onclick')??''),'missing_id');
      req(href==='javascript:void(0);','bad_detail_url');
      href='/main/board/view.do?menu_idx=26&manage_idx=1&board_idx='+m[1];
      const badge=req(cells[category].querySelector('.badge'),'missing_category');
      const categoryText=text(badge);req(categoryText,'missing_category');
      ids=[(source.channels.find(c=>c.label===categoryText)??source.channels.find(c=>c.label==='기타')).id];
    }else if(source.id.startsWith('daegu_')&&href==='#none'){
      const m=req(/^goDetail\(([1-9]\d{0,19})\);?$/.exec(a.getAttribute('onclick')??''),'missing_id');
      href=new URL(source.url).pathname.replace('/list','/detail/')+m[1]+'?pageIndex=1';
    }
    const url=trustedURL(source,href,{stripSession:true});detail(source,url,req);
    const clone=a.cloneNode(true);clone.querySelectorAll(stripBadges).forEach(n=>n.remove());
    const subject=text(clone);req(subject&&subject.length<=1000,'bad_title');
    let rawDate=text(cells[date]);
    if(source.id==='gjue_lms')rawDate=req(/^(\d{4}\.\d{2}\.\d{2})\s+(?:오전|오후)\s+(?:[1-9]|1[0-2]):[0-5]\d$/.exec(rawDate),'bad_date')[1];
    req(publicationDate(rawDate),'bad_date');
    return notice(source,ids,subject,url.href,rawDate);
  });
}
export function assertPublicRound5Rescue2Page(document,body){
  const title=text(document.querySelector('title'));
  const first=title+' '+text(document.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(first),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(title),'login_wall');
  need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr').length<3),'login_wall');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
}
function standaloneNotice(source,channel_ids,title,href,date){
  const u=schoolURL(source,href,{stripSession:true}),original_url=u.href;
  need(original_url.length<=2048,'bad_detail_url');
  normalizeRound5Rescue2Identity(source,u);
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  need(config(source)&&pageUrl===source.url,'unverified_list_route');
  const document=parseHTML(body).document;assertPublicRound5Rescue2Page(document,body);
  const items=parseRound5Rescue2Html(source,document,{notice:standaloneNotice,schoolURL,requireValue:need});
  const merged=new Map();mergeNotices(merged,items);return {items:[...merged.values()],nextUrl:null};
}
