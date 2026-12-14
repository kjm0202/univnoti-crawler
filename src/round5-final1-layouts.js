import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const text = n => n?.textContent.replace(/\s+/g,' ').trim() ?? '';
const need = (v, code) => { if (!v) throw new SourceError(code); return v; };
const idPattern = /^[1-9]\d{0,19}$/;
const routes = {
  cbnu_oia_outgoing: ['충북대학교','국제교류본부 파견 프로그램 공지','국제교류','https://oia.cbnu.ac.kr/home/sub.do?menukey=7777','oia'],
  cbnu_admission: ['충북대학교','입학 통합공지','기타','https://ipsi.cbnu.ac.kr/kor/bbs/BBSMSTR_000000000051/lst.do','cbnuipsi'],
  hy_admission: ['한양대학교','입학처 공지','기타','https://go.hanyang.ac.kr/web/notice/notice_list.do','hy'],
  hy_erica_admission: ['한양대학교(ERICA)','입학처 통합공지','기타','https://goerica.hanyang.ac.kr/admission/html/counsel/all_notice.asp','erica'],
  hy_erica_dorm_a: ['한양대학교(ERICA)','창의·인재관 공지','기숙사','https://hydorm.hanyang.ac.kr/service/board/notice/a/all/index.do','hydorm'],
  hy_erica_dorm_b: ['한양대학교(ERICA)','행복관 공지','기숙사','https://hydorm.hanyang.ac.kr/service/board/notice/b/all/index.do','hydorm'],
  chosun_dorm: ['조선대학교','생활관 공지','기숙사','https://dorm.chosun.ac.kr/dorm/2532/subview.do','k2'],
  honam_dorm: ['호남대학교','생활관 공지','기숙사','https://dorm.honam.ac.kr/Notice','honam'],
  howon_main: ['호원대학교','공지사항','일반','https://www.howon.ac.kr/web/_community/?code=H001','howon'],
  kbtus_main: ['한국침례신학대학교','일반공지','일반','https://www.kbtus.ac.kr/kor/CMS/Board/Board.do?mCode=MN190','cms','73'],
  kbtus_scholarship: ['한국침례신학대학교','장학공지사항','장학','https://www.kbtus.ac.kr/kor/CMS/Board/Board.do?mCode=MN170','cms','71'],
  cue_admission: ['진주교육대학교','입학 공지사항','기타','https://www.cue.ac.kr/enter/CMS/Board/Board.do?mCode=MN098','cms','43'],
};
export const round5Final1Routes = Object.freeze(routes);
export function round5Final1Candidates(){
  return Object.entries(routes).map(([id,[university_id,label,category,url]])=>({
    id,university_id,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',
    channels:[{id,label,category,campus:null}],
  }));
}
function config(source, requireValue=need){
 const c=routes[source.id];if(!c)return null;
 requireValue(source.university_id===c[0]&&source.url===c[3]&&source.adapter==='html'&&source.allowed_hosts.length===1&&source.allowed_hosts[0]===new URL(c[3]).hostname&&source.channels.length===1&&source.channels[0].id===source.id,'unverified_list_route');
 return c;
}
function route(source,url,c,check=need){
 const l=new URL(c[3]),p=url.searchParams,q=l.searchParams;
 check(url.origin===l.origin&&!url.hash,'bad_detail_url');
 const eq=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
 const id=k=>p.getAll(k).length===1&&idPattern.test(p.get(k)??'');
 const keys=(allowed)=>check([...p.keys()].every(k=>allowed.includes(k)&&p.getAll(k).length===1),'bad_detail_url');
 let stable;
 switch(c[4]){
 case 'oia':
  keys(['menukey','mode','dsn','page']);check(url.pathname===l.pathname&&eq('menukey',q.get('menukey'))&&eq('mode','view')&&p.getAll('dsn').length===1&&/^\d{9,13}-\d{1,10}-\d{1,10}$/.test(p.get('dsn')),'bad_detail_url');stable=['menukey','mode','dsn'];break;
 case 'cbnuipsi':
  keys([]);check(/^\/kor\/BBSMSTR_000000000051\/[1-9]\d{0,19}\/view\.do$/.test(url.pathname),'bad_detail_url');stable=[];break;
 case 'hy':
  keys(['bn','m_type','nPage','f','s']);check(url.pathname==='/web/notice/notice_view.do'&&id('bn')&&(!p.has('m_type')||/^(?:|SUSI|JEONGSI|JEOEGUK|PYEONIP|COMMON)$/.test(p.get('m_type'))),'bad_detail_url');stable=['bn'];break;
 case 'erica':
  keys(['idx']);check(url.pathname==='/admission/html/counsel/all_notice_view.asp'&&id('idx'),'bad_detail_url');stable=['idx'];break;
 case 'hydorm':
  keys(['bdSeq','searchValue','page','page2','count']);check(url.pathname===l.pathname.replace(/index\.do$/,'view.do')&&id('bdSeq'),'bad_detail_url');stable=['bdSeq'];break;
 case 'k2':
  keys([]);check(/^\/bbs\/dorm\/753\/[1-9]\d{0,19}\/artclView\.do$/.test(url.pathname),'bad_detail_url');stable=[];break;
 case 'honam':

  keys([]);check(new RegExp('^'+l.pathname+'/[1-9]\\d*/read/[1-9]\\d{0,19}$').test(url.pathname),'bad_detail_url');stable=[];break;
 case 'howon':
  keys(['page','num','code','start','menu_div']);check(url.pathname==='/web/_community/index.html'&&eq('page','View')&&(eq('code',q.get('code'))||(source.id==='howon_main'&&eq('code','H023')))&&id('num'),'bad_detail_url');stable=['page','code','num'];break;
 case 'cms':
  keys(['mCode','mode','mgr_seq','board_seq','page','searchKeyword','searchType']);check(url.pathname===l.pathname&&eq('mCode',q.get('mCode'))&&eq('mode','view')&&eq('mgr_seq',c[5])&&id('board_seq'),'bad_detail_url');stable=['mCode','mode','mgr_seq','board_seq'];break;
 default: throw new SourceError('unverified_list_route');
 }
 return stable;
}
export function normalizeRound5Final1Identity(source,url,requireValue=need){
 const c=config(source,requireValue);if(!c||url.href===source.url)return;
 const stable=route(source,url,c,requireValue);
 url.search=new URLSearchParams(stable.map(k=>[k,url.searchParams.get(k)]));
 url.searchParams.sort();
 // A page index is embedded in Honam list-derived links; it is not an article ID.
 if(c[4]==='honam')url.pathname=url.pathname.replace(/\/\d+\/read\//,'/1/read/');
}
function title(n){
 const clone=n.cloneNode(true);
 clone.querySelectorAll('img,.new,.js_secret,.icon_new,.icon-new,.blind,.sr-only,.hidden,.badge,.new_icon').forEach(x=>x.remove());
 return text(clone);
}
function rowLayout(c){
 switch(c[4]){
 case 'oia':return ['tr:has(td.b_date)','td.b_title a','td.b_date'];
 case 'cbnuipsi':return ['li:has(div.ntt_sj.left)','div.ntt_sj a','p.frst_register_nm'];
 case 'hy':return ['.board-listgroup li','.board-info-title strong','span.date'];
 case 'erica':return ['.board_row:has(.table_date)','.table_title a','.table_date'];
 case 'hydorm':return ['tr:has(a[onclick^="return self.view("])','a[onclick^="return self.view("]','td:nth-child(6)'];
 case 'k2':return ['tr:has(td.td-date)','td.td-subject a','td.td-date'];
 case 'honam':return ['tr:has(td.date)','td.title a','td.date'];
 case 'howon':return ['tr:has(td.b_date)','td:nth-child(2) a','td.b_date'];
 case 'cms':return ['tr:has(td.date)','td.subject a','td.date'];
 default:throw new SourceError('unverified_list_route');
 }
}
function unique(node,sel,check){
 const a=[...node.querySelectorAll(sel)];return check(a.length===1&&a[0],'table_changed');
}
function detailLink(source,c,row,a,check){
 let href=a.getAttribute('href')??'';
 const onclick=a.getAttribute('onclick')??'';
 switch(c[4]){
 case 'cbnuipsi':{
  check(a.classList.contains('no_secret'),'private_article');
  const m=check(/^bbsMstrView\('([1-9]\d{0,19})'\);\s*return false;$/.exec(onclick),'bad_detail_url');
  return '/kor/BBSMSTR_000000000051/'+m[1]+'/view.do';
 }
 case 'hy':{
  const m=check(/^js_encode_view\('(notice_view\.do\?bn=[1-9]\d{0,19}&m_type=[A-Z]*&nPage=\d+)'\);$/.exec(row.getAttribute('onclick')??''),'bad_detail_url');return m[1];
 }
 case 'erica':{
  const m=check(/^viewData\('([1-9]\d{0,19})'\);\s*return false;$/.exec(onclick),'bad_detail_url');return 'all_notice_view.asp?idx='+m[1];
 }
 case 'hydorm':{
  const m=check(/^return self\.view\('([1-9]\d{0,19})'\);$/.exec(onclick),'bad_detail_url');return 'view.do?bdSeq='+m[1];
 }
 case 'cms':
  if(href.startsWith('javascript:')){
   const m=check(/^javascript:URL_encode\("(\?mCode=MN\d+&mode=view&mgr_seq=\d+&board_seq=[1-9]\d{0,19})"\);$/.exec(href),'bad_detail_url');href=m[1];
  }
  break;
 }
 return href;
}
export function parseRound5Final1Html(source,document,{notice,schoolURL,requireValue:check}){
 const c=config(source,check);if(!c)return null;
 const [rowsel,titlesel,datesel]=rowLayout(c);
 const rows=[...document.querySelectorAll(rowsel)];check(rows.length>0&&rows.length<=200,'unexpected_count');
 const items=[];
 for(const row of rows){
  if(c[4]==='howon'&&!row.querySelector(titlesel)&&/^(작성일|등록일|날짜)$/.test(text(row.querySelector(datesel))))continue;
  const a=unique(row,titlesel,check);
  const dateNodes=[...row.querySelectorAll(datesel)];
   check(dateNodes.length===1,'table_changed');
  const rawDate=text(dateNodes.at(-1)).replace(/^등록일\s*:\s*/,'');
  const date=check(publicationDate(rawDate),'bad_date');
  const href=detailLink(source,c,row,a,check);
  const url=schoolURL(source,href,{stripSession:true});route(source,url,c,check);
  const name=title(c[4]==='k2'?unique(a,'strong',check):a);check(name&&name.length<=1000,'bad_title');
  items.push(notice(source,[source.id],name,url.href,date));
 }
 check(items.length>0,'unexpected_count');return items;
}
export function assertPublicRound5Final1Page(document,body){
 const heading=text(document.querySelector('title'));
 const visible=text(document.body).slice(0,4000);
 need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(heading+' '+visible),'blocked');
 need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
 need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(heading),'login_wall');
 // CBNU lists include an unused secret-post form; only explicitly public anchors are accepted.
 need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr,li:has(div.ntt_sj.left)').length<3),'login_wall');
 need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
 need(!(/(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\()\s*['"][^'"]*(?:\/sso\/|\/auth\.|\/login)/i.test(body)&&document.querySelectorAll('tr,li:has(div.ntt_sj.left)').length<3),'login_wall');
 need(!document.querySelector('iframe[src*="captcha"],#cf-challenge-running,form[action*="challenge"],.g-recaptcha'),'blocked');
 need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
}
function standaloneNotice(source,channel_ids,name,href,date){
 const url=schoolURL(source,href,{stripSession:true}),original_url=url.href;
 normalizeRound5Final1Identity(source,url);
 return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title:name,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
 need(config(source)&&pageUrl===source.url,'unverified_list_route');
 const document=parseHTML(body).document;
 assertPublicRound5Final1Page(document,body);
 const items=parseRound5Final1Html(source,document,{notice:standaloneNotice,schoolURL,requireValue:need});
 const merged=new Map();mergeNotices(merged,items);
 return {items:[...merged.values()],nextUrl:null};
}
