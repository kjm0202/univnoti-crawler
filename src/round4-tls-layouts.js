// Round 4: public, exact-route TLS boards. Never execute inline page scripts.
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices, paginationKey, parsePage } from './parser.js';

const definitions = new Map();
const category = (id,label,category) => ({id,label,category,campus:null});
function add(id, school, label, url, kind, options={}) {
  const {channels, ...route}=options;
  const source={id,university_id:school,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',
    ...(channels ? {group:'category',channels}: {channels:[category(id,label,route.category??'일반')]})};
  definitions.set(id,{source,kind,...route});
}
const kmu='https://www.kmu.ac.kr/uni/main/page.jsp?mnu_uid=';
for(const [id,label,menu,detail,cat] of [
  ['kmu_academic','학사공지','144','144','학사'],
  ['kmu_scholarship','장학공지','145','145','장학'],
  ['kmu_job','취업공지','3445','3445','취업/인턴'],
  ['kmu_foundation_minutes','학교법인 이사회 회의록','4630','4646','기타'],
  ['kmu_foundation_notice','학교법인 공지사항','4632','4632','기타'],
]) add(id,'계명대학교',label,kmu+menu+'&','kmu',{menu,detail,category:cat});

for(const [id,label,file,cat] of [
  ['daeshin_general','일반공지','01.php','일반'],
  ['daeshin_academic','학사공지','01_2.php','학사'],
  ['daeshin_job','채용·취업','03.php','취업/인턴'],
]) add(id,'대신대학교',label,'https://www.daeshin.ac.kr/html/05_community/'+file,'daeshin',{category:cat});

add('duh_news','동아보건대학교','동아뉴스','https://www.duh.ac.kr/main/bbs.htm?code=_1&b_no=10&m_no=100','duh');

const ysc='https://www.ysc.ac.kr/kor/CMS/Board/Board.do?mCode=';
add('ysc_main','용인예술과학대학교','통합 공지사항',ysc+'MN133','ysc',{
  menu:'MN133',manager:'6',skip:['학사','장학'],
  channels:[
    category('ysc_other','기타','기타'),category('ysc_general','일반','일반'),
    category('ysc_job','취업','취업/인턴'),category('ysc_admissions','입시','기타'),
    category('ysc_promotion','학교홍보','일반'),category('ysc_health','보건','학생생활'),
    category('ysc_startup','창업교육센터','비교과/행사'),category('ysc_activity','비교과','비교과/행사'),
    category('ysc_kmooc','k-mooc','비교과/행사'),category('ysc_external','교외 소식','비교과/행사'),
  ]
});
for(const [id,label,menu,manager,cat,only] of [
  ['ysc_academic','학사공지','MN099','6','학사','학사'],
  ['ysc_scholarship','장학공지','MN164','6','장학','장학'],
  ['ysc_center','게시판 (MN202)','MN202','69','기타'],
  ['ysc_innovation','혁신지원사업단 공지','MN368','373','비교과/행사'],
  ['ysc_parking','캠퍼스 주차 공지','MN453','543','학생생활'],
]) add(id,'용인예술과학대학교',label,ysc+menu,'ysc',{menu,manager,category:cat,only});
add('ysc_news','용인예술과학대학교','학교소식',ysc+'MN438','ysc_gallery',{menu:'MN438'});

add('cs_main','창신대학교','대학소식','https://www.cs.ac.kr/board/board_community1','cs',{channels:[
  category('cs_other','기타','기타'),category('cs_general','공지','일반'),
  category('cs_academic','학사','학사'),category('cs_scholarship','장학','장학'),
  category('cs_recruit','모집','비교과/행사'),category('cs_event','행사','비교과/행사'),
  category('cs_hire','초빙','취업/인턴'),
]});

add('ch_main','춘해보건대학교','통합공지','https://ch.ac.kr/board/board.php?DEPTH=2&TREE_NO=16087&site_id=main','ch');

const pohang='https://www.pohang.ac.kr/main/board/index.do?nav_code=';
add('pohang_dorm','포항대학교','학생생활관 공지사항',pohang+'mai1758229342&code=tbErUc9SJLbZ','pohang',{
  nav:'mai1758229342',board:'tbErUc9SJLbZ',category:'기숙사'});
add('pohang_main','포항대학교','공지사항',pohang+'mai1758229380&code=F82RuJaOjG6','pohang',{
  nav:'mai1758229380',board:'F82RuJaOjG6',channels:[
    category('pohang_other','기타','기타'),category('pohang_general','공지','일반'),
    category('pohang_academic','학사','학사'),category('pohang_scholarship','장학/학자금','장학'),
    category('pohang_event','행사','비교과/행사'),
  ]});

for(const [id,label,number,cat] of [
  ['ktc_general','교내소식','005','일반'],['ktc_academic','학사공지','007','학사'],
  ['ktc_scholarship','장학공지','008','장학'],['ktc_dorm','기숙사 공지사항','003','기숙사'],
  ['ktc_job','채용정보','006','취업/인턴'],['ktc_library','도서관소식','009','학생생활'],
  ['ktc_staff','교직원채용','010','취업/인턴'],['ktc_bid','구매·입찰','011','기타'],
  ['ktc_budget','예·결산공고','012','기타'],['ktc_counsel','성상담소 공지사항','027','학생생활'],
]) add(id,'한국관광대학교',label,'https://www.ktc.ac.kr/board/board'+number,'ktc',{number,category:cat});

for(const [id,label,board,cat] of [
  ['sogang_eng_general','공과대학 일반공지','notice','일반'],
  ['sogang_eng_academic','공과대학 학사공지','academic','학사'],
]) add(id,'서강대학교',label,'https://eng.sogang.ac.kr/board/'+board,'sogang_eng',{board,category:cat});
add('sogang_business','서강대학교','경영대학 공지','https://new-cms.sogang.ac.kr/bbs/sbs/649/artclList.do','sogang_business');
add('hs_academic','한신대학교','학사공지','https://www.hs.ac.kr/kor/4956/subview.do','hs',{category:'학사',board:'274'});

// Official history: https://www.kmu.ac.kr/uni/main/page.jsp?mnu_uid=3245&
// 1954-03-20: authorization of the four-year higher education institution.
export const reviewedDatesRound4Tls = new Map([...definitions].filter(([,v])=>v.kind==='kmu')
  .map(([id,{source}])=>[id,{school:source.university_id,host:'www.kmu.ac.kr',path:'/uni/main/page.jsp',from:1954}]));
const numeric = value => /^[1-9]\d{0,19}$/.test(value??'');
const one = (url,key,value) => url.searchParams.getAll(key).length===1 &&
  (value===undefined || url.searchParams.get(key)===value);
const exactKeys = (url,keys) => [...url.searchParams.keys()].every(k=>keys.includes(k)&&one(url,k)) &&
  keys.every(k=>one(url,k));
function yearDate(source, raw, requireValue) {
  if(!reviewedDatesRound4Tls.has(source.id)) {
    requireValue(/^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?$/.test(raw),'missing_full_year_date');
    return raw;
  }
  if(/^\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?$/.test(raw)) return raw;
  const m=requireValue(/^(\d{2})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(raw),'bad_date');
  const through=new Date(Date.now()+9*3600000).getUTCFullYear()+1;
  const candidates=[];
  for(let century=19;century<=Math.floor(through/100);century++){
    const year=century*100+Number(m[1]);
    if(year>=1954&&year<=through)candidates.push(year);
  }
  requireValue(candidates.length===1,'ambiguous_short_date');
  return candidates[0]+'-'+m[2]+'-'+m[3];
}
function clean(node,text,remove='img,script,style,.new,.blind,.sr-only') {
  const clone=node.cloneNode(true);clone.querySelectorAll(remove).forEach(n=>n.remove());return text(clone);
}
function rowSet(document,selector,rows,requireValue) {
  const roots=document.querySelectorAll(selector);
  requireValue(roots.length===1,'table_changed');
  const list=[...roots[0].querySelectorAll(rows)];
  requireValue(list.length>0&&list.length<=200,'unexpected_count');
  return list;
}
function channel(source, label, requireValue) {
  if(!source.group) return [source.channels[0].id];
  requireValue(label,'missing_category');
  return [requireValue(source.channels.find(c=>c.label===label)??source.channels.find(c=>c.label==='기타'),'missing_category').id];
}
function detailUrl(source, href, schoolURL, requireValue) {
  const url=schoolURL(source,href,{stripSession:true});
  requireValue(url.origin===new URL(source.url).origin&&!url.hash,'bad_detail_url');
  return url;
}
function sameDescriptor(source,expected,requireValue) {
  requireValue(source.university_id===expected.university_id&&source.url===expected.url&&
    source.adapter==='html'&&!source.request&&!source.pagination&&
    source.allowed_hosts.length===1&&source.allowed_hosts[0]===expected.allowed_hosts[0]&&
    source.group===expected.group&&source.channels.length===expected.channels.length&&
    expected.channels.every(c=>source.channels.some(x=>x.id===c.id&&x.label===c.label&&x.category===c.category&&x.campus===null)),
    'unverified_list_route');
}
const kmuKeys=['pageNo','pagePrvNxt','pageRef','pageOrder','cmd','parm_bod_uid','srchVoteType','srchEnable','srchBgpUid','srchKeyword','srchSDate','srchColumn','srchEDate','mnu_uid'];
function chFields(url,requireValue) {
  const raw=url.searchParams.get('data')??'';
  requireValue(raw.length<=1500&&/^[A-Za-z0-9+/]+={0,2}\|\|$/.test(raw),'bad_detail_url');
  const b64=raw.slice(0,-2),bytes=Buffer.from(b64,'base64');
  requireValue(bytes.toString('base64')===b64,'bad_detail_url');
  const fields=new URLSearchParams(bytes.toString('utf8'));
  const keys=['site_id','pagecnt','idx','letter_no','offset','Boardkey','Sub_No','DBTable'];
  requireValue([...fields.keys()].length===keys.length&&keys.every(k=>fields.getAll(k).length===1)&&
    fields.get('site_id')==='main'&&fields.get('Boardkey')==='2610'&&fields.get('DBTable')==='bbs_main'&&
    // The inner letter_no is the list's paging anchor, not the selected row.
    numeric(fields.get('letter_no'))&&numeric(fields.get('idx'))&&
    ['pagecnt','offset','Sub_No'].every(k=>/^\d{1,10}$/.test(fields.get(k)??'')),'bad_detail_url');
}
export function normalizeRound4TlsIdentity(source,url,requireValue) {
  const route=definitions.get(source.id);
  if(!route||url.origin!==new URL(route.source.url).origin)return;
  if(route.kind==='kmu'&&url.pathname==='/uni/main/page.jsp'&&one(url,'cmd','2')&&numeric(url.searchParams.get('parm_bod_uid'))){
    for(const k of [...url.searchParams.keys()])if(!['cmd','parm_bod_uid','mnu_uid'].includes(k))url.searchParams.delete(k);
  }
  if(route.kind==='duh'&&url.pathname==='/main/bbs.htm'&&numeric(url.searchParams.get('id'))){
    for(const k of [...url.searchParams.keys()])if(!['id','code','b_no','m_no'].includes(k))url.searchParams.delete(k);
  }
  if(route.kind==='ch'&&url.pathname==='/board/board.php'&&one(url,'bbs','see')&&numeric(url.searchParams.get('letter_no'))){
    chFields(url,requireValue);url.searchParams.delete('data');
  }
  if(route.kind==='hs'&&url.pathname.startsWith('/bbs/kor/'+route.board+'/')&&one(url,'layout','unknown'))url.searchParams.delete('layout');
}

export function parseRound4TlsHtml(source, document, {notice,schoolURL,text,requireValue}) {
  const route=definitions.get(source.id);
  if(!route)return null;
  sameDescriptor(source,route.source,requireValue);
  const list=new URL(source.url);
  const {kind}=route;
  let rows,anchorSelector,dateSelector,titleSelector;
  if(kind==='kmu'){rows=rowSet(document,'.list_st table.board_st','tbody tr',requireValue);anchorSelector='td.subject a';dateSelector='td.date';}
  if(kind==='daeshin'){
    rows=rowSet(document,'table.board','tr',requireValue).filter(r=>!r.querySelector('th')&&text(r.querySelector('td.Title'))!=='제목');
    anchorSelector='td.Title a';dateSelector='td.Date';
  }
  if(kind==='duh'){rows=rowSet(document,'.bbs_div table.table1','tbody tr',requireValue);anchorSelector='td.align_left a';titleSelector='td.align_left a > span';dateSelector='td:nth-child(4)';}
  if(kind==='ysc'){rows=rowSet(document,'.board-list-wrap table.board-list-table','tbody tr',requireValue);anchorSelector='td.subject a';dateSelector='td.date';}
  if(kind==='ysc_gallery'){rows=rowSet(document,'ul.photo-list','li',requireValue);anchorSelector='a';titleSelector='p.stitle';dateSelector='span.date';}
  if(kind==='cs'){rows=rowSet(document,'form#fboardlist table.table','tbody tr',requireValue);anchorSelector='td.col3 a';dateSelector='td.col5';}
  if(kind==='ch'){rows=rowSet(document,'.board-list01 table','tbody tr',requireValue);anchorSelector='td.title a';titleSelector='span.title-wrapper';dateSelector='td.date';}
  if(kind==='pohang'){
    const form=requireValue(document.querySelector('form#board'),'unverified_detail_route');
    requireValue(form.getAttribute('action')==='index.do'&&form.getAttribute('method')?.toLowerCase()==='get'&&
      form.querySelector('input[name="nav_code"]')?.getAttribute('value')===route.nav&&
      form.querySelector('input[name="code"]')?.getAttribute('value')===route.board,'unverified_detail_route');
    rows=rowSet(document,'.board-list table','tbody tr',requireValue);anchorSelector='td.subject a';titleSelector='td.subject a > span';dateSelector='td:nth-last-child(2)';
  }
  if(kind==='ktc'){rows=rowSet(document,'.table-notice table.table','tbody tr',requireValue);anchorSelector='td:nth-child(2) a';dateSelector='td:nth-child(4)';}
  if(kind==='sogang_eng'){rows=rowSet(document,'ul.blist','li.brow:not(.brow-head)',requireValue);anchorSelector='a.c-title';titleSelector='a.c-title > span';dateSelector='.c-date';}
  if(kind==='sogang_business'){rows=rowSet(document,'.boardWrap table.board-table','tbody tr',requireValue);anchorSelector='td.td-title a';titleSelector='td.td-title a strong';dateSelector='td.td-date';}
  if(kind==='hs'){rows=rowSet(document,'table.artclTable','tbody tr',requireValue);anchorSelector='td._artclTdTitle a.artclLinkView';titleSelector='td._artclTdTitle a strong';dateSelector='td._artclTdRdate';}
  return rows.flatMap(row=>{
    requireValue(!row.querySelector('img[alt*="비밀"],img[alt*="잠금"],.secret,.lock'),'private_notice');
    const anchors=row.querySelectorAll(anchorSelector);
    requireValue(anchors.length===1,'missing_link');
    const a=anchors[0];
    let label=source.group? (kind==='cs'?text(a.querySelector('.label-default')):
      kind==='pohang'?text(row.querySelector('td.category')):
      text(row.querySelector('span.cate')).replace(/^\[|\]$/g,'')) : '';
    if(kind==='ysc'&&route.only){
      requireValue(text(row.querySelector('span.cate')).replace(/^\[|\]$/g,'')===route.only,'bad_category');
    }
    // The dedicated academic/scholarship lists expose more than the pinned
    // aggregate rows. Each article belongs to just one source/channel.
    if(route.skip?.includes(label))return [];
    let href=a.getAttribute('href');
    if(kind==='pohang'){
      const m=requireValue(/^viewBoard\(([1-9]\d{0,19})\);?$/.exec(a.getAttribute('onclick')??''),'bad_detail_url');
      requireValue(href==='javascript:void(0);'||href==='javascript:void(0)','bad_detail_url');
      href='/main/board/view.do?nav_code='+route.nav+'&code='+route.board+'&idx='+m[1];
    }
    const url=detailUrl(source,href,schoolURL,requireValue),q=url.searchParams;
    if(kind==='kmu'){
      requireValue(url.pathname===list.pathname&&exactKeys(url,kmuKeys)&&one(url,'cmd','2')&&one(url,'mnu_uid',route.detail)&&
        numeric(q.get('parm_bod_uid'))&&['pageNo','pagePrvNxt','pageRef','pageOrder'].every(k=>/^\d{1,20}$/.test(q.get(k)??''))&&
        ['srchKeyword','srchSDate','srchColumn','srchEDate'].every(k=>q.get(k)==='')&&
        q.get('srchVoteType')==='-1'&&q.get('srchEnable')==='1'&&q.get('srchBgpUid')==='-1','bad_detail_url');
    }
    if(kind==='daeshin')requireValue(url.pathname===list.pathname&&exactKeys(url,['AT','b_id'])&&one(url,'AT','V')&&/^\d{16}$/.test(q.get('b_id')??''),'bad_detail_url');
    if(kind==='duh')requireValue(url.pathname===list.pathname&&exactKeys(url,['id','code','start','field','s_que','category','b_no','m_no','s_no'])&&numeric(q.get('id'))&&
      one(url,'code','_1')&&one(url,'b_no','10')&&one(url,'m_no','100')&&/^\d{1,8}$/.test(q.get('start')??'')&&one(url,'field','title')&&['s_que','category','s_no'].every(k=>q.get(k)===''),'bad_detail_url');
    if(kind==='ysc'||kind==='ysc_gallery')requireValue(url.pathname===list.pathname&&one(url,'mCode',route.menu)&&one(url,'mode','view')&&numeric(q.get('board_seq'))&&
      (kind==='ysc'?exactKeys(url,['mCode','mode','mgr_seq','board_seq'])&&one(url,'mgr_seq',route.manager):exactKeys(url,['mCode','mode','board_seq'])),'bad_detail_url');
    if(kind==='cs')requireValue(/^\/post\/[1-9]\d{0,19}$/.test(url.pathname)&&!url.search,'bad_detail_url');
    if(kind==='ch'){
      requireValue(url.pathname===list.pathname&&exactKeys(url,['site_id','TREE_NO','DEPTH','bbs','letter_no','data'])&&
        one(url,'site_id','main')&&one(url,'TREE_NO','16087')&&one(url,'DEPTH','2')&&one(url,'bbs','see')&&numeric(q.get('letter_no')),'bad_detail_url');
      chFields(url,requireValue);
    }
    if(kind==='pohang')requireValue(url.pathname==='/main/board/view.do'&&exactKeys(url,['nav_code','code','idx'])&&one(url,'nav_code',route.nav)&&one(url,'code',route.board)&&numeric(q.get('idx')),'bad_detail_url');
    if(kind==='ktc')requireValue(new RegExp('^/board/view/'+(route.number==='027'?'202203211436':'202108170'+route.number)+'/[1-9]\\d{0,19}$').test(url.pathname)&&!url.search,'bad_detail_url');
    if(kind==='sogang_eng')requireValue(new RegExp('^/board/'+route.board+'/[1-9]\\d{0,19}$').test(url.pathname)&&!url.search,'bad_detail_url');
    if(kind==='sogang_business')requireValue(/^\/bbs\/sbs\/649\/[1-9]\d{0,19}\/artclView\.do$/.test(url.pathname)&&!url.search,'bad_detail_url');
    if(kind==='hs'){
      requireValue(new RegExp('^/bbs/kor/'+route.board+'/[1-9]\\d{0,19}/artclView\\.do$').test(url.pathname)&&
        (!url.search||exactKeys(url,['layout'])&&one(url,'layout','unknown')),'bad_detail_url');
      url.searchParams.delete('layout');
    }
    const titleNode=titleSelector?requireValue(row.querySelector(titleSelector),'missing_title'):a;
    let title=kind==='cs'?a.getAttribute('title')?.trim():clean(titleNode,text,kind==='ch'?'img,script,style,.mobile-icon-notice,.board-right-icon-wrapper,.mobile-info':undefined);
    requireValue(title,'missing_title');
    const date=yearDate(source,text(requireValue(row.querySelector(dateSelector),'missing_date')),requireValue);
    return [notice(source,channel(source,label,requireValue),title,url.href,date)];
  });
}

// Standalone helper for Wave 4 live verification before parser.js integration.
// The canonical-key rules mirror the production notice() helper, so integration
// may call this layout and identity normalizer using the shared helpers.
const requireValue=(value,code)=>{if(!value)throw new SourceError(code);return value};
const text=node=>node?.textContent.replace(/\s+/g,' ').trim()??'';
function standaloneNotice(source,channel_ids,rawTitle,href,date){
  const url=schoolURL(source,href,{stripSession:true});
  requireValue(url.href.length<=2048,'bad_detail_url');
  const original_url=url.href;
  url.hash='';
  normalizeRound4TlsIdentity(source,url,requireValue);
  for(const key of [...url.searchParams.keys()])if(paginationKey.test(key)||/^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(key))url.searchParams.delete(key);
  url.searchParams.sort();
  const canonical_key=createHash('sha256').update(url.href).digest('hex');
  const title=rawTitle?.replace(/\s+/g,' ').trim();
  requireValue(title&&title.length<=1000,'bad_title');
  const published_at=requireValue(publicationDate(date),'missing_date');
  return {canonical_key,title,original_url,published_at,channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  if(!definitions.has(source.id))return parsePage(source,body,pageUrl);
  try{
    requireValue(pageUrl===source.url,'unverified_list_route');
    requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)),'blocked');
    const {document}=parseHTML(body);
    requireValue(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&
      /\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
    const items=parseRound4TlsHtml(source,document,{notice:standaloneNotice,schoolURL,text,requireValue});
    requireValue(items.length>0&&items.length<=200,'unexpected_count');
    const unique=new Map();mergeNotices(unique,items);
    return {items:[...unique.values()],nextUrl:null};
  }catch(e){if(e instanceof SourceError)throw e;throw new SourceError('invalid_list')}
}
export const round4TlsDrafts=[...definitions.values()].map(v=>v.source);
