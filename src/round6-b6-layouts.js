import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const routes = {
  kcc_main: ['순복음총회신학교','공지사항','일반','https://www.kcc.ac.kr/main/sub.html?pageCode=37','kcc','www37'],
  kcc_academic: ['순복음총회신학교','학사/교무','학사','https://www.kcc.ac.kr/main/sub.html?pageCode=57','kcc','www57'],
  kcc_public: ['순복음총회신학교','일반공고','일반','https://www.kcc.ac.kr/main/sub.html?pageCode=60','kcc','www60'],
  khcu_campus: ['경희사이버대학교','학교 공지','일반','https://www.khcu.ac.kr/notice/list.do?category=CAMPUS&page=1','khcu','CAMPUS'],
  khcu_general: ['경희사이버대학교','일반 공지','일반','https://www.khcu.ac.kr/notice/list.do?category=GENERAL&page=1','khcu','GENERAL'],
  khcu_event: ['경희사이버대학교','행사 공지','비교과/행사','https://www.khcu.ac.kr/notice/list.do?category=SPECIAL&page=1','khcu','SPECIAL'],
  khcu_business: ['경희사이버대학교','취·창업 공지','취업/인턴','https://www.khcu.ac.kr/notice/list.do?category=BUSINESS&page=1','khcu','BUSINESS'],
  khcu_career: ['경희사이버대학교','채용 공지','취업/인턴','https://www.khcu.ac.kr/notice/list.do?category=CAREER&page=1','khcu','CAREER'],
  khcu_admission: ['경희사이버대학교','입학 공지사항','기타','https://www.khcu.ac.kr/ad/notice/list.do','khcu',''],
  ocu_edulife: ['한국열린사이버대학교','평생교육원 공지사항','기타','https://edulife.ocu.ac.kr/home/board/notice_list.jsp','ocu',''],
  puts_academic: ['장로회신학대학교','학사공지','학사','https://www.puts.ac.kr/www/board/list.general.asp?bd_name=jangshin_jnotice02&design=haksa_sw&m1=5&m2=2&m3=1&skin=type2','puts','jangshin_jnotice02'],
  jeiu_student: ['재능대학교','학생공지','학생생활','https://www.jeiu.ac.kr/board/list.asp?BoardID=00001','jeiu','00001'],
  jeiu_scholarship: ['재능대학교','장학지원','장학','https://www.jeiu.ac.kr/board/list.asp?BoardID=00005','jeiu','00005'],
  jeiu_general: ['재능대학교','일반공지','일반','https://www.jeiu.ac.kr/board/list.asp?BoardID=00056','jeiu','00056'],
  jeiu_recruit: ['재능대학교','채용공고','취업/인턴','https://www.jeiu.ac.kr/board/list.asp?BoardID=00057','jeiu','00057'],
  gch_career: ['경북보건대학교','취창업지원센터 채용정보','취업/인턴','https://career.gch.ac.kr/board/selectboardList.json','gch','161'],
};
export const round6B6Routes = Object.freeze(routes);
const gchBoard = 'https://career.gch.ac.kr/board/list.do?board_type=B&view=L&idx=161&subMenuId=82&menuId=80';
function candidate(id, c) {
  const [university_id,label,category,url,kind] = c;
  return {id,university_id,label,url,allowed_hosts:[new URL(url).hostname],
    adapter:kind==='gch'?'json':'html',
    ...(kind==='gch'?{board_url:gchBoard,request:{method:'POST',encoding:'form',fields:{idx:'161',page:'1',length:'10'}}}:{}),
    channels:[{id,label,category,campus:null}]};
}
export function round6B6Candidates(){return Object.entries(routes).map(([id,c])=>candidate(id,c));}
const need = (v, code) => { if (!v) throw new SourceError(code); return v; };
const norm = value => typeof value==='string' ? value.replace(/\s+/g,' ').trim() : '';
const text = node => norm(node?.textContent);
const idPattern = /^[1-9]\d{0,19}$/;
function config(source, check=need) {
  const c=routes[source.id]; if(!c)return null;
  check(isDeepStrictEqual(source,candidate(source.id,c)),'unverified_list_route');
  return c;
}
function detailRoute(source,url,c,check=need) {
  const list=new URL(source.url),p=url.searchParams;
  check(url.origin===list.origin&&!url.hash&&!url.username&&!url.password,'bad_detail_url');
  const keys=allowed=>check([...p.keys()].every(k=>allowed.includes(k)&&p.getAll(k).length===1),'bad_detail_url');
  const eq=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
  const id=k=>p.getAll(k).length===1&&idPattern.test(p.get(k)??'');
  let stable;
  switch(c[4]){
    case 'kcc':
      keys(['Mode','boardID','num']);check(url.pathname==='/main/sub.html'&&eq('Mode','view')&&eq('boardID',c[5])&&id('num'),'bad_detail_url');stable=['Mode','boardID','num'];break;
    case 'khcu':
      keys(['seq','category','page','condition','keyword']);check(url.pathname===list.pathname.replace(/list\.do$/,'detail.do')&&id('seq')&&(c[5]?eq('category',c[5]):!p.has('category')),'bad_detail_url');stable=['seq'];break;
    case 'ocu':
      keys(['n_id']);check(url.pathname==='/home/board/notice_view.jsp'&&id('n_id'),'bad_detail_url');stable=['n_id'];break;
    case 'puts':
      keys(['seq','skin','design','m1','m2','m3','bd_name','schBy','schKey','cate','page','pagesize']);check(url.pathname==='/www/board/view.general.asp'&&id('seq')&&eq('bd_name',c[5])&&eq('skin','type2')&&eq('design','haksa_sw')&&eq('m1','5')&&eq('m2','2')&&eq('m3','1'),'bad_detail_url');stable=['bd_name','seq'];break;
    case 'jeiu':
      keys(['sn','page','search','SearchString','BoardID']);check(url.pathname==='/board/view.asp'&&id('sn')&&eq('BoardID',c[5]),'bad_detail_url');stable=['BoardID','sn'];break;
    case 'gch':
      keys(['board_type','view','idx','sidx','subMenuId','menuId']);check(url.pathname==='/board/view.do'&&eq('board_type','B')&&eq('view','L')&&eq('idx',c[5])&&id('sidx')&&eq('subMenuId','82')&&eq('menuId','80'),'bad_detail_url');stable=['idx','sidx'];break;
    default: throw new SourceError('unverified_list_route');
  }
  return stable;
}
export function normalizeRound6B6Identity(source,url,check=need){
  const c=config(source,check);if(!c||url.href===source.url)return;
  const stable=detailRoute(source,url,c,check);
  url.search=new URLSearchParams(stable.map(k=>[k,url.searchParams.get(k)]));
  url.searchParams.sort();
}
function unique(node,sel,check){
  const arr=[...node.querySelectorAll(sel)];return check(arr.length===1&&arr[0],'table_changed');
}
function clean(node,kind){
  const copy=node.cloneNode(true);
  const selectors=kind==='khcu'?'span.ico,span.icoNewPost':kind==='puts'?'span.grp,img.new':'img,.new,.icon_new';
  copy.querySelectorAll(selectors).forEach(x=>x.remove());return text(copy);
}
function rowSet(document,c){
  switch(c[4]){
    case 'kcc':return [...document.querySelectorAll('tr')].filter(n=>n.children.length===5&&n.children[1]?.classList.contains('AB_tdLeft'));
    case 'khcu':return [...document.querySelectorAll('tr:has(td.col04)')];
    case 'ocu':return [...document.querySelectorAll('tr')].filter(n=>n.children.length===6&&n.children[2].querySelector('a'));
    case 'puts':return [...document.querySelectorAll('tr:has(td.c2)')];
    case 'jeiu':return [...document.querySelectorAll('tr:has(td.writeday)')];
    default: return [];
  }
}
export function assertPublicRound6B6Page(document,body){
  const visible=text(document.body).slice(0,3000),heading=text(document.querySelector('title'));
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|Default Block|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(heading+' '+visible),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(heading),'login_wall');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(!document.querySelector('iframe[src*="captcha"],#cf-challenge-running,form[action*="challenge"],.g-recaptcha'),'blocked');
  need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
  const rowCount=document.querySelectorAll('tr').length;
  need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&rowCount<3),'netfunnel_gate');
  need(!(/(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\()\s*['"][^'"]*(?:\/sso\/|\/auth\.|\/login)/i.test(body)&&rowCount<3),'login_wall');
}
export function parseRound6B6Html(source,document,{notice,schoolURL,requireValue:check}){
  const c=config(source,check);if(!c||c[4]==='gch')return null;
  const rows=rowSet(document,c);check(rows.length>0&&rows.length<=200,'unexpected_count');
  const items=[];
  for(const row of rows){
    let a,rawDate,name,href;
    switch(c[4]){
      case 'kcc':{
        a=unique(row.children[1],'a[onclick*="permitCheck"]',check);
        // The observed public branch has only the beforeview action and a numeric
        // article identifier; all four authorization/extra arguments are empty.
        const m=check(/^anyboard\.permitCheck\('beforeview',\s*'([1-9]\d{0,19})',\s*'',\s*'',\s*'',\s*''\);$/.exec(a.getAttribute('onclick')??''),'private_or_changed_article');
        name=norm(a.getAttribute('title')); rawDate=text(row.children[3]);href='/main/sub.html?Mode=view&boardID='+c[5]+'&num='+m[1];break;
      }
      case 'khcu':
        a=unique(row,'td.col02 a',check);name=clean(unique(a,'p.txt06',check),'khcu');rawDate=text(unique(row,'td.col04',check));href=a.getAttribute('href');break;
      case 'ocu':{
        a=unique(row.children[2],'a',check);const m=check(/^javascript:executor\.goView\(([1-9]\d{0,19})\)$/.exec(a.getAttribute('href')??''),'bad_detail_url');
        name=clean(a,'ocu');rawDate=text(row.children[3]);href='notice_view.jsp?n_id='+m[1];break;
      }
      case 'puts':
        a=unique(row,'td.c2 .tit a',check);name=clean(a,'puts');rawDate=text(unique(row,'td.c2 span.date',check));href=a.getAttribute('href');break;
      case 'jeiu':
        a=unique(row,'td.title a',check);href=a.getAttribute('href');
        // Individual restricted posts expose only this alert handler. Never
        // infer their article IDs or follow the handler. Public siblings remain usable.
        if(href==='#'&&a.getAttribute('onclick')==='ShowAlertAndGoBack();')continue;
        name=clean(a,'jeiu');rawDate=text(unique(row,'td.writeday',check));break;
    }
    check(name&&name.length<=1000,'bad_title');
    const date=check(publicationDate(rawDate),'bad_date'),url=schoolURL(source,href,{stripSession:true});
    detailRoute(source,url,c,check);items.push(notice(source,[source.id],name,url.href,date));
  }
  check(items.length>0,'unexpected_count');return items;
}
export function parseRound6B6Json(source,data,{notice,requireValue:check}){
  const c=config(source,check);if(!c||c[4]!=='gch')return null;
  check(data&&data.success===true&&Array.isArray(data.data)&&data.data.length>0&&data.data.length<=10,'unexpected_count');
  return data.data.map(item=>{
    check(item&&Number.isSafeInteger(item.idx)&&item.idx>0&&item.board_IDX===161&&item.board_TYPE==='Y'&&item.board_MODE==='01','unexpected_board');
    const name=norm(item.title),date=check(publicationDate(item.credate),'bad_date');
    check(name&&name.length<=1000,'bad_title');
    const url=new URL('/board/view.do?board_type=B&view=L&idx=161&sidx='+item.idx+'&subMenuId=82&menuId=80',source.url);
    detailRoute(source,url,c,check);return notice(source,[source.id],name,url.href,date);
  });
}
function standaloneNotice(source,channel_ids,name,href,date){
  const url=schoolURL(source,href,{stripSession:true}),original_url=url.href;
  normalizeRound6B6Identity(source,url);
  return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title:name,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  const c=config(source);need(c&&pageUrl===source.url,'unverified_list_route');
  const helpers={notice:standaloneNotice,schoolURL,requireValue:need};
  let items;
  if(c[4]==='gch'){let data;try{data=JSON.parse(body)}catch{throw new SourceError('bad_json');}items=parseRound6B6Json(source,data,helpers);}
  else{const document=parseHTML(body).document;assertPublicRound6B6Page(document,body);items=parseRound6B6Html(source,document,helpers);}
  const merged=new Map();mergeNotices(merged,items);return {items:[...merged.values()],nextUrl:null};
}

