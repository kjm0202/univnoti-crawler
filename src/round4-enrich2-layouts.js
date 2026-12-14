// Reviewed sibling board routes. No shared parser or catalog mutation.
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, parsePage, schoolURL, publicationDate, paginationKey, mergeNotices } from './parser.js';

const digit = /^\d{1,20}$/;
const layouts = new Map();
const add = (prefix, school, host, family, entries) => {
  for (const [suffix, label, category, path, extra] of entries) {
    const id = prefix + '_' + suffix;
    const url = 'https://' + host + path;
    layouts.set(id, { family, extra, source: {id, university_id: school, label, url,
      allowed_hosts: [host], adapter: 'html', channels: [{id, label, category, campus: null}]} });
  }
};
add('gnu','경상국립대학교','www.gnu.ac.kr','gnu',[
 ['academic','학사','학사','/main/na/ntt/selectNttList.do?mi=1127&bbsId=1029'],
 ['scholarship','장학','장학','/main/na/ntt/selectNttList.do?mi=1376&bbsId=1075'],
 ['recruitment','교내채용','취업/인턴','/main/na/ntt/selectNttList.do?mi=1129&bbsId=1030'],
]);
add('knu','경북대학교','www.knu.ac.kr','knu',[
 ['event','행사','비교과/행사','/wbbs/wbbs/bbs/btin/list.action?bbs_cde=11&menu_idx=73'],
 ['recruitment','경북대채용','취업/인턴','/wbbs/wbbs/bbs/btin/list.action?bbs_cde=8&menu_idx=220'],
 ['lecturer','강사채용','취업/인턴','/wbbs/wbbs/bbs/btin/list.action?bbs_cde=32&menu_idx=221'],
 ['academic','학사공지','학사','/wbbs/wbbs/bbs/btin/stdList.action?menu_idx=42'],
]);
add('kau','한국항공대학교','www.kau.ac.kr','kau',[
 ['academic','학사공지','학사','/kaulife/acdnoti.php','s1201'],
 ['event','행사공지','비교과/행사','/kaulife/event.php','s1401'],
 ['recruitment','모집/채용','취업/인턴','/kaulife/recruitment.php','s1501'],
]);
add('scnu','국립순천대학교','www.scnu.ac.kr','scnu',[
 ['academic','학사','학사','/SCNU/na/ntt/selectNttList.do?mi=1132&bbsId=1041','1132'],
 ['scholarship','장학','장학','/SCNU/na/ntt/selectNttList.do?mi=8690&bbsId=4487','8690'],
 ['event','교내행사','비교과/행사','/SCNU/na/ntt/selectNttList.do?mi=1188&bbsId=1067','1188'],
 ['recruitment','모집·채용','취업/인턴','/SCNU/na/ntt/selectNttList.do?mi=1189&bbsId=1068','1623'],
]);
add('sch','순천향대학교','home.sch.ac.kr','sch',[
 ['academic','학사공지','학사','/sch/06/010200.jsp','20090724142539399571'],
 ['scholarship','장학공지','장학','/sch/06/010300.jsp','20090724142604517617'],
 ['career','취업정보','취업/인턴','/sch/06/020000.jsp','20090724142630991873'],
]);
add('hanbat','국립한밭대학교','www.hanbat.ac.kr','hanbat',[
 ['academic','학사공지','학사','/bbs/BBSMSTR_000000000042/list.do?mno=sub05_01'],
 ['scholarship','장학공지','장학','/bbs/BBSMSTR_000000001261/list.do'],
 ['event','행사안내','비교과/행사','/bbs/BBSMSTR_000000000051/list.do?mno=sub07_03'],
]);
add('knou','한국방송통신대학교','www.knou.ac.kr','k2',[
 ['recruitment','채용안내','취업/인턴','/knou/113/subview.do','58'],
]);
add('hansung','한성대학교','www.hansung.ac.kr','k2',[
 ['regulation','학칙개정공지사항','일반','/hansung/6052/subview.do','2134'],
 ['ai_notice','AI플랫폼 공지사항','일반','/hansung/6791/subview.do','2203'],
]);
add('dongduk','동덕여자대학교','www.dongduk.ac.kr','dongduk',[
 ['event','행사안내','비교과/행사','/www/contents/kor-event.do'],
 ['recruitment','채용공고','취업/인턴','/www/contents/kor-jobs.do'],
]);
export const reviewDescriptors = [...layouts.values()].map(x => x.source);
const requireValue = (value, code) => { if (!value) throw new SourceError(code); return value; };
const text = n => n?.textContent.replace(/\s+/g,' ').trim() ?? '';
function only(node, selector, requireValue, code='missing_link') {
  const nodes = [...node.querySelectorAll(selector)];
  requireValue(nodes.length === 1, code);
  return nodes[0];
}
function same(source, layout, requireValue) {
  requireValue(source.url === layout.source.url && source.university_id === layout.source.university_id &&
    source.adapter === 'html' && source.allowed_hosts.length === 1 && source.allowed_hosts[0] === layout.source.allowed_hosts[0] &&
    source.label === layout.source.label && source.channels.length === 1 &&
    source.channels[0].id === layout.source.id && source.channels[0].label === layout.source.label &&
    source.channels[0].category === layout.source.channels[0].category && source.channels[0].campus === null, 'unverified_list_route');
}
function titleOf(anchor, text) {
  const clone=anchor.cloneNode(true);
  clone.querySelectorAll('.new,.txtBox01,.cate,.b-notice,.btn_S,.p-icon,.file,script,style,ul.post_info,.label,.m_file').forEach(n=>n.remove());
  return text(clone);
}
function key(url, name, value) { return url.searchParams.getAll(name).length === 1 && url.searchParams.get(name) === value; }
function numeric(url,name) { return url.searchParams.getAll(name).length===1 && digit.test(url.searchParams.get(name)); }
function table(document, requireValue, text) {
 const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].some(n=>['제목','공고명'].includes(text(n))));
 requireValue(tables.length===1,'missing_table');
 const t=tables[0], headers=[...t.querySelectorAll('thead th')].map(text);
 return [...t.querySelectorAll('tbody tr')].map(row=>{
  const cells=[...row.children]; requireValue(headers.length===cells.length,'table_changed');
  const field=(...names)=>cells[headers.findIndex(h=>names.includes(h))];
  return {row,cell:requireValue(field('제목','공고명'),'missing_title'),
    date:requireValue(field('등록일시','작성일','등록일','작성일자','날짜','게시일','게시일자','작성일시','입력일시','등록일자'),'missing_date')};
 });
}
function validateDetail(layout, source, href, schoolURL, requireValue) {
 const u=schoolURL(source,href,{stripSession:true}), l=new URL(source.url), family=layout.family, extra=layout.extra;
 requireValue(!u.hash,'bad_detail_url');
 const values=new Map();
 for(const [name,value] of u.searchParams) {
  const k=name.toLowerCase();
  requireValue(!values.has(k),'bad_detail_url');
  values.set(k,value);
  requireValue(!(/^(?:mode|act|action|schm)$/.test(k) &&
    /^(?:download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout)$/i.test(value)), 'bad_detail_url');
 }
 const ok= family==='gnu' ? u.pathname==='/main/na/ntt/selectNttInfo.do' && key(u,'mi',l.searchParams.get('mi')) && key(u,'bbsId',l.searchParams.get('bbsId')) && numeric(u,'nttSn') :
 family==='scnu' ? u.pathname==='/SCNU/na/ntt/selectNttInfo.do' && key(u,'mi',extra) && numeric(u,'nttSn') :
 family==='knu' ? (l.pathname.endsWith('stdList.action') ?
  u.pathname==='/wbbs/wbbs/bbs/btin/stdViewBtin.action' && key(u,'menu_idx','42') && numeric(u,'bltn_no') && /^stu_\d+$/.test(u.searchParams.get('bbs_cde')) && /^(top|row)$/.test(u.searchParams.get('note_div')) :
  u.pathname==='/wbbs/wbbs/bbs/btin/viewBtin.action' && key(u,'menu_idx',l.searchParams.get('menu_idx')) && key(u,'btin.bbs_cde',l.searchParams.get('bbs_cde')) && numeric(u,'btin.doc_no') && numeric(u,'btin.appl_no') && /^[A-Za-z0-9_]{1,20}$/.test(u.searchParams.get('btin.note_div'))) :
 family==='kau' ? u.pathname===l.pathname && key(u,'code',extra) && key(u,'mode','read') && numeric(u,'seq') :
 family==='sch' ? u.pathname===l.pathname && key(u,'mode','view') && key(u,'board_wrapper',l.pathname) && key(u,'board_no',extra) && numeric(u,'article_no') :
 family==='hanbat' ? u.pathname===l.pathname.replace('/list.do','/view.do') && /^[A-Za-z0-9_]{1,20}$/.test(u.searchParams.get('nttId')) && u.searchParams.getAll('nttId').length===1 :
 family==='k2' ? new RegExp('^/bbs/'+l.pathname.split('/')[1]+'/'+extra+'/[0-9]{1,20}/artclView\\.do$').test(u.pathname) :
 family==='dongduk' ? u.pathname===l.pathname && key(u,'schM','view') && numeric(u,'id') && numeric(u,'etc1') :
 false;
 requireValue(ok,'bad_detail_url');
 return u;
}
export function normalizeRound4Enrich2Identity(source,url,requireValue= (v,c)=>{if(!v)throw new SourceError(c);return v;}) {
 const layout=layouts.get(source.id); if(!layout)return;
 same(source,layout,requireValue);
 if(url.href===source.url)return;
 validateDetail(layout,source,url.href,schoolURL,requireValue);
 // Preserve board-specific identity, remove only observed paging context.
 if(layout.family==='sch')url.searchParams.delete('pager.offset');
 // This policy applies only to new sibling sources; existing SCH keys are unchanged.
}
export function parseRound4Enrich2Html(source,document,{notice,schoolURL,text,requireValue}) {
 const layout=layouts.get(source.id);if(!layout)return null;
 same(source,layout,requireValue);
 const {family}=layout, list=new URL(source.url);
 let rows;
 if(family==='dongduk') rows=[...document.querySelectorAll('ul.board-basic > li > dl')].map(row=>({row}));
 else rows=table(document,requireValue,text);
 return rows.map(({row,cell,date})=>{
  let a, title, href, stamp;
  if(family==='dongduk') {
   a=only(row,'dt a.subTit',requireValue);
   const m=requireValue(/^fn_goView\('(\d{1,20})',\s*false,\s*'(\d{1,20})',\s*'N'\);?$/.exec(a.getAttribute('onclick')??''),'missing_link');
   href=list.pathname+'?schM=view&id='+m[1]+'&etc1='+m[2];
   stamp=text(only(row,'dd > span:nth-child(3)',requireValue,'missing_date'));
  } else {
   a=only(cell,'a',requireValue); stamp=text(date); href=a.getAttribute('href');
   if(family==='gnu') {
    const id=a.getAttribute('data-id');
    requireValue(a.classList.contains('nttInfoBtn')&&digit.test(id),'missing_id');
    href='/main/na/ntt/selectNttInfo.do?mi='+list.searchParams.get('mi')+'&bbsId='+list.searchParams.get('bbsId')+'&nttSn='+id;
   } else if(family==='knu') {
    if(list.pathname.endsWith('stdList.action')) {
     const m=requireValue(/^javascript:doRead\('(stu_\d+)',\s*'(top|row)',\s*'(\d{1,20})'\);?$/.exec(href??''),'missing_id');
     href='stdViewBtin.action?menu_idx=42&bbs_cde='+m[1]+'&note_div='+m[2]+'&bltn_no='+m[3];
    } else {
     const m=requireValue(/^doRead\('(\d{1,20})',\s*'(\d{1,20})',\s*'(\d{1,20})',\s*'([A-Za-z0-9_]{1,20})'\)\s*;?(?:\s*return false;?)?$/.exec(a.getAttribute('onclick')??''),'missing_id');
     href='viewBtin.action?menu_idx='+list.searchParams.get('menu_idx')+'&btin.bbs_cde='+m[3]+'&btin.doc_no='+m[1]+'&btin.appl_no='+m[2]+'&btin.note_div='+m[4];
    }
   } else if(family==='hanbat') {
    const m=requireValue(/^(?:javascript:\s*)?fn_search_detail\('([A-Za-z0-9_]{1,20})'\)\s*;?(?:\s*return false;?)?$/.exec(a.getAttribute('onclick')??''),'missing_id');
    href=list.pathname.replace('/list.do','/view.do')+'?nttId='+m[1];
   } else if(family==='sch') stamp=requireValue(/^날짜:\s*(\d{4}-\d{2}-\d{2})$/.exec(stamp),'bad_date')[1];
  }
  title ??= titleOf(a,text);
  const detail=validateDetail(layout,source,href,schoolURL,requireValue);
  requireValue(title&&stamp&&publicationDate(stamp),'missing_date');
  return notice(source,[source.channels[0].id],title,detail.href,stamp);
 });
}
function standaloneNotice(source, channel_ids, title, href, date) {
 const u=schoolURL(source,href,{stripSession:true});
 const original_url=u.href;
 normalizeRound4Enrich2Identity(source,u,requireValue);
 requireValue(original_url.length<=2048 && title.length<=1000,'bad_detail_url');
 // Keep canonical identity compatible with the shared parser: same query
 // normalization, no board or category fields erased.
 for(const k of [...u.searchParams.keys()])if(paginationKey.test(k)||/^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k))u.searchParams.delete(k);
 u.searchParams.sort();
 return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
 if(!layouts.has(source.id))return parsePage(source,body,pageUrl);
 requireValue(pageUrl===source.url,'unverified_list_route');
 requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)),'blocked');
 const document=parseHTML(body).document;
 requireValue(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
 const items=parseRound4Enrich2Html(source,document,{notice:standaloneNotice,schoolURL,text,requireValue});
 requireValue(items.length>0&&items.length<=200,'unexpected_count');
 const unique=new Map();mergeNotices(unique,items);
 return {items:[...unique.values()],nextUrl:null};
}
