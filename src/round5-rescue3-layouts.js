import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const route = (school,label,category,url,family,extra={})=>({school,label,category,url,family,...extra});
export const round5Rescue3Routes = Object.freeze({
  dgist_recruit: route('대구경북과학기술원','채용공지','취업/인턴','https://www.dgist.ac.kr/bbs/BBSMSTR_000000000252/list.do','dgist'),
  dgist_main: route('대구경북과학기술원','일반공지','일반','https://www.dgist.ac.kr/bbs/BBSMSTR_000000000066/list.do','dgist'),
  dgist_english: route('대구경북과학기술원','Notice (영문)','일반','https://www.dgist.ac.kr/bbs/BBSMSTR_000000000184/list.do','dgist'),
  nsu_iacf: route('남서울대학교','산학협력단 일반공지','일반','https://iacf.nsu.ac.kr/iacf/community/announcement.do','nsu_iacf'),
  nsu_main: route('남서울대학교','공지사항','일반','https://www.namseoul.net/submenu.do?menuurl=RnNfVbLHUGrJz9kJgEyRDQ%3d%3d&categoryid=0','nsu_main'),
  kiu_main: route('경일대학교','일반공지','일반','https://www.kiu.ac.kr/pages/sub.htm?nav_code=kiu1540189651','kiu',{code:'www_noticeevent'}),
  kiu_academic: route('경일대학교','학사공지','학사','https://www.kiu.ac.kr/pages/sub.htm?nav_code=kiu1540189656','kiu',{code:'www_studnotice'}),
  kiu_scholarship: route('경일대학교','장학/학자금','장학','https://www.kiu.ac.kr/pages/sub.htm?nav_code=kiu1540189661','kiu',{code:'scholarship'}),
  kiu_career: route('경일대학교','취업지원 공지사항','취업/인턴','https://www.kiu.ac.kr/~job/pages/sub.htm?nav_code=job1770614041','kiu',{code:'notice'}),
  kornu_admission: route('나사렛대학교','입학 공지사항','기타','https://ipsi.kornu.ac.kr/ipsi/3158/subview.do','k2'),
  kornu_continuing: route('나사렛대학교','평생교육원 공지사항','기타','https://ce.kornu.ac.kr/fro_end/html/dep_05/5100.php','kornu_ce'),
  dsu_main: route('동신대학교','공지사항','일반','https://www.dsu.ac.kr/kr/index.php?pCode=notiuniv','dsu'),
  dsu_career: route('동신대학교','취업 공지사항','취업/인턴','https://job.dsu.ac.kr/job/index.php?pCode=je_notice','dsu'),
  dsu_admission: route('동신대학교','입학 공지사항','기타','https://ipsi.dsu.ac.kr/ipsi/index.php?pCode=notice','dsu'),
  dsu_dormitory: route('동신대학교','기숙사 공지사항','기숙사','https://mirae.dsu.ac.kr/mirae/index.php?pCode=board','dsu'),
});
export const round5Rescue3Candidates = () => Object.entries(round5Rescue3Routes).map(([id,r])=>({
  id,university_id:r.school,label:r.label,url:r.url,allowed_hosts:[new URL(r.url).hostname],adapter:'html',
  channels:[{id,label:r.label,category:r.category,campus:null}],
}));
const need=(v,code)=>{if(!v)throw new SourceError(code);return v};
const text=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const digits=/^[1-9]\d{0,19}$/;
const dateHeader=/^(등록일|작성일|작성일자|등록일자|게시일|날짜|Date Posted)$/;
function config(source,check=need) {
  const r=round5Rescue3Routes[source.id];if(!r)return null;
  check(source.url===r.url&&source.university_id===r.school&&source.channels.length===1&&source.channels[0].id===source.id&&source.allowed_hosts.length===1&&source.allowed_hosts[0]===new URL(r.url).hostname,'unverified_list_route');
  return r;
}
function kiuData(url,r,check) {
  const raw=url.searchParams.get('mv_data')??'';
  const m=/^([A-Za-z0-9+/]+={0,2})\|\|$/.exec(raw);
  check(m,'bad_detail_url');
  const decoded=Buffer.from(m[1],'base64');
  check(decoded.toString('base64')===m[1],'bad_detail_url');
  const p=new URLSearchParams(decoded.toString('utf8'));
  for(const k of new Set(p.keys()))check(p.getAll(k).length===1,'bad_detail_url');
  check(digits.test(p.get('idx')??'')&&p.get('nav_code')===new URL(r.url).searchParams.get('nav_code')&&p.get('table')==='cs_bbs_data'&&/^[a-zA-Z0-9_]+$/.test(p.get('code')??'')&&(!r.code||p.get('code')===r.code),'bad_detail_url');
  check([...p.keys()].every(k=>['idx','startPage','listNo','table','nav_code','code','search_item','search_order','order_list','list_scale','view_level','view_cate','view_cate2'].includes(k)),'bad_detail_url');
  return p;
}
function detail(source,url,r,check) {
  const list=new URL(r.url),p=url.searchParams,q=list.searchParams;
  const one=(k,v)=>p.getAll(k).length===1&&p.get(k)===v;
  const id=k=>digits.test(p.get(k)??'')&&p.getAll(k).length===1;
  check(url.origin===list.origin&&!url.hash,'bad_detail_url');
  for(const k of new Set(p.keys()))check(p.getAll(k).length===1,'bad_detail_url');
  switch(r.family){
    case 'dgist':
      check(url.pathname===list.pathname.replace('/list.do','/view.do')&&p.size===1&&/^[A-Za-z0-9_-]{5,80}$/.test(p.get('nttId')??''),'bad_detail_url');break;
    case 'nsu_iacf':
      check(url.pathname===list.pathname&&one('mode','view')&&id('articleNo')&&[...p.keys()].every(k=>['mode','articleNo','article.offset','articleLimit'].includes(k)),'bad_detail_url');break;
    case 'nsu_main':
      check(url.pathname==='/detail.do'&&one('menuurl',q.get('menuurl'))&&id('board_seq')&&one('categoryid',q.get('categoryid'))&&[...p.keys()].every(k=>['menuurl','board_seq','pageNo','categoryid'].includes(k)),'bad_detail_url');break;
    case 'kiu':
      check(url.pathname===list.pathname&&one('mode','view')&&p.size===2,'bad_detail_url');kiuData(url,r,check);break;
    case 'k2':
      check(/^\/bbs\/ipsi\/896\/[1-9]\d{0,19}\/artclView\.do$/.test(url.pathname)&&!url.search,'bad_detail_url');break;
    case 'kornu_ce':
      check(url.pathname===list.pathname&&one('bbsid','site5000')&&one('pagekind','c')&&id('bbs_idx')&&[...p.keys()].every(k=>['pagetype','bbs_idx','pageno','pagekind','bbsid','cafeid','ref_code','keyword','keyfield','category','qstr','gopage'].includes(k)),'bad_detail_url');break;
    case 'dsu':
      check(url.pathname===list.pathname&&one('pCode',q.get('pCode'))&&one('mode','view')&&id('idx')&&[...p.keys()].every(k=>['pCode','mode','idx','pg','CgCode','pCode2','searchKeyword','searchType'].includes(k)),'bad_detail_url');break;
    default: throw new SourceError('unverified_list_route');
  }
}
export function normalizeRound5Rescue3Identity(source,url,requireValue=need) {
  const r=config(source,requireValue);if(!r||url.href===source.url)return;
  detail(source,url,r,requireValue);
  if(r.family==='kiu'){
    const p=kiuData(url,r,requireValue);
    // Preserve a syntactically valid article URL but remove pagination/search
    // fields from the canonical key only; original_url retains school link.
    const canonical=new URLSearchParams(['idx','table','nav_code','code'].map(k=>[k,p.get(k)]));
    url.searchParams.set('mv_data',Buffer.from(canonical.toString()).toString('base64')+'||');
  } else {
    const keys={dgist:['nttId'],nsu_iacf:['mode','articleNo'],nsu_main:['menuurl','board_seq','categoryid'],k2:[],kornu_ce:['bbsid','bbs_idx','pagekind'],dsu:['pCode','mode','idx']}[r.family];
    url.search=new URLSearchParams(keys.map(k=>[k,url.searchParams.get(k)]));
  }
  url.searchParams.sort();
}
const cleanTitle=n=>{
  const c=n.cloneNode(true);
  c.querySelectorAll('.new,.m-file,.blind,.sr-only,.sound_only,.file,.icon-new,.icon_new,script,style,img').forEach(x=>x.remove());
  return text(c);
};
function rowNotice(source,r,raw,title,date,{notice,schoolURL,requireValue}) {
  requireValue(raw&&title&&title.length<=1000&&publicationDate(date),'bad_row');
  const u=schoolURL(source,raw,{stripSession:true});
  detail(source,u,r,requireValue);
  return notice(source,[source.id],title,u.href,date);
}
export function parseRound5Rescue3Html(source,document,helpers) {
  const {requireValue}=helpers,r=config(source,requireValue);
  if(!r)return null;
  if(r.family==='nsu_main'){
    const containers=[...document.querySelectorAll('.bl_board > .bl_board_body')];
    requireValue(containers.length===1,'missing_table');
    const form=document.querySelector('form#frm'),q=new URL(r.url).searchParams;
    requireValue(form?.getAttribute('method')?.toLowerCase()==='get'&&form.getAttribute('action')==='/detail.do'&&form.querySelector('input[name=menuurl]')?.getAttribute('value')===q.get('menuurl')&&form.querySelector('input[name=categoryid]')?.getAttribute('value')===q.get('categoryid'),'table_changed');
    const rows=[...containers[0].querySelectorAll('.bl_board_unit')],items=[];
    requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
    for(const row of rows){
      const a=row.querySelector('a.bl_board_subject'),date=text(row.querySelector('.bl_board_date .el_datetime_date'));
      requireValue(a&&publicationDate(date),'bad_row');
      const href=a.getAttribute('href')??'';
      // Old direct links go to a legacy board; private and unknown routes are
      // not used to fabricate school-hosted articles.
      if(/^javascript:openUrl\('https:\/\/nsu\.ac\.kr\/\?m1=page_board_detail%25&menu_id=\d+%25&board_content_id=\d+%25','\d+',\s*'\d+'\);?$/.test(href))continue;
      const m=/^javascript:pop_pass_open\('([1-9]\d{0,19})','([NY])'\);?$/.exec(href);
      requireValue(m,'bad_detail_url');if(m[2]==='Y')continue;
      const url=new URL('/detail.do',source.url);
      url.search=new URLSearchParams({menuurl:q.get('menuurl'),board_seq:m[1],pageNo:'1',categoryid:q.get('categoryid')});
      items.push(rowNotice(source,r,url.href,cleanTitle(a.querySelector('.hp_ellipsis')||a),date,helpers));
    }
    requireValue(items.length>0,'unexpected_count');return items;
  }
  const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].some(h=>/^(제목|Title)$/.test(text(h))));
  requireValue(tables.length===1,'missing_table');
  const table=tables[0],headers=[...table.querySelectorAll('thead th')].map(text);
  const ti=headers.findIndex(x=>/^(제목|Title)$/.test(x)),di=headers.findIndex(x=>dateHeader.test(x));
  requireValue(ti>=0&&di>=0&&headers.filter(x=>dateHeader.test(x)).length===1,'table_changed');
  // The legacy continuing-education board closes tbody after the first
  // pinned row; its remaining data rows are direct table children.
  const rows=r.family==='kornu_ce'
    ? [...table.querySelectorAll('tr')].filter(row=>row.parentElement===table||(row.parentElement.localName==='tbody'&&row.parentElement.parentElement===table))
    : [...table.querySelectorAll('tbody tr')],items=[];
  requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
  for(const row of rows){
    const cells=[...row.children];
    requireValue(cells.length===headers.length&&cells.every(c=>c.localName==='td'),'table_changed');
    let raw,title;
    if(r.family==='dgist'){
      const button=cells[ti].querySelector('button.link[onclick]'),m=/^\s*fn_search_detail\(\s*['"]([A-Za-z0-9_-]{5,80})['"]\s*\)\s*;?(?:\s*return false;?)?$/.exec(button?.getAttribute('onclick')??'');
      requireValue(m&&button.querySelector('strong.bbs-subject-txt'),'missing_link');
      const u=new URL(source.url);u.pathname=u.pathname.replace('/list.do','/view.do');u.searchParams.set('nttId',m[1]);
      raw=u.href;title=cleanTitle(button.querySelector('strong.bbs-subject-txt'));
    }else{
      const links=[...cells[ti].querySelectorAll('a[href]')];
      requireValue(links.length===1,'missing_link');
      const a=links[0];raw=a.getAttribute('href');title=cleanTitle(r.family==='k2'?(a.querySelector('strong')||a):a);
    }
    items.push(rowNotice(source,r,raw,title,text(cells[di]),helpers));
  }
  requireValue(items.length>0,'unexpected_count');return items;
}
export function assertPublicRound5Rescue3Page(document,body) {
  const title=text(document.querySelector('title')),visible=text(document.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(title+' '+visible),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(title),'login_wall');
  need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr,.bl_board_unit').length<3),'login_wall');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
  need(!(/(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\()\s*['"][^'"]*(?:\/sso\/|\/auth\.|\/login)/i.test(body)&&document.querySelectorAll('tr,.bl_board_unit').length<3),'login_wall');
}
function standaloneNotice(source,channel_ids,title,href,date) {
  const u=schoolURL(source,href,{stripSession:true}),original_url=u.href;
  need(original_url.length<=2048,'bad_detail_url');
  normalizeRound5Rescue3Identity(source,u);
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  need(config(source)&&pageUrl===source.url,'unverified_list_route');
  const document=parseHTML(body).document;assertPublicRound5Rescue3Page(document,body);
  const map=new Map();mergeNotices(map,parseRound5Rescue3Html(source,document,{notice:standaloneNotice,schoolURL,requireValue:need}));
  return {items:[...map.values()],nextUrl:null};
}

