import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { publicationDate, schoolURL, SourceError, mergeNotices } from './parser.js';

// Exact reviewed list routes; no broad CMS fallback.
export const round5Univ1Routes = Object.freeze({
  "jnu_academic": {
    "school": "전남대학교",
    "label": "학사안내",
    "category": "학사",
    "url": "https://www.jnu.ac.kr/WebApp/web/HOM/COM/Board/board.aspx?boardID=5&cate=5",
    "family": "jnu"
  },
  "jnu_student": {
    "school": "전남대학교",
    "label": "대학생활",
    "category": "학생생활",
    "url": "https://www.jnu.ac.kr/WebApp/web/HOM/COM/Board/board.aspx?boardID=5&cate=6",
    "family": "jnu"
  },
  "jnu_employment": {
    "school": "전남대학교",
    "label": "취업정보",
    "category": "취업/인턴",
    "url": "https://www.jnu.ac.kr/WebApp/web/HOM/COM/Board/board.aspx?boardID=5&cate=7",
    "family": "jnu"
  },
  "jnu_scholarship": {
    "school": "전남대학교",
    "label": "장학안내",
    "category": "장학",
    "url": "https://www.jnu.ac.kr/WebApp/web/HOM/COM/Board/board.aspx?boardID=5&cate=8",
    "family": "jnu"
  },
  "jnu_events": {
    "school": "전남대학교",
    "label": "행사안내",
    "category": "비교과/행사",
    "url": "https://www.jnu.ac.kr/WebApp/web/HOM/COM/Board/board.aspx?boardID=5&cate=9",
    "family": "jnu"
  },
  "jnu_recruit": {
    "school": "전남대학교",
    "label": "채용공고",
    "category": "취업/인턴",
    "url": "https://www.jnu.ac.kr/WebApp/web/HOM/COM/Board/board.aspx?boardID=5&cate=13",
    "family": "jnu"
  },
  "pusan_recruit": {
    "school": "부산대학교",
    "label": "교수초빙/직원채용",
    "category": "취업/인턴",
    "url": "https://www.pusan.ac.kr/kor/CMS/Board/Board.do?mCode=MN103&mgr_seq=10&mode=list",
    "family": "cms",
    "mgr": "10"
  },
  "kkot_main": {
    "school": "가톨릭꽃동네대학교",
    "label": "공지사항",
    "category": "일반",
    "url": "https://www.kkot.ac.kr/base/board/list?boardManagementNo=1261&menuLevel=3&menuNo=60",
    "family": "kkot"
  },
  "kkot_academic": {
    "school": "가톨릭꽃동네대학교",
    "label": "학사·학생지원 공지사항",
    "category": "학사",
    "url": "https://www.kkot.ac.kr/base/board/list?boardManagementNo=1047&menuLevel=3&menuNo=113",
    "family": "kkot"
  },
  "kkot_admission": {
    "school": "가톨릭꽃동네대학교",
    "label": "입학 공지사항",
    "category": "기타",
    "url": "https://www.kkot.ac.kr/ipsi/board/list?boardManagementNo=1143&menuLevel=2&menuNo=120",
    "family": "kkot"
  },
  "kgu_employment": {
    "school": "경기대학교",
    "label": "취업정보",
    "category": "취업/인턴",
    "url": "https://www.kyonggi.ac.kr/www/selectBbsNttList.do?key=5141&bbsNo=682",
    "family": "kgu"
  },
  "kyungnam_main": {
    "school": "경남대학교",
    "label": "일반공지",
    "category": "일반",
    "url": "https://www.kyungnam.ac.kr/ko/8461/subview.do",
    "family": "k2",
    "site": "ko",
    "board": "1408"
  },
  "kyungnam_academic": {
    "school": "경남대학교",
    "label": "학사공지",
    "category": "학사",
    "url": "https://www.kyungnam.ac.kr/ko/8443/subview.do",
    "family": "k2",
    "site": "ko",
    "board": "1398"
  },
  "kyungnam_scholarship": {
    "school": "경남대학교",
    "label": "장학공지",
    "category": "장학",
    "url": "https://www.kyungnam.ac.kr/ko/8460/subview.do",
    "family": "k2",
    "site": "ko",
    "board": "1407"
  },
  "kyungnam_student": {
    "school": "경남대학교",
    "label": "공지사항",
    "category": "학생생활",
    "url": "https://www.kyungnam.ac.kr/ko/4431/subview.do",
    "family": "k2",
    "site": "ko",
    "board": "989"
  },
  "kyungnam_recruit": {
    "school": "경남대학교",
    "label": "채용",
    "category": "취업/인턴",
    "url": "https://www.kyungnam.ac.kr/ko/4282/subview.do",
    "family": "k2",
    "site": "ko",
    "board": "1131"
  },
  "kduniv_main": {
    "school": "경동대학교",
    "label": "일반공지",
    "category": "일반",
    "url": "https://www.kduniv.ac.kr/kor/CMS/Board/Board.do?mCode=MN245",
    "family": "cms",
    "mgr": "325"
  },
  "kduniv_academic": {
    "school": "경동대학교",
    "label": "학사공지",
    "category": "학사",
    "url": "https://www.kduniv.ac.kr/kor/CMS/Board/Board.do?mCode=MN246",
    "family": "cms",
    "mgr": "326"
  },
  "kduniv_scholarship": {
    "school": "경동대학교",
    "label": "장학공지",
    "category": "장학",
    "url": "https://www.kduniv.ac.kr/kor/CMS/Board/Board.do?mCode=MN284",
    "family": "cms",
    "mgr": "509"
  },
  "kduniv_employment": {
    "school": "경동대학교",
    "label": "취업공지",
    "category": "취업/인턴",
    "url": "https://www.kduniv.ac.kr/kor/CMS/Board/Board.do?mCode=MN286",
    "family": "cms",
    "mgr": "511"
  },
  "kduniv_recruit": {
    "school": "경동대학교",
    "label": "채용공지",
    "category": "취업/인턴",
    "url": "https://www.kduniv.ac.kr/kor/CMS/Board/Board.do?mCode=MN287",
    "family": "cms",
    "mgr": "512"
  },
  "ks_academic": {
    "school": "경성대학교",
    "label": "학사게시판",
    "category": "학사",
    "url": "https://kscms.ks.ac.kr/haksa/CMS/Board/Board.do?mCode=MN137",
    "family": "cms",
    "mgr": "31"
  },
  "ginue_main": {
    "school": "경인교육대학교",
    "label": "공지사항",
    "category": "일반",
    "url": "https://www.ginue.ac.kr/kor/CMS/Board/Board.do?mCode=MN124",
    "family": "cms",
    "mgr": "71"
  },
  "ginue_academic": {
    "school": "경인교육대학교",
    "label": "학사공지",
    "category": "학사",
    "url": "https://www.ginue.ac.kr/kor/CMS/Board/Board.do?mCode=MN125",
    "family": "cms",
    "mgr": "89"
  },
  "ginue_scholarship": {
    "school": "경인교육대학교",
    "label": "장학공지",
    "category": "장학",
    "url": "https://www.ginue.ac.kr/kor/CMS/Board/Board.do?mCode=MN126",
    "family": "cms",
    "mgr": "90"
  },
  "ginue_bid": {
    "school": "경인교육대학교",
    "label": "입찰공지",
    "category": "기타",
    "url": "https://www.ginue.ac.kr/kor/CMS/Board/Board.do?mCode=MN129",
    "family": "cms",
    "mgr": "92"
  },
  "ginue_recruit": {
    "school": "경인교육대학교",
    "label": "채용공지",
    "category": "취업/인턴",
    "url": "https://www.ginue.ac.kr/kor/CMS/Board/Board.do?mCode=MN130",
    "family": "cms",
    "mgr": "93"
  },
  "kosin_admission": {
    "school": "고신대학교",
    "label": "입학공지사항",
    "category": "기타",
    "url": "https://www.kosin.ac.kr/dream/index.php?pCode=MN7000055",
    "family": "kosin"
  },
  "kosin_main": {
    "school": "고신대학교",
    "label": "공지",
    "category": "일반",
    "url": "https://www.kosin.ac.kr/kr/index.php?pCode=ksuNotice",
    "family": "kosin"
  },
  "kosin_academic": {
    "school": "고신대학교",
    "label": "학사",
    "category": "학사",
    "url": "https://www.kosin.ac.kr/kr/index.php?pCode=haksa",
    "family": "kosin"
  },
  "kosin_scholarship": {
    "school": "고신대학교",
    "label": "장학",
    "category": "장학",
    "url": "https://www.kosin.ac.kr/kr/index.php?pCode=scholarshipNews",
    "family": "kosin"
  },
  "mokpo_registration": {
    "school": "국립목포대학교",
    "label": "재무과 공지사항",
    "category": "학사",
    "url": "https://mnusalrim.mokpo.ac.kr/mnusalrim/4879/subview.do",
    "family": "k2",
    "site": "mnusalrim",
    "board": "291"
  },
  "mokpo_scholarship": {
    "school": "국립목포대학교",
    "label": "장학 공지사항",
    "category": "장학",
    "url": "https://scholarship.mokpo.ac.kr/scholarship/6366/subview.do",
    "family": "k2",
    "site": "scholarship",
    "board": "600"
  },
  "mokpo_main": {
    "school": "국립목포대학교",
    "label": "일반공지",
    "category": "일반",
    "url": "https://www.mokpo.ac.kr/www/308/subview.do",
    "family": "k2",
    "site": "www",
    "board": "148"
  },
  "mokpo_academic": {
    "school": "국립목포대학교",
    "label": "학사공지",
    "category": "학사",
    "url": "https://www.mokpo.ac.kr/www/309/subview.do",
    "family": "k2",
    "site": "www",
    "board": "149"
  },
  "mokpo_employment": {
    "school": "국립목포대학교",
    "label": "취업공지",
    "category": "취업/인턴",
    "url": "https://www.mokpo.ac.kr/www/312/subview.do",
    "family": "k2",
    "site": "www",
    "board": "151"
  },
  "daejeon_academic": {
    "school": "대전신학대학교",
    "label": "학부",
    "category": "학사",
    "url": "https://www.daejeon.ac.kr/bbs/board.php?bo_table=N01_01",
    "family": "gnu"
  },
  "daejeon_main": {
    "school": "대전신학대학교",
    "label": "공지사항",
    "category": "일반",
    "url": "https://www.daejeon.ac.kr/bbs/board.php?bo_table=N01_06",
    "family": "gnu"
  },
  "daejeon_registration": {
    "school": "대전신학대학교",
    "label": "등록",
    "category": "학사",
    "url": "https://www.daejeon.ac.kr/bbs/board.php?bo_table=N01_05",
    "family": "gnu"
  },
  "daejeon_scholarship": {
    "school": "대전신학대학교",
    "label": "장학",
    "category": "장학",
    "url": "https://www.daejeon.ac.kr/bbs/board.php?bo_table=N01_04",
    "family": "gnu"
  },
  "ks_scholarship": {
    "school": "경성대학교",
    "label": "장학공지",
    "category": "장학",
    "url": "https://kscms.ks.ac.kr/kor/CMS/Board/Board.do?mCode=MN094",
    "family": "cms",
    "mgr": "30"
  },
  "ks_main": {
    "school": "경성대학교",
    "label": "교내공지",
    "category": "일반",
    "url": "https://kscms.ks.ac.kr/kor/CMS/Board/Board.do?mCode=MN091",
    "family": "cms",
    "mgr": "1"
  },
  "ks_employment": {
    "school": "경성대학교",
    "label": "취업공지",
    "category": "취업/인턴",
    "url": "https://kscms.ks.ac.kr/kor/CMS/Board/Board.do?mCode=MN095",
    "family": "cms",
    "mgr": "32"
  },
  "ks_external": {
    "school": "경성대학교",
    "label": "교외공지",
    "category": "기타",
    "url": "https://kscms.ks.ac.kr/kor/CMS/Board/Board.do?mCode=MN092",
    "family": "cms",
    "mgr": "29"
  },
  "kgu_main": {
    "school": "경기대학교",
    "label": "통합 공지사항",
    "category": "일반",
    "url": "https://www.kyonggi.ac.kr/www/selectBbsNttList.do?key=7520&bbsNo=1073",
    "family": "kgu"
  }
});

const text = node => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const need = (value, code) => { if (!value) throw new SourceError(code); return value; };
const digits = /^[1-9]\d{0,19}$/;
const dateHeaders = /^(등록일시|작성일|등록일|작성일자|날짜|게시일|게시일자|작성일시|입력일시|등록일자)$/;
const badges = '.new,.txtBox01,.cate,.b-notice,.btn_S,.p-icon,.file,script,style,.sound_only,.sr-only,.blind';
export const round5Univ1Candidates = () => Object.entries(round5Univ1Routes).map(([id, r]) => ({
  id, university_id: r.school, label: r.label, url: r.url, allowed_hosts: [new URL(r.url).hostname], adapter: 'html',
  ...(r.family === 'gnu' ? {identity:'gnuboard'} : {}),
  channels: [{id,label:r.label,category:r.category,campus:null}],
}));

function configFor(source, requireValue=need) {
  const config=round5Univ1Routes[source.id];
  if (!config) return null;
  requireValue(source.university_id===config.school && source.url===config.url && source.channels.length===1 &&
    source.channels[0].id===source.id && source.allowed_hosts.length===1 &&
    source.allowed_hosts[0]===new URL(config.url).hostname, 'unverified_list_route');
  return config;
}
function detailRoute(source, url, config, requireValue) {
  const list=new URL(config.url), p=url.searchParams, q=list.searchParams;
  const one=(k,v)=>p.getAll(k).length>0 && p.getAll(k).every(x=>x===v);
  const id=k=>digits.test(p.get(k)??'')&&one(k,p.get(k));
  requireValue(url.origin===list.origin&&!url.hash, 'bad_detail_url');
  for(const k of new Set(p.keys())) requireValue(p.getAll(k).every(v=>v===p.get(k)), 'bad_detail_url');
  switch(config.family) {
    case 'cms':
      requireValue(url.pathname===list.pathname&&one('mCode',q.get('mCode'))&&one('mode','view')&&one('mgr_seq',config.mgr)&&id('board_seq'),'bad_detail_url');break;
    case 'jnu':
      requireValue(url.pathname===list.pathname&&one('boardID','5')&&one('bbsMode','view')&&id('key')&&one('cate',q.get('cate')),'bad_detail_url');break;
    case 'kkot':
      requireValue(url.pathname===list.pathname.replace(/\/list$/,'/read')&&one('boardManagementNo',q.get('boardManagementNo'))&&id('boardNo')&&one('menuNo',q.get('menuNo'))&&one('menuLevel',q.get('menuLevel')),'bad_detail_url');break;
    case 'kgu':
      requireValue(url.pathname===list.pathname.replace('List.do','View.do')&&one('bbsNo',q.get('bbsNo'))&&id('nttNo')&&one('key',q.get('key')),'bad_detail_url');break;
    case 'k2':
      requireValue(new RegExp('^/bbs/'+config.site+'/'+config.board+'/[1-9]\\d{0,19}/artclView\\.do$').test(url.pathname)&&!url.search,'bad_detail_url');break;
    case 'kosin':
      requireValue(url.pathname===list.pathname&&one('pCode',q.get('pCode'))&&one('mode','view')&&id('idx'),'bad_detail_url');break;
    case 'gnu':
      requireValue(url.pathname===list.pathname&&one('bo_table',q.get('bo_table'))&&id('wr_id'),'bad_detail_url');break;
    default: throw new SourceError('unverified_list_route');
  }
  for(const [k,v] of p)requireValue(!/^(act|mode|action)$/i.test(k)||!/^(fdn|download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout)$/i.test(v),'not_a_notice');
}
export function normalizeRound5Univ1Identity(source,url,requireValue=need) {
  const config=configFor(source,requireValue);
  if(!config||url.href===source.url)return;
  detailRoute(source,url,config,requireValue);
  const keys={cms:['mCode','mode','mgr_seq','board_seq'],jnu:['boardID','bbsMode','key'],kkot:['boardManagementNo','boardNo'],kgu:['bbsNo','nttNo'],k2:[],kosin:['pCode','mode','idx'],gnu:['bo_table','wr_id']}[config.family];
  const params=new URLSearchParams(keys.map(k=>[k,url.searchParams.get(k)]));
  url.search=params;url.searchParams.sort();
}
function rowLink(source, raw, config, requireValue) {
  if(config.family==='k2'&&/^javascript:/i.test(raw)) {
    const match=requireValue(/^javascript:jf_viewArtcl\('([a-z]+)',\s*'([1-9]\d*)',\s*'([1-9]\d{0,19})'\);?$/.exec(raw),'bad_detail_url');
    requireValue(match[1]===config.site&&match[2]===config.board,'bad_detail_url');
    return '/bbs/'+match[1]+'/'+match[2]+'/'+match[3]+'/artclView.do';
  }
  // Reviewed lists publish external resources directly as title links.
  // These rows have no school-hosted article; never send requests to them.
  if(source.id==='ks_main'&&[
    'https://apps.ks.ac.kr/profappl/servlet/profappl1.Manager?cmd=notice',
    'https://apps.ks.ac.kr/eprofappl/eprofappl/index.jsp',
  ].includes(raw))return null;
  if(source.id==='ks_academic'&&/^https:\/\/app\.notion\.com\/p\//.test(raw))return null;
  if(source.id==='kduniv_recruit'&&/^https:\/\/www\.kangwon\.ac\.kr\/ko\/bbs\/716\/detail\.do\?pstSn=[1-9]\d*$/.test(raw))return null;
  return raw;
}
function isArticleAnchor(config, raw) {
  if(config.family==='gnu')return /[?&]wr_id=/.test(raw);
  return true;
}
export function parseRound5Univ1Html(source, document, {notice,schoolURL,requireValue}) {
  const config=configFor(source,requireValue);if(!config)return null;
  const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].some(h=>text(h)==='제목'));
  requireValue(tables.length===1,'missing_table');
  const table=tables[0], headers=[...table.querySelectorAll('thead th')].map(text);
  const titleIndex=headers.indexOf('제목'),dateIndex=headers.findIndex(h=>dateHeaders.test(h));
  requireValue(titleIndex>=0&&dateIndex>=0&&headers.filter(h=>dateHeaders.test(h)).length===1,'table_changed');
  if(config.family==='jnu') {
    const selected=[...document.querySelectorAll('select[name=searchCate] option[selected]')];
    requireValue(selected.length===1&&selected[0].getAttribute('value')===new URL(source.url).searchParams.get('cate'),'category_filter_not_exclusive');
  }
  const rows=[...table.querySelectorAll('tbody tr')];
  requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
  const items=[];
  for(const row of rows) {
    const cells=[...row.children];
    requireValue(cells.length===headers.length&&cells.every(x=>x.localName==='td'),'table_changed');
    const anchors=[...cells[titleIndex].querySelectorAll('a[href]')].filter(a=>isArticleAnchor(config,a.getAttribute('href')));
    requireValue(anchors.length===1,'missing_link');
    const a=anchors[0], raw=a.getAttribute('href');
    const href=rowLink(source,raw,config,requireValue);
    const date=text(cells[dateIndex]);requireValue(publicationDate(date),'bad_date');
    if(href===null)continue;
    const url=schoolURL(source,href,{stripSession:true});
    if(source.id==='kgu_main'&&url.searchParams.has('sf.pnos')){
      const filters=url.searchParams.getAll('sf.pnos');
      requireValue(filters.length===2&&filters.includes('1073')&&filters.includes('888'),'bad_detail_url');
      url.searchParams.delete('sf.pnos');
    }
    detailRoute(source,url,config,requireValue);
    const title=a.cloneNode(true);title.querySelectorAll(badges).forEach(x=>x.remove());
    const cleaned=text(title);requireValue(cleaned&&cleaned.length<=1000,'bad_title');
    items.push(notice(source,[source.id],cleaned,url.href,date));
  }
  requireValue(items.length>0,'unexpected_count');return items;
}
export function assertPublicRound5Univ1Page(document,body) {
  const first=text(document.querySelector('title'))+' '+text(document.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(first),'blocked');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(text(document.querySelector('title'))),'login_wall');
  need(!(document.querySelector('input[type=password]')&&document.querySelectorAll('tr').length<3),'login_wall');
  need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
  need(!([...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv')))),'unexpected_redirect');
}
function standaloneNotice(source,channel_ids,title,href,date) {
  const url=schoolURL(source,href,{stripSession:true});
  const original_url=url.href;
  need(original_url.length<=2048&&title&&title.length<=1000,'bad_detail_url');
  normalizeRound5Univ1Identity(source,url);
  return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  need(configFor(source)&&pageUrl===source.url,'unverified_list_route');
  const document=parseHTML(body).document;
  assertPublicRound5Univ1Page(document,body);
  const items=parseRound5Univ1Html(source,document,{notice:standaloneNotice,schoolURL,requireValue:need});
  const merged=new Map();mergeNotices(merged,items);
  return {items:[...merged.values()],nextUrl:null};
}
