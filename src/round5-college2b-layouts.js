// Fixed public list/detail routes reviewed in Round 5 college2b.
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, paginationKey, mergeNotices, parsePage } from './parser.js';
import { isDeepStrictEqual } from 'node:util';

const definitions = [
  {"family":"cms","extra":"214","source":{"id":"ync_main","university_id":"영남이공대학교","label":"공지사항","url":"https://www.ync.ac.kr/kor/CMS/Board/Board.do?mCode=MN213","allowed_hosts":["www.ync.ac.kr"],"adapter":"html","channels":[{"id":"ync_main","label":"공지사항","category":"일반","campus":null}]}},
  {"family":"cms","extra":"299","source":{"id":"ync_academic","university_id":"영남이공대학교","label":"학사안내","url":"https://www.ync.ac.kr/kor/CMS/Board/Board.do?mCode=MN286","allowed_hosts":["www.ync.ac.kr"],"adapter":"html","channels":[{"id":"ync_academic","label":"학사안내","category":"학사","campus":null}]}},
  {"family":"cms","extra":"23","source":{"id":"ync_scholarship","university_id":"영남이공대학교","label":"장학안내","url":"https://www.ync.ac.kr/kor/CMS/Board/Board.do?mCode=MN214","allowed_hosts":["www.ync.ac.kr"],"adapter":"html","channels":[{"id":"ync_scholarship","label":"장학안내","category":"장학","campus":null}]}},
  {"family":"cms","extra":"242","source":{"id":"ync_event","university_id":"영남이공대학교","label":"알림마당","url":"https://www.ync.ac.kr/kor/CMS/Board/Board.do?mCode=MN273","allowed_hosts":["www.ync.ac.kr"],"adapter":"html","channels":[{"id":"ync_event","label":"알림마당","category":"비교과/행사","campus":null}]}},
  {"family":"cms","extra":"31","source":{"id":"ycu_main","university_id":"영진사이버대학교","label":"공지사항","url":"https://www.ycu.ac.kr/kor/CMS/Board/Board.do?mCode=MN198","allowed_hosts":["www.ycu.ac.kr"],"adapter":"html","channels":[{"id":"ycu_main","label":"공지사항","category":"일반","campus":null}]}},
  {"family":"cms","extra":"34","source":{"id":"ycu_department","university_id":"영진사이버대학교","label":"학과공지","url":"https://www.ycu.ac.kr/kor/CMS/Board/Board.do?mCode=MN102","allowed_hosts":["www.ycu.ac.kr"],"adapter":"html","channels":[{"id":"ycu_department","label":"학과공지","category":"학사","campus":null}]}},
  {"family":"cms","extra":"53","source":{"id":"ycu_recruitment","university_id":"영진사이버대학교","label":"채용공고","url":"https://www.ycu.ac.kr/kor/CMS/Board/Board.do?mCode=MN139","allowed_hosts":["www.ycu.ac.kr"],"adapter":"html","channels":[{"id":"ycu_recruitment","label":"채용공고","category":"취업/인턴","campus":null}]}},
  {"family":"cms","extra":"33","source":{"id":"ycu_student","university_id":"영진사이버대학교","label":"대학생활","url":"https://www.ycu.ac.kr/kor/CMS/Board/Board.do?mCode=MN101","allowed_hosts":["www.ycu.ac.kr"],"adapter":"html","channels":[{"id":"ycu_student","label":"대학생활","category":"학생생활","campus":null}]}},
  {"family":"cms","extra":"187","source":{"id":"ycu_admission","university_id":"영진사이버대학교","label":"입학공지","url":"https://www.ycu.ac.kr/ipsi/CMS/Board/Board.do?mCode=MN078","allowed_hosts":["www.ycu.ac.kr"],"adapter":"html","channels":[{"id":"ycu_admission","label":"입학공지","category":"기타","campus":null}]}},
  {"family":"yju","extra":"472","source":{"id":"yju_main","university_id":"영진전문대학교","label":"공지사항","url":"https://www.yju.ac.kr/kr/3286/subview.do","allowed_hosts":["www.yju.ac.kr"],"adapter":"html","channels":[{"id":"yju_main","label":"공지사항","category":"일반","campus":null}]}},
  {"family":"yju","extra":"482","source":{"id":"yju_scholarship","university_id":"영진전문대학교","label":"장학공지사항","url":"https://www.yju.ac.kr/kr/3261/subview.do","allowed_hosts":["www.yju.ac.kr"],"adapter":"html","channels":[{"id":"yju_scholarship","label":"장학공지사항","category":"장학","campus":null}]}},
  {"family":"uc","extra":"202","source":{"id":"uc_academic","university_id":"울산과학대학교","label":"학사공지","url":"https://www.uc.ac.kr/kr/b/126","allowed_hosts":["www.uc.ac.kr"],"adapter":"html","channels":[{"id":"uc_academic","label":"학사공지","category":"학사","campus":null}]}},
  {"family":"uc","extra":"208","source":{"id":"uc_scholarship","university_id":"울산과학대학교","label":"장학공지","url":"https://www.uc.ac.kr/kr/b/165","allowed_hosts":["www.uc.ac.kr"],"adapter":"html","channels":[{"id":"uc_scholarship","label":"장학공지","category":"장학","campus":null}]}},
  {"family":"uc","extra":"213","source":{"id":"uc_main","university_id":"울산과학대학교","label":"대학공지사항","url":"https://www.uc.ac.kr/kr/b/242","allowed_hosts":["www.uc.ac.kr"],"adapter":"html","channels":[{"id":"uc_main","label":"대학공지사항","category":"일반","campus":null}]}},
  {"family":"uc","extra":"250","source":{"id":"uc_admission","university_id":"울산과학대학교","label":"입학공지","url":"https://www.uc.ac.kr/ipsi/b/046","allowed_hosts":["www.uc.ac.kr"],"adapter":"html","channels":[{"id":"uc_admission","label":"입학공지","category":"기타","campus":null}]}},
  {"family":"uc","extra":"300","source":{"id":"uc_dorm","university_id":"울산과학대학교","label":"생활관 공지","url":"https://www.uc.ac.kr/dorm/b/038","allowed_hosts":["www.uc.ac.kr"],"adapter":"html","channels":[{"id":"uc_dorm","label":"생활관 공지","category":"기숙사","campus":null}]}},
  {"family":"ca","extra":null,"source":{"id":"ca_foundation","university_id":"청암대학교","label":"학교법인 공지사항","url":"https://ca.ac.kr/boardList.do?boardId=CA_474&pageId=www100","allowed_hosts":["ca.ac.kr"],"adapter":"html","channels":[{"id":"ca_foundation","label":"학교법인 공지사항","category":"일반","campus":null}]}},
  {"family":"ca","extra":null,"source":{"id":"ca_scholarship","university_id":"청암대학교","label":"장학안내","url":"https://ca.ac.kr/boardList.do?boardId=CA_465&pageId=www186","allowed_hosts":["ca.ac.kr"],"adapter":"html","channels":[{"id":"ca_scholarship","label":"장학안내","category":"장학","campus":null}]}},
  {"family":"ca","extra":null,"source":{"id":"ca_career","university_id":"청암대학교","label":"취업정보","url":"https://ca.ac.kr/boardList.do?boardId=CA_13&pageId=www35","allowed_hosts":["ca.ac.kr"],"adapter":"html","channels":[{"id":"ca_career","label":"취업정보","category":"취업/인턴","campus":null}]}},
  {"family":"ca","extra":null,"source":{"id":"ca_main","university_id":"청암대학교","label":"공지사항","url":"https://ca.ac.kr/boardList.do?boardId=CA_9&pageId=www44","allowed_hosts":["ca.ac.kr"],"adapter":"html","channels":[{"id":"ca_main","label":"공지사항","category":"일반","campus":null}]}},
  {"family":"ca","extra":null,"source":{"id":"ca_recruitment","university_id":"청암대학교","label":"채용공고","url":"https://ca.ac.kr/boardList.do?boardId=CA_32&pageId=www45","allowed_hosts":["ca.ac.kr"],"adapter":"html","channels":[{"id":"ca_recruitment","label":"채용공고","category":"취업/인턴","campus":null}]}},
  {"family":"ca","extra":null,"source":{"id":"ca_admission","university_id":"청암대학교","label":"입학공지","url":"https://ca.ac.kr/exam/boardList.do?boardId=CA_375&pageId=exam43","allowed_hosts":["ca.ac.kr"],"adapter":"html","channels":[{"id":"ca_admission","label":"입학공지","category":"기타","campus":null}]}},
  {"family":"cpu","extra":null,"source":{"id":"cpu_main","university_id":"충북도립대학교","label":"알림정보","url":"https://www.cpu.ac.kr/home/sub.do?menukey=454","allowed_hosts":["www.cpu.ac.kr"],"adapter":"html","channels":[{"id":"cpu_main","label":"알림정보","category":"일반","campus":null}]}},
  {"family":"cpu","extra":null,"source":{"id":"cpu_career","university_id":"충북도립대학교","label":"채용정보","url":"https://www.cpu.ac.kr/job/sub.do?menukey=1451","allowed_hosts":["www.cpu.ac.kr"],"adapter":"html","channels":[{"id":"cpu_career","label":"채용정보","category":"취업/인턴","campus":null}]}},
  {"family":"cpu","extra":null,"source":{"id":"cpu_ctl","university_id":"충북도립대학교","label":"교수학습지원센터 공지","url":"https://www.cpu.ac.kr/ctl/sub.do?menukey=567","allowed_hosts":["www.cpu.ac.kr"],"adapter":"html","channels":[{"id":"cpu_ctl","label":"교수학습지원센터 공지","category":"비교과/행사","campus":null}]}},
  {"family":"cpu","extra":null,"source":{"id":"cpu_dorm","university_id":"충북도립대학교","label":"생활관 공지","url":"https://www.cpu.ac.kr/dorm/sub.do?menukey=555","allowed_hosts":["www.cpu.ac.kr"],"adapter":"html","channels":[{"id":"cpu_dorm","label":"생활관 공지","category":"기숙사","campus":null}]}},
  {"family":"kg","extra":"notices_academic","source":{"id":"kg_academic","university_id":"한국골프과학기술대학교","label":"학사공지","url":"https://www.kg.ac.kr/fro_end/html/dep_05/5110.php","allowed_hosts":["www.kg.ac.kr"],"adapter":"html","channels":[{"id":"kg_academic","label":"학사공지","category":"학사","campus":null}]}},
  {"family":"kg","extra":"notices_general","source":{"id":"kg_main","university_id":"한국골프과학기술대학교","label":"일반공지","url":"https://www.kg.ac.kr/fro_end/html/dep_05/5120.php","allowed_hosts":["www.kg.ac.kr"],"adapter":"html","channels":[{"id":"kg_main","label":"일반공지","category":"일반","campus":null}]}},
  {"family":"kg","extra":"notices_scholar","source":{"id":"kg_scholarship","university_id":"한국골프과학기술대학교","label":"장학공지","url":"https://www.kg.ac.kr/fro_end/html/dep_05/5130.php","allowed_hosts":["www.kg.ac.kr"],"adapter":"html","channels":[{"id":"kg_scholarship","label":"장학공지","category":"장학","campus":null}]}},
  {"family":"kg","extra":"comm_jobs","source":{"id":"kg_career","university_id":"한국골프과학기술대학교","label":"취업게시판","url":"https://www.kg.ac.kr/fro_end/html/dep_05/5210.php","allowed_hosts":["www.kg.ac.kr"],"adapter":"html","channels":[{"id":"kg_career","label":"취업게시판","category":"취업/인턴","campus":null}]}},
  {"family":"kg","extra":"dorm_announce","source":{"id":"kg_dorm","university_id":"한국골프과학기술대학교","label":"기숙사 공지","url":"https://www.kg.ac.kr/fro_end/html/dep_04/4222.php","allowed_hosts":["www.kg.ac.kr"],"adapter":"html","channels":[{"id":"kg_dorm","label":"기숙사 공지","category":"기숙사","campus":null}]}},
  {"family":"kg","extra":"helper_notice","source":{"id":"kg_admission","university_id":"한국골프과학기술대학교","label":"입학공지","url":"https://ipsi.kg.ac.kr/fro_end/html/dep_04/4400.php","allowed_hosts":["ipsi.kg.ac.kr"],"adapter":"html","channels":[{"id":"kg_admission","label":"입학공지","category":"기타","campus":null}]}},
  {"family":"af","extra":null,"source":{"id":"af_main","university_id":"한국농수산대학교","label":"대학 공지사항","url":"https://www.af.ac.kr/board/post/list.do?boardUid=ff80808193e26506019416301f830f9d&menuUid=ff80808193de90040193e16e62cb0088","allowed_hosts":["www.af.ac.kr"],"adapter":"html","channels":[{"id":"af_main","label":"대학 공지사항","category":"일반","campus":null}]}},
  {"family":"af","extra":null,"source":{"id":"af_admission","university_id":"한국농수산대학교","label":"입학공지","url":"https://www.af.ac.kr/board/post/list.do?boardUid=ff80808193e265060193e29e0b500029&menuUid=ff80808193e179bd0193e1c33d560029","allowed_hosts":["www.af.ac.kr"],"adapter":"html","channels":[{"id":"af_admission","label":"입학공지","category":"기타","campus":null}]}},
  {"family":"af","extra":null,"source":{"id":"af_recruitment","university_id":"한국농수산대학교","label":"채용공고","url":"https://www.af.ac.kr/board/post/list.do?boardUid=ff808081944e945801944ebdd9530069&menuUid=ff80808193de90040193e16eba64008b","allowed_hosts":["www.af.ac.kr"],"adapter":"html","channels":[{"id":"af_recruitment","label":"채용공고","category":"취업/인턴","campus":null}]}},
  {"family":"klc","extra":null,"source":{"id":"klc_main","university_id":"한국승강기대학교","label":"공지사항","url":"https://www.klc.ac.kr/klc/web/cop/bbs/selectBoardList.do?bbsId=BBSMSTR_000000000319","allowed_hosts":["www.klc.ac.kr"],"adapter":"html","channels":[{"id":"klc_main","label":"공지사항","category":"일반","campus":null}]}},
  {"family":"hj","extra":null,"source":{"id":"hj_academic","university_id":"혜전대학교","label":"학사공지사항","url":"https://www.hj.ac.kr/hj/na/ntt/selectNttList.do?mi=4060101&bbsId=36","allowed_hosts":["www.hj.ac.kr"],"adapter":"html","channels":[{"id":"hj_academic","label":"학사공지사항","category":"학사","campus":null}]}},
  {"family":"hj","extra":null,"source":{"id":"hj_main","university_id":"혜전대학교","label":"일반공지사항","url":"https://www.hj.ac.kr/hj/na/ntt/selectNttList.do?mi=4060103&bbsId=54","allowed_hosts":["www.hj.ac.kr"],"adapter":"html","channels":[{"id":"hj_main","label":"일반공지사항","category":"일반","campus":null}]}},
  {"family":"hj","extra":null,"source":{"id":"hj_career","university_id":"혜전대학교","label":"취업게시판","url":"https://www.hj.ac.kr/hj/na/ntt/selectNttList.do?mi=4060405&bbsId=1010527","allowed_hosts":["www.hj.ac.kr"],"adapter":"html","channels":[{"id":"hj_career","label":"취업게시판","category":"취업/인턴","campus":null}]}},
  {"family":"hj","extra":null,"source":{"id":"hj_center","university_id":"혜전대학교","label":"기관 공지사항","url":"https://www.hj.ac.kr/hj/na/ntt/selectNttList.do?mi=200003740&bbsId=1012063","allowed_hosts":["www.hj.ac.kr"],"adapter":"html","channels":[{"id":"hj_center","label":"기관 공지사항","category":"기타","campus":null}]}},
  {"family":"hosan","extra":null,"source":{"id":"hosan_career","university_id":"호산대학교","label":"취업지원센터 공지","url":"https://job.hosan.ac.kr/bbs/board.php?bo_table=notice","allowed_hosts":["job.hosan.ac.kr"],"adapter":"html","channels":[{"id":"hosan_career","label":"취업지원센터 공지","category":"취업/인턴","campus":null}]}}
];
const layouts = new Map(definitions.map(d=>[d.source.id,d]));
export const reviewDescriptors = definitions.map(d=>d.source);

const requireValue=(value,code)=>{if(!value)throw new SourceError(code);return value;};
const text=node=>node?.textContent.replace(/\s+/g,' ').trim()??'';
const digit=/^\d{1,20}$/;
const hex=/^[a-f0-9]{32}$/i;
const blocked=/(?:contrary to the Web firewall|보안\s*정책에 의해.{0,40}(?:거부|차단)|접근이?\s*차단되었습니다|접속이?\s*차단되었습니다|웹\s*방화벽|access denied|403\s*[-–:]?\s*forbidden|request blocked|the requested url was rejected|접근 권한이 없습니다|비정상적인 접근|사이트 접근이 제한|verify you are human|just a moment)/i;
function same(source,layout,check){check(isDeepStrictEqual(source,layout.source),'unverified_list_route');}
function only(parent,selector,check,code='missing_link'){
  const nodes=[...parent.querySelectorAll(selector)];check(nodes.length===1,code);return nodes[0];
}
function getKey(url,name,value){return url.searchParams.getAll(name).length===1&&url.searchParams.get(name)===value;}
function idKey(url,name,pattern=digit){return url.searchParams.getAll(name).length===1&&pattern.test(url.searchParams.get(name));}
function validateDetail(layout,source,href,toURL,check){
  const u=toURL(source,href,{stripSession:true}),l=new URL(source.url),{family,extra}=layout;
  check(u.origin===l.origin&&!u.hash,'bad_detail_url');
  const keys=new Set();for(const [key,value] of u.searchParams){const k=key.toLowerCase();check(!keys.has(k),'bad_detail_url');keys.add(k);check(!(/^(?:mode|act|action|pagekind)$/i.test(k)&&/^(?:download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout)$/i.test(value)),'bad_detail_url');}
  const path=u.pathname===l.pathname;
  const equal=k=>getKey(u,k,l.searchParams.get(k));
  const view=getKey(u,'mode','view');
  const ok=family==='cms'?path&&equal('mCode')&&view&&getKey(u,'mgr_seq',extra)&&idKey(u,'board_seq'):
    family==='uc'?path&&view&&getKey(u,'mgr_seq',extra)&&idKey(u,'board_seq'):
    family==='yju'?new RegExp('^/bbs/kr/'+extra+'/[0-9]{1,20}/artclView\\.do$').test(u.pathname):
    family==='ca'?u.pathname===l.pathname.replace('boardList.do','boardView.do')&&equal('boardId')&&equal('pageId')&&idKey(u,'seq'):
    family==='cpu'?path&&equal('menukey')&&view&&idKey(u,'no'):
    family==='kg'?path&&getKey(u,'pagekind','c')&&getKey(u,'bbsid',extra)&&idKey(u,'bbs_idx'):
    family==='af'?u.pathname==='/board/post/view.do'&&equal('boardUid')&&equal('menuUid')&&idKey(u,'postUid',hex):
    family==='klc'?u.pathname===l.pathname.replace('selectBoardList.do','selectBoardArticle.do')&&equal('bbsId')&&idKey(u,'nttId'):
    family==='hj'?u.pathname===l.pathname.replace('selectNttList.do','selectNttInfo.do')&&equal('bbsId')&&equal('mi')&&idKey(u,'nttSn'):
    family==='hosan'?path&&equal('bo_table')&&idKey(u,'wr_id'):false;
  check(ok,'bad_detail_url');return u;
}
export function normalizeRound5College2bIdentity(source,url,check=requireValue){
  const layout=layouts.get(source.id);if(!layout)return;
  same(source,layout,check);
  if(url.href===source.url)return;
  validateDetail(layout,source,url.href,schoolURL,check);
  // Only verified board/article keys survive transient query parameters.
  const keep={cms:['mCode','mode','mgr_seq','board_seq'],uc:['mode','mgr_seq','board_seq'],yju:[],ca:['pageId','boardId','seq'],cpu:['menukey','mode','no'],kg:['bbsid','bbs_idx','pagekind'],af:['boardUid','menuUid','postUid'],klc:['bbsId','nttId'],hj:['mi','bbsId','nttSn'],hosan:['bo_table','wr_id']}[layout.family];
  for(const k of [...url.searchParams.keys()])if(!keep.includes(k))url.searchParams.delete(k);
}
function tableRows(document,check,txt){
  const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].some(n=>txt(n)==='제목'));
  check(tables.length===1,'missing_table');const table=tables[0];const headers=[...table.querySelectorAll('thead th')].map(txt);
  const ti=headers.indexOf('제목'), dates=headers.map((h,i)=>/^(등록일시|작성일|등록일|작성일자|날짜|게시일|게시일자|작성일시|입력일시|등록일자)$/.test(h)?i:-1).filter(i=>i>=0);
  check(ti>=0&&dates.length===1&&headers.lastIndexOf('제목')===ti,'table_changed');
  return [...table.querySelectorAll('tbody tr')].map(row=>{const cells=[...row.children];check(cells.length===headers.length&&cells.every(c=>c.localName==='td'),'table_changed');return {row,title:cells[ti],date:cells[dates[0]]};});
}
function titleText(node,txt){const clone=node.cloneNode(true);clone.querySelectorAll('.new,.txtBox01,.cate,.b-notice,.btn_S,.p-icon,.file,script,style,.blind,.sr-only,.sound_only,.bo_date,.plus_btn,.new_icon,.ico_new,.notice_icon').forEach(n=>n.remove());return txt(clone);}
function dateText(node,txt,check){const value=txt(node);const m=check(/^(?:(?:등록일|작성일|게시일|날짜)\s*[:：]?\s*)?(\d{4}\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}(?:일|\.)?)(?:\s+(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.exec(value),'bad_date');const [y,mo,d]=m[1].match(/\d+/g);const result=`${y}-${mo.padStart(2,'0')}-${d.padStart(2,'0')}`;check(publicationDate(result),'bad_date');return result;}
export function parseRound5College2bHtml(source,document,{notice,schoolURL:toURL,text:txt,requireValue:check}){
  const layout=layouts.get(source.id);if(!layout)return null;same(source,layout,check);
  const {family}=layout,l=new URL(source.url);
  let rows;
  if(family==='ca'){
    const list=only(document,'.board_list_body',check,'missing_list');rows=[...list.querySelectorAll(':scope > .body_row')].map(row=>({row,title:only(row,'.subject',check,'missing_title'),date:only(row,'.date',check,'missing_date')}));
  }else if(family==='yju'){
    const list=only(document,'ul.notice-wrap',check,'missing_list');rows=[...list.querySelectorAll(':scope > li > ol.notice_list')].map(row=>({row,title:only(row,'li.info',check,'missing_title'),date:only(row,'li.date',check,'missing_date')}));
  }else if(family==='hosan'){
    const list=only(document,'.board_list > ul',check,'missing_list');rows=[...list.querySelectorAll(':scope > li')].map(row=>({row,title:only(row,'.bo_subject',check,'missing_title'),date:only(row,'.bo_date',check,'missing_date')}));
  }else rows=tableRows(document,check,txt);
  check(rows.length>0&&rows.length<=200,'unexpected_count');
  return rows.map(({row,title,date})=>{
    let anchor,href,raw;
    if(family==='klc'){
      const m=check(/^(?:javascript:)?fn_egov_inqire_notice\('(BBSMSTR_\d+)',\s*'(\d{1,20})'\);?$/.exec(title.getAttribute('onclick')??''),'missing_id');
      check(m[1]===l.searchParams.get('bbsId'),'bad_detail_url');href=l.pathname.replace('selectBoardList.do','selectBoardArticle.do')+'?bbsId='+m[1]+'&nttId='+m[2];raw=titleText(title,txt);
    }else{
      anchor=only(title,family==='yju'?'a.artclLinkView':family==='hosan'?'a[href]':'a[href]',check);href=anchor.getAttribute('href');raw=titleText(family==='hosan'?only(anchor,'.bo_txt',check,'missing_title'):anchor,txt);
    }
    const detail=validateDetail(layout,source,href,toURL,check);
    const stamp=dateText(date,txt,check);check(raw&&raw.length<=1000,'bad_title');
    return notice(source,[source.channels[0].id],raw,detail.href,stamp);
  });
}
function standaloneNotice(source,channel_ids,title,href,date){
  const u=schoolURL(source,href,{stripSession:true});const original_url=u.href;
  requireValue(original_url.length<=2048&&title&&title.length<=1000,'bad_detail_url');
  normalizeRound5College2bIdentity(source,u);for(const k of [...u.searchParams.keys()])if(paginationKey.test(k)||/^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  if(!layouts.has(source.id))return parsePage(source,body,pageUrl);
  requireValue(pageUrl===source.url,'unverified_list_route');requireValue(!blocked.test(body.slice(0,4096)),'blocked');
  const document=parseHTML(body).document;
  const heading=text(document.querySelector('title'))+' '+text(document.querySelector('h1'));
  requireValue(!blocked.test(heading)&&!blocked.test(text(document.body).slice(0,650)),'blocked');
  requireValue(!document.querySelector('meta[http-equiv="refresh" i]'),'blocked');
  requireValue(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  requireValue(!(document.querySelector('input[type=password]')&&/로그인|login|인증/i.test(heading)),'blocked');
  const items=parseRound5College2bHtml(source,document,{notice:standaloneNotice,schoolURL,text,requireValue});
  const unique=new Map();mergeNotices(unique,items);return {items:[...unique.values()],nextUrl:null};
}
