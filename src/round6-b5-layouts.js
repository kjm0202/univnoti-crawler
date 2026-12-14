import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const requireValue = (value, code) => { if (!value) throw new SourceError(code); return value; };
const text = node => node?.textContent.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim() ?? '';
const numeric = /^[1-9]\d{0,19}$/;
const routes = {
  konkuk_academic: ['건국대학교','학사공지','학사','https://www.konkuk.ac.kr/konkuk/2238/subview.do','konkuk','234'],
  konkuk_scholarship: ['건국대학교','장학공지','장학','https://www.konkuk.ac.kr/konkuk/2239/subview.do','konkuk','235'],
  konkuk_international: ['건국대학교','국제공지','국제교류','https://www.konkuk.ac.kr/konkuk/2241/subview.do','konkuk','237'],
  konkuk_student: ['건국대학교','학생공지','학생생활','https://www.konkuk.ac.kr/konkuk/2242/subview.do','konkuk','238'],
  konkuk_general: ['건국대학교','일반공지','일반','https://www.konkuk.ac.kr/konkuk/2244/subview.do','konkuk','240'],
  konkuk_recruit: ['건국대학교','채용공지','취업/인턴','https://www.konkuk.ac.kr/konkuk/19564/subview.do','konkuk','243'],
  nambu_general: ['남부대학교','일반공지','일반','https://nambu.ac.kr/board/NAMBU_BOARD_0003/boardList.do?menuCd=KR006006001','nambu','NAMBU_BOARD_0003'],
  nambu_academic: ['남부대학교','학사공지','학사','https://nambu.ac.kr/board/NAMBU_BOARD_0002/boardList.do?menuCd=KR006006002','nambu','NAMBU_BOARD_0002'],
  nambu_scholarship: ['남부대학교','장학/학자금','장학','https://nambu.ac.kr/board/NAMBU_BOARD_0016/boardList.do?menuCd=KR006006004','nambu','NAMBU_BOARD_0016'],
  kentech_general: ['한국에너지공과대학교','본교 Notice','일반','https://www.kentech.ac.kr/submenu.do?categoryid=202&menuurl=jqT3e4f8LlSqyw5r7LOGhQ%3D%3D','kentech','202'],
  kentech_graduate: ['한국에너지공과대학교','대학원 공지사항','일반','https://gs.kentech.ac.kr/notice/','kentechgs'],
  kentech_admission: ['한국에너지공과대학교','학부 입학 공지사항','기타','https://kentech.ac.kr/submenu.do?categoryid=236&lang=kor&menuurl=x7xcHqeaRzHQf0KIDM1QYg%3D%3D&siteName=ipsi','kentechipsi','236'],
  sunmoon_general: ['선문대학교','일반공지','일반','https://lily.sunmoon.ac.kr/page2/story/notice.aspx?ca=001','sunmoon','001'],
  sunmoon_academic: ['선문대학교','학사공지','학사','https://lily.sunmoon.ac.kr/page2/story/notice.aspx?ca=002','sunmoon','002'],
  sunmoon_scholarship: ['선문대학교','장학공지','장학','https://lily.sunmoon.ac.kr/page2/story/notice.aspx?ca=003','sunmoon','003'],
  sunmoon_employment: ['선문대학교','취업공지','취업/인턴','https://lily.sunmoon.ac.kr/page2/story/notice.aspx?ca=004','sunmoon','004'],
  sunmoon_graduate: ['선문대학교','대학원 공지사항','일반','https://graduate.sunmoon.ac.kr/graduate/na/ntt/selectNttList.do?mi=46007&bbsId=5249','sunmoongs','5249'],
  induk_academic: ['인덕대학교','학사공지','학사','https://www.induk.ac.kr/KR/ajaxf/frBoardSvc/bbsViewList.do?MENU_ID=1560&SITE_NO=2&BOARD_SEQ=43&pageNo=1','induk','43','1560'],
  induk_scholarship: ['인덕대학교','장학공지','장학','https://www.induk.ac.kr/KR/ajaxf/frBoardSvc/bbsViewList.do?MENU_ID=1570&SITE_NO=2&BOARD_SEQ=44&pageNo=1','induk','44','1570'],
  induk_general: ['인덕대학교','일반공지','일반','https://www.induk.ac.kr/KR/ajaxf/frBoardSvc/bbsViewList.do?MENU_ID=4740&SITE_NO=2&BOARD_SEQ=45&pageNo=1','induk','45','4740'],
  induk_employment: ['인덕대학교','채용정보','취업/인턴','https://www.induk.ac.kr/KR/ajaxf/frBoardSvc/bbsViewList.do?MENU_ID=470&SITE_NO=2&BOARD_SEQ=36&pageNo=1','induk','36','470'],
  hanyeong_admission: ['한영대학교','입학 공지사항','기타','https://www.hanyeong.ac.kr/Module/Board/Board_List.aspx?bno=1&mc=29','hanyeong','1','29'],
};
export const round6B5Routes = Object.freeze(routes);
export function round6B5Candidates() {
  return Object.entries(routes).map(([id,[university_id,label,category,url,kind,,menu]]) => ({
    id, university_id, label, url, allowed_hosts:[new URL(url).hostname],
    adapter:kind==='induk'?'json':'html',
    ...(kind==='induk'?{board_url:'https://www.induk.ac.kr/KR/cms/frCmnCon/index.do?MENU_ID='+menu}:{}),
    channels:[{id,label,category,campus:null}],
  }));
}
function config(source, check=requireValue) {
  const c=routes[source.id];
  if (!c) return null;
  const expected=round6B5Candidates().find(s=>s.id===source.id);
  check(source.university_id===expected.university_id&&source.url===expected.url&&source.adapter===expected.adapter&&
    source.allowed_hosts.length===1&&source.allowed_hosts[0]===expected.allowed_hosts[0]&&
    source.channels.length===1&&source.channels[0].id===source.id&&
    (expected.board_url===undefined||source.board_url===expected.board_url),'unverified_list_route');
  return c;
}
function detail(source,url,c,check=requireValue) {
  const list=new URL(c[3]),p=url.searchParams,q=list.searchParams;
  check(url.origin===list.origin&&!url.username&&!url.password&&!url.hash,'bad_detail_url');
  const eq=(key,value)=>p.getAll(key).length===1&&p.get(key)===value;
  const num=key=>p.getAll(key).length===1&&numeric.test(p.get(key)??'');
  const keys=allowed=>check([...p.keys()].every(k=>allowed.includes(k)&&p.getAll(k).length===1),'bad_detail_url');
  let stable=[];
  switch(c[4]) {
    case 'konkuk':
      keys([]);check(new RegExp('^/bbs/konkuk/'+c[5]+'/[1-9]\\d{0,19}/artclView\\.do$').test(url.pathname),'bad_detail_url');break;
    case 'nambu':
      keys(['menuCd','bdId','boardId']);
      check(url.pathname===list.pathname.replace('boardList.do','boardView.do')&&eq('menuCd',q.get('menuCd'))&&eq('boardId',c[5])&&
        p.getAll('bdId').length===1&&/^BD_\d{17}$/.test(p.get('bdId')),'bad_detail_url');stable=['menuCd','bdId','boardId'];break;
    case 'kentech':case 'kentechipsi':
      stable=['board_seq','categoryid','menuurl',...(c[4]==='kentechipsi'?['lang','siteName']:[])];
      keys(stable);
      check(url.pathname==='/detail.do'&&num('board_seq')&&eq('categoryid',c[5])&&eq('menuurl',q.get('menuurl'))&&
        (c[4]!=='kentechipsi'||eq('lang','kor')&&eq('siteName','ipsi')),'bad_detail_url');break;
    case 'kentechgs':
      keys(['bd','page','searchOption','searchItem']);
      check(/^\/notice\/view\/[1-9]\d{0,19}$/.test(url.pathname)&&eq('bd','notice')&&num('page')&&eq('searchOption','')&&eq('searchItem',''),'bad_detail_url');stable=['bd'];break;
    case 'sunmoon':
      keys(['no','cp','ca']);check(url.pathname==='/page2/story/notice_view.aspx'&&num('no')&&num('cp')&&eq('ca',c[5]),'bad_detail_url');
      // A campus-wide article id identifies the same article even when a menu changes.
      stable=['no'];break;
    case 'sunmoongs':
      keys(['mi','bbsId','nttSn']);check(url.pathname==='/graduate/na/ntt/selectNttInfo.do'&&eq('mi',q.get('mi'))&&eq('bbsId',c[5])&&num('nttSn'),'bad_detail_url');stable=['bbsId','nttSn'];break;
    case 'induk':
      keys(['MENU_ID','CONTENTS_NO','SITE_NO','BOARD_SEQ','BBS_SEQ','pageNo']);
      check(url.pathname==='/KR/cms/frBoardCon/boardView.do'&&eq('MENU_ID',c[6])&&eq('CONTENTS_NO','1')&&eq('SITE_NO','2')&&eq('BOARD_SEQ',c[5])&&num('BBS_SEQ')&&num('pageNo'),'bad_detail_url');
      stable=['SITE_NO','BOARD_SEQ','BBS_SEQ'];break;
    case 'hanyeong':
      keys(['bno','no','ca1','ca2','sg','sk','bk','PageNo','RowNum','VIEW','mc']);
      check(url.pathname==='/Module/Board/Board_View.aspx'&&eq('bno',c[5])&&eq('mc',c[6])&&num('no')&&num('PageNo')&&num('RowNum')&&
        eq('ca1','0')&&eq('ca2','0')&&eq('sg','SC3')&&eq('sk','')&&eq('bk','')&&eq('VIEW','N'),'bad_detail_url');
      stable=['bno','no'];break;
    default: throw new SourceError('unverified_list_route');
  }
  return stable;
}
export function isRound6B5JsonSource(source) {
  if (routes[source.id]?.[4] !== 'induk') return false;
  try { return config(source)?.[4] === 'induk'; } catch { return false; }
}
export function normalizeRound6B5Identity(source,url,check=requireValue) {
  const c=config(source,check);
  if(!c||url.href===source.url)return;
  const stable=detail(source,url,c,check);
  url.search=new URLSearchParams(stable.map(k=>[k,url.searchParams.get(k)]));
  url.searchParams.sort();
}
const layout={
  konkuk:['tr:has(td.td-date)','td.td-subject a','td.td-date','strong'],
  nambu:['tr:has(td.date)','td.subnamelist_content a','td.date'],
  kentech:['tr:has(td.td-date)','td.td-subject a','td.td-date'],
  kentechipsi:['tr:has(td.date)','td.title a','td.date'],
  kentechgs:['tr:has(td.alignLeft)','td.alignLeft a','td:nth-child(3)','strong.cutText'],
  sunmoon:['tr:has(td.alignL)','td.alignL a','td:nth-child(5)'],
  sunmoongs:['tr:has(td.bbs_tit)','td.bbs_tit a.nttInfoBtn','td:nth-child(5)'],
  hanyeong:['tr:has(td.title a)','td.title a','td:nth-child(4)'],
};
function unique(node,sel,check){const a=[...node.querySelectorAll(sel)];return check(a.length===1&&a[0],'table_changed');}
function cleanTitle(n,kind) {
  const copy=n.cloneNode(true);
  copy.querySelectorAll(kind==='nambu'?'span,img,i':kind==='kentechipsi'?'img,.new,.blind,.sr-only': 'img,.new,.blind,.sr-only,.icon_new,.icon-new,.pcNone').forEach(x=>x.remove());
  return text(copy);
}
function link(source,c,a,check) {
  const l=new URL(c[3]),p=l.searchParams,href=a.getAttribute('href')??'',onclick=a.getAttribute('onclick')??'';
  const query=(path,fields)=>path+'?'+new URLSearchParams(fields).toString();
  switch(c[4]) {
    case 'nambu': {
      const m=check(/^javascript:goBdView\('(BD_\d{17})',\s*'0',\s*'',\s*'(?:N)?'\);$/.exec(href),'private_or_changed_article');
      return query(l.pathname.replace('boardList.do','boardView.do'),{menuCd:p.get('menuCd'),bdId:m[1],boardId:c[5]});
    }
    case 'kentech':case 'kentechipsi':{
      const m=check(/^pop_pass_open\('([1-9]\d{0,19})','N',\s*\d+\);$/.exec(onclick),'private_or_changed_article');
      return query('/detail.do',{board_seq:m[1],categoryid:c[5],...(c[4]==='kentechipsi'?{lang:'kor'}:{}),menuurl:p.get('menuurl'),...(c[4]==='kentechipsi'?{siteName:'ipsi'}:{})});
    }
    case 'kentechgs': {
      const m=check(/^javascript:movePageView\(([1-9]\d{0,19})\);$/.exec(href),'bad_detail_url');
      return '/notice/view/'+m[1]+'?bd=notice&page=1&searchOption=&searchItem=';
    }
    case 'sunmoongs': {
      const id=a.getAttribute('data-id');
      check(numeric.test(id??'')&&href==='javascript:;','bad_detail_url');
      return query('/graduate/na/ntt/selectNttInfo.do',{mi:p.get('mi'),bbsId:c[5],nttSn:id});
    }
    case 'hanyeong': {
      const m=check(/^javascript:document\.location\.href='(Board_View\.aspx\?[^']+)';$/.exec(href),'private_or_changed_article');
      return m[1];
    }
    default:return href;
  }
}
export function parseRound6B5Html(source,document,{notice,schoolURL,requireValue:check}) {
  const c=config(source,check);
  if(!c||c[4]==='induk')return null;
  const [rs,ts,ds,inner]=layout[c[4]],rows=[...document.querySelectorAll(rs)];
  check(rows.length>0&&rows.length<=200,'unexpected_count');
  const items=[];
  for(const row of rows) {
    const a=unique(row,ts,check),date=check(publicationDate(text(unique(row,ds,check))),'bad_date');
    const name=cleanTitle(inner?unique(a,inner,check):a,c[4]);
    check(name&&name.length<=1000,'bad_title');
    const url=schoolURL(source,link(source,c,a,check),{stripSession:true});
    detail(source,url,c,check);
    items.push(notice(source,[source.id],name,url.href,date));
  }
  return items;
}
export function parseRound6B5Json(source,data,{notice,schoolURL,requireValue:check}) {
  const c=config(source,check);if(!c||c[4]!=='induk')return null;
  const rows=data?.data?.list;
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=200,'unexpected_count');
  const items=[];
  for(const row of rows) {
    check(row&&String(row.BOARD_SEQ)===c[5]&&String(row.SITE_NO)==='2'&&numeric.test(String(row.BBS_SEQ))&&
      row.SECRET_YN==='N'&&row.USE_YN==='Y'&&row.LINK_URL_YN!=='Y','private_or_changed_article');
    check(typeof row.SUBJECT==='string','bad_title');
    const name=text(parseHTML('<html><body>'+row.SUBJECT+'</body></html>').document.body);
    check(name&&name.length<=1000,'bad_title');
    const date=check(publicationDate(row.WRITE_DATE||row.WRITE_DT),'bad_date');
    const url=schoolURL(source,'/KR/cms/frBoardCon/boardView.do?'+new URLSearchParams({MENU_ID:c[6],CONTENTS_NO:'1',SITE_NO:'2',BOARD_SEQ:c[5],BBS_SEQ:String(row.BBS_SEQ),pageNo:'1'}));
    detail(source,url,c,check);
    items.push(notice(source,[source.id],name,url.href,date));
  }
  return items;
}
export function assertPublicRound6B5Page(document,body) {
  const heading=text(document.querySelector('title')),visible=text(document.body).slice(0,4000);
  requireValue(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(heading+' '+visible),'blocked');
  requireValue(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(heading),'login_wall');
  requireValue(!document.querySelector('iframe[src*="captcha"],#cf-challenge-running,form[action*="challenge"],.g-recaptcha'),'blocked');
  requireValue(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
  requireValue(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  requireValue(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
}
function standaloneNotice(source,channel_ids,title,href,date) {
  const url=schoolURL(source,href,{stripSession:true}),original_url=url.href;
  normalizeRound6B5Identity(source,url);
  return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  const c=config(source);requireValue(c&&pageUrl===source.url,'unverified_list_route');
  const helpers={notice:standaloneNotice,schoolURL,requireValue};
  let items;
  if(c[4]==='induk')items=parseRound6B5Json(source,JSON.parse(body),helpers);
  else {const {document}=parseHTML(body);assertPublicRound6B5Page(document,body);items=parseRound6B5Html(source,document,helpers);}
  const merged=new Map();mergeNotices(merged,items);
  return {items:[...merged.values()],nextUrl:null};
}
