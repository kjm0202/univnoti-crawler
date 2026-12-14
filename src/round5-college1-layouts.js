import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { schoolURL, publicationDate, mergeNotices, SourceError } from './parser.js';

// Exact reviewed board routes and identity scope.
export const college1Routes = Object.freeze({
  "csj_main": {
    "school": "가톨릭상지대학교",
    "url": "https://www.csj.ac.kr/content/06community_/01_01.php",
    "family": "csj",
    "stable": {},
    "detailPath": "/content/06community_/01_01.php"
  },
  "csj_recruit": {
    "school": "가톨릭상지대학교",
    "url": "https://www.csj.ac.kr/content/06community_/05_01.php",
    "family": "csj",
    "stable": {},
    "detailPath": "/content/06community_/05_01.php"
  },
  "kit_campus": {
    "school": "경남정보대학교",
    "url": "https://www.kit.ac.kr/api/bbs/11/list?",
    "family": "kit",
    "stable": {},
    "detailPath": "/life/notice/campus",
    "board": "11",
    "boardUrl": "https://www.kit.ac.kr/life/notice/campus"
  },
  "kit_fees": {
    "school": "경남정보대학교",
    "url": "https://www.kit.ac.kr/api/bbs/13/list?",
    "family": "kit",
    "stable": {},
    "detailPath": "/life/notice/fees",
    "board": "13",
    "boardUrl": "https://www.kit.ac.kr/life/notice/fees"
  },
  "kit_hire": {
    "school": "경남정보대학교",
    "url": "https://www.kit.ac.kr/api/bbs/15/list?",
    "family": "kit",
    "stable": {},
    "detailPath": "/life/notice/hire",
    "board": "15",
    "boardUrl": "https://www.kit.ac.kr/life/notice/hire"
  },
  "kit_external": {
    "school": "경남정보대학교",
    "url": "https://www.kit.ac.kr/api/bbs/16/list?",
    "family": "kit",
    "stable": {},
    "detailPath": "/life/notice/external",
    "board": "16",
    "boardUrl": "https://www.kit.ac.kr/life/notice/external"
  },
  "kbc_main": {
    "school": "경북전문대학교",
    "url": "https://www.kbc.ac.kr/kor/CMS/Board/Board.do?mCode=MN112",
    "family": "cms",
    "stable": {
      "mCode": "MN112",
      "mgr_seq": "117"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "kbc_academic": {
    "school": "경북전문대학교",
    "url": "https://www.kbc.ac.kr/kor/CMS/Board/Board.do?mCode=MN113",
    "family": "cms",
    "stable": {
      "mCode": "MN113",
      "mgr_seq": "118"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "kbc_jobs": {
    "school": "경북전문대학교",
    "url": "https://job.kbc.ac.kr/job/CMS/Board/Board.do?mCode=MN017",
    "family": "cms",
    "stable": {
      "mCode": "MN017",
      "mgr_seq": "185"
    },
    "detailPath": "/job/CMS/Board/Board.do"
  },
  "ghu_main": {
    "school": "광주보건대학교",
    "url": "https://www.ghu.ac.kr/Notice",
    "family": "ghu",
    "stable": {},
    "detailPath": "/Notice/1/read/106071"
  },
  "ghu_bid": {
    "school": "광주보건대학교",
    "url": "https://www.ghu.ac.kr/BiddingAnnouncement",
    "family": "ghu",
    "stable": {},
    "detailPath": "/BiddingAnnouncement/1/read/106185"
  },
  "nonghyup_budget": {
    "school": "농협대학교",
    "url": "https://nonghyup.ac.kr/bbs/bbs_list.asp?tbl=present5",
    "family": "nonghyup",
    "stable": {
      "tbl": "present5"
    },
    "detailPath": "/bbs/bbs_view.asp"
  },
  "tsu_scholarship": {
    "school": "대구과학대학교",
    "url": "https://www.tsu.ac.kr/tboard/jangnotice/393",
    "family": "tsu",
    "stable": {},
    "detailPath": "/tpost/",
    "board": "393"
  },
  "tsu_service": {
    "school": "대구과학대학교",
    "url": "https://www.tsu.ac.kr/tboard/servicenotice/405",
    "family": "tsu",
    "stable": {},
    "detailPath": "/tpost/",
    "board": "405"
  },
  "tsu_main": {
    "school": "대구과학대학교",
    "url": "https://www.tsu.ac.kr/tboard/t_notice/46",
    "family": "tsu",
    "stable": {},
    "detailPath": "/tpost/",
    "board": "46"
  },
  "ddu_student": {
    "school": "대덕대학교",
    "url": "https://www.ddu.ac.kr/bbs/MN000000000111/list.htm",
    "family": "ddu",
    "stable": {},
    "detailPath": "/bbs/MN000000000111/detail.htm"
  },
  "ddu_main": {
    "school": "대덕대학교",
    "url": "https://www.ddu.ac.kr/bbs/MN000000000112/list.htm",
    "family": "ddu",
    "stable": {},
    "detailPath": "/bbs/MN000000000112/detail.htm"
  },
  "ddu_jobs": {
    "school": "대덕대학교",
    "url": "https://www.ddu.ac.kr/bbs/MN000000000113/list.htm",
    "family": "ddu",
    "stable": {},
    "detailPath": "/bbs/MN000000000113/detail.htm"
  },
  "ddu_recruit": {
    "school": "대덕대학교",
    "url": "https://www.ddu.ac.kr/bbs/MN000000000114/list.htm",
    "family": "ddu",
    "stable": {},
    "detailPath": "/bbs/MN000000000114/detail.htm"
  },
  "dst_main": {
    "school": "대전과학기술대학교",
    "url": "https://www.dst.ac.kr/kor/CMS/Board/Board.do?mCode=MN148",
    "family": "cms",
    "stable": {
      "mCode": "MN148",
      "mgr_seq": "357"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "dst_recruit": {
    "school": "대전과학기술대학교",
    "url": "https://www.dst.ac.kr/kor/CMS/Board/Board.do?mCode=MN308",
    "family": "cms",
    "stable": {
      "mCode": "MN308",
      "mgr_seq": "497"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "dst_admission": {
    "school": "대전과학기술대학교",
    "url": "https://ipsi.dst.ac.kr/ipsi/CMS/Board/Board.do?mCode=MN028",
    "family": "cms",
    "stable": {
      "mCode": "MN028",
      "mgr_seq": "7"
    },
    "detailPath": "/ipsi/CMS/Board/Board.do"
  },
  "dongnam_admission": {
    "school": "동남보건대학교",
    "url": "https://ipsi.dongnam.ac.kr/ipsi/1576/subview.do",
    "family": "dongnam",
    "stable": {},
    "detailPath": "/bbs/ipsi/307/"
  },
  "dist_main": {
    "school": "동원과학기술대학교",
    "url": "https://www.dist.ac.kr/kor/CMS/Board/Board.do?mCode=MN108",
    "family": "cms",
    "stable": {
      "mCode": "MN108",
      "mgr_seq": "64"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "dist_recruit": {
    "school": "동원과학기술대학교",
    "url": "https://www.dist.ac.kr/kor/CMS/Board/Board.do?mCode=MN109",
    "family": "cms",
    "stable": {
      "mCode": "MN109",
      "mgr_seq": "66"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "dist_scholarship": {
    "school": "동원과학기술대학교",
    "url": "https://www.dist.ac.kr/kor/CMS/Board/Board.do?mCode=MN091",
    "family": "cms",
    "stable": {
      "mCode": "MN091",
      "mgr_seq": "206"
    },
    "detailPath": "/kor/CMS/Board/Board.do"
  },
  "dist_admission": {
    "school": "동원과학기술대학교",
    "url": "https://ipsi.dist.ac.kr/ipsi/CMS/Board/Board.do?mCode=MN048",
    "family": "cms",
    "stable": {
      "mCode": "MN048",
      "mgr_seq": "1"
    },
    "detailPath": "/ipsi/CMS/Board/Board.do"
  },
  "dist_dorm": {
    "school": "동원과학기술대학교",
    "url": "https://dormitory.dist.ac.kr/dormitory/CMS/Board/Board.do?mCode=MN032",
    "family": "cms",
    "stable": {
      "mCode": "MN032",
      "mgr_seq": "37"
    },
    "detailPath": "/dormitory/CMS/Board/Board.do"
  },
  "pia_main": {
    "school": "부산예술대학교",
    "url": "https://www.pia.ac.kr/page/board/board.php?TREE_NO=1197&DEPTH=2",
    "family": "pia",
    "stable": {
      "TREE_NO": "1197",
      "DEPTH": "2",
      "Boardkey": "a017",
      "DBTable": "bbs_info01",
      "Sub_No": "0"
    },
    "detailPath": "/page/board/board.php"
  },
  "pia_jobs": {
    "school": "부산예술대학교",
    "url": "https://www.pia.ac.kr/page/board/board.php?TREE_NO=1200&DEPTH=2",
    "family": "pia",
    "stable": {
      "TREE_NO": "1200",
      "DEPTH": "2",
      "Boardkey": "a020",
      "DBTable": "bbs_info07",
      "Sub_No": "0"
    },
    "detailPath": "/page/board/board.php"
  },
  "bc_notice01": {
    "school": "부천대학교",
    "url": "https://bc.ac.kr/bcu/pr/notice01.do",
    "family": "bc",
    "stable": {},
    "detailPath": "/bcu/pr/notice01.do"
  },
  "bc_notice02": {
    "school": "부천대학교",
    "url": "https://bc.ac.kr/bcu/pr/notice02.do",
    "family": "bc",
    "stable": {},
    "detailPath": "/bcu/pr/notice02.do"
  },
  "bc_notice03": {
    "school": "부천대학교",
    "url": "https://bc.ac.kr/bcu/pr/notice03.do",
    "family": "bc",
    "stable": {},
    "detailPath": "/bcu/pr/notice03.do"
  },
  "snjc_admission": {
    "school": "서울여자간호대학교",
    "url": "https://ipsi.snjc.ac.kr/",
    "family": "snjc",
    "stable": {},
    "detailPath": "/notice/notice_view.php"
  },
  "suncheon_main": {
    "school": "순천제일대학교",
    "url": "https://suncheon.ac.kr/kor/0006/0009/",
    "family": "suncheon",
    "stable": {
      "boardId": "bbs_0000000000004047"
    },
    "detailPath": "/kor/0006/0009/"
  },
  "suncheon_bid": {
    "school": "순천제일대학교",
    "url": "https://suncheon.ac.kr/kor/0001/0009/0003/",
    "family": "suncheon",
    "stable": {
      "boardId": "bbs_0000000000000367"
    },
    "detailPath": "/kor/0001/0009/0003/"
  },
  "suncheon_admission": {
    "school": "순천제일대학교",
    "url": "https://web.suncheon.ac.kr/ipsi/0005/0001/",
    "family": "suncheon",
    "stable": {
      "boardId": "bbs_0000000000000003"
    },
    "detailPath": "/ipsi/0005/0001/"
  },
  "asc_admission": {
    "school": "안동과학대학교",
    "url": "https://ipsi.asc.ac.kr/ascc/notice.do",
    "family": "asc",
    "stable": {},
    "detailPath": "/bbs/ascc/79/"
  },
  "asc_news": {
    "school": "안동과학대학교",
    "url": "https://www.asc.ac.kr/asc/college_news/college_news.do",
    "family": "asc",
    "stable": {},
    "detailPath": "/bbs/asc/176/"
  }
});

const need = (v, code) => { if (!v) throw new SourceError(code); return v; };
const text = n => n?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const digits = /^[1-9]\d{0,19}$/;
const datePattern = /\b20\d{2}\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}(?:일|\.)?/g;
const cleanDate = (value, requireValue) => {
  const found = [...value.matchAll(datePattern)];
  requireValue(found.length === 1, 'missing_date');
  const parts = found[0][0].match(/\d+/g);
  const normalized = parts.map((p,i)=>i?p.padStart(2,'0'):p).join('-');
  requireValue(publicationDate(normalized), 'bad_date');
  return normalized;
};
const one = (root, selector, requireValue, code) => {
  const all = root.querySelectorAll(selector);
  requireValue(all.length === 1, code);
  return all[0];
};
const configFor = (source, requireValue) => {
  const c = college1Routes[source.id];
  if (!c) return null;
  requireValue(source.university_id === c.school && source.url === c.url &&
    source.channels.length === 1 && source.channels[0].id === source.id &&
    source.adapter === (c.family === 'kit' ? 'json' : 'html') &&
    (c.family !== 'kit' || source.board_url === c.boardUrl), 'unverified_list_route');
  return c;
};
const value = (url,key,requireValue,pattern=digits) => {
  const v=url.searchParams.getAll(key);
  requireValue(v.length===1 && pattern.test(v[0]),'bad_detail_url');
  return v[0];
};
const same = (url,key,expected,requireValue) =>
  requireValue(url.searchParams.getAll(key).length===1 && url.searchParams.get(key)===expected,'bad_detail_url');
const allowKeys = (url,keys,requireValue) => {
  requireValue([...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1),'bad_detail_url');
};

function piaPayload(url,c,requireValue) {
  const data=value(url,'data',requireValue,/^[A-Za-z0-9+/]+={0,2}\|\|$/);
  const decoded=Buffer.from(data.slice(0,-2),'base64');
  requireValue(decoded.toString('base64')===data.slice(0,-2),'bad_detail_url');
  const p=new URLSearchParams(decoded.toString('utf8'));
  const keys=['pagecnt','idx','letter_no','offset','search','searchstring','Boardkey','Sub_No','DBTable'];
  requireValue([...p.keys()].length===keys.length && keys.every(k=>p.getAll(k).length===1),'bad_detail_url');
  for(const k of ['Boardkey','DBTable','Sub_No'])requireValue(p.get(k)===c.stable[k],'bad_detail_url');
  requireValue(digits.test(p.get('idx')) && /^\d+$/.test(p.get('pagecnt')) && /^\d+$/.test(p.get('offset')),'bad_detail_url');
  return p.get('idx');
}

// Keep exact reader URLs for WebViews, but derive identity from the article
// identifier and its fixed official board scope, independent of page/filter state.
export function normalizeRound5College1Identity(source,url,requireValue=need) {
  const c=configFor(source,requireValue); if(!c)return;
  const list=new URL(source.url);
  if(url.href===list.href)return;
  requireValue(url.origin===list.origin && !url.hash,'bad_detail_url');
  const stable=c.stable;
  const fixed=()=>{requireValue(url.pathname===c.detailPath,'bad_detail_url');for(const [k,v] of Object.entries(stable))same(url,k,v,requireValue);};
  let params={};
  switch(c.family) {
    case 'csj':
      fixed();allowKeys(url,['proc_type','a_num','b_num','p_page','rtn_url'],requireValue);
      same(url,'proc_type','view',requireValue);
      params={proc_type:'view',b_num:value(url,'b_num',requireValue)};
      value(url,'a_num',requireValue);
      break;
    case 'kit':
      requireValue(url.pathname===new URL(c.boardUrl).pathname,'bad_detail_url');
      allowKeys(url,['command','id'],requireValue);same(url,'command','read',requireValue);
      params={command:'read',id:value(url,'id',requireValue)};break;
    case 'cms':
      fixed();allowKeys(url,['mCode','mode','mgr_seq','board_seq','page','searchKeyword','searchType'],requireValue);
      same(url,'mode','view',requireValue);
      params={...stable,mode:'view',board_seq:value(url,'board_seq',requireValue)};break;
    case 'ghu':
      requireValue(new RegExp('^'+list.pathname+'/[1-9]\\d*/read/[1-9]\\d{0,19}$').test(url.pathname)&&!url.search,'bad_detail_url');
      url.pathname=list.pathname+'/1/read/'+url.pathname.split('/').at(-1);break;
    case 'nonghyup':
      fixed();allowKeys(url,['tbl','searchpart','searchword','sort','sort2','no','page'],requireValue);
      params={...stable,no:value(url,'no',requireValue)};break;
    case 'tsu':
      requireValue(new RegExp('^/tpost/[1-9]\\d{0,19}/'+c.board+'$').test(url.pathname)&&!url.search,'bad_detail_url');break;
    case 'ddu':
      fixed();allowKeys(url,['bbscttSeq','page','pageIndex','searchCondition','searchKeyword'],requireValue);
      params={bbscttSeq:value(url,'bbscttSeq',requireValue)};break;
    case 'pia':{
      requireValue(url.pathname===c.detailPath,'bad_detail_url');allowKeys(url,['TREE_NO','DEPTH','bbs','data'],requireValue);
      same(url,'TREE_NO',stable.TREE_NO,requireValue);same(url,'DEPTH',stable.DEPTH,requireValue);same(url,'bbs','see',requireValue);
      const id=piaPayload(url,c,requireValue);
      const data=new URLSearchParams({pagecnt:'0',idx:id,letter_no:'0',offset:'0',search:'',searchstring:'',Boardkey:stable.Boardkey,Sub_No:stable.Sub_No,DBTable:stable.DBTable});
      params={TREE_NO:stable.TREE_NO,DEPTH:stable.DEPTH,bbs:'see',data:Buffer.from(data.toString()).toString('base64')+'||'};break;}
    case 'bc':
      fixed();allowKeys(url,['mode','articleNo','article.offset','articleLimit','srSearchVal','srSearchKey','srCategoryId'],requireValue);
      same(url,'mode','view',requireValue);params={mode:'view',articleNo:value(url,'articleNo',requireValue)};break;
    case 'snjc':
      fixed();allowKeys(url,['SEQ_IDX'],requireValue);params={SEQ_IDX:value(url,'SEQ_IDX',requireValue)};break;
    case 'suncheon':
      fixed();allowKeys(url,['boardId','mode','cntId','category','pageIdx','searchKeyword','searchCondition'],requireValue);
      same(url,'mode','view',requireValue);params={...stable,mode:'view',cntId:value(url,'cntId',requireValue)};break;
    case 'asc':case 'dongnam':
      requireValue(url.pathname.startsWith(c.detailPath) && /^[1-9]\d{0,19}\/artclView\.do$/.test(url.pathname.slice(c.detailPath.length))&&!url.search,'bad_detail_url');break;
    default:throw new SourceError('unverified_list_route');
  }
  url.search=new URLSearchParams(params).toString();url.searchParams.sort();
}

function checkDetail(source, href, helpers) {
  const u=helpers.schoolURL(source,href,{stripSession:true});
  normalizeRound5College1Identity(source,new URL(u.href),helpers.requireValue);
  helpers.requireValue(u.href!==source.url && !u.hash,'bad_detail_url');
  return u.href;
}

const tableLayouts = {
  csj: ['.table_blist table','td.title a[href]','td.date'],
  cms: ['table.bdListTbl,table.board-list-table','td.subject p.stitle a[href]','td.date'],
  ghu: ['div.board table','td.title a[href]','td.date'],
  nonghyup: ['table.boardtb','td:nth-child(2) a.board_link[href]','td:nth-child(4)'],
  tsu: ['form#fboardlist table.table','td:nth-child(2) a[href]','td:nth-child(4)'],
  ddu: ['.bs-list table','td.subject .td-txt a[href]','td.date .td-txt'],
  pia: ['.board-list01 table','td.title a[href]','td.date'],
  bc: ['.bn-list-common01 table','td.b-td-left .b-title-box a[href]','td.b-td-left .b-date'],
  suncheon: ['form#bbsForm table.bbsList','td.title a[href]','td.created'],
  dongnam: ['table.board-table','td.td-subject a[href]','td.td-date'],
  asc: ['table.board_list_tbl','td.post_info a.artclLinkView[href]','td.post_info span.write_info']
};
export function parseRound5College1Html(source,document,helpers) {
  const {notice,requireValue}=helpers,c=configFor(source,requireValue);
  if(!c || c.family==='kit')return null;
  let rows,anchorSelector,dateSelector;
  if(c.family==='snjc'){
    const root=one(document,'.main-notice',requireValue,'missing_table');
    rows=[...root.querySelectorAll('ul > li')];anchorSelector='p > a[href]';dateSelector='span';
  }else{
    const layout=tableLayouts[c.family];requireValue(layout,'unverified_list_route');
    const table=one(document,layout[0],requireValue,'missing_table');
    rows=[...table.querySelectorAll('tr')].filter(r=>r.closest('table')===table&&r.querySelector('td')&&!r.querySelector('th'));
    anchorSelector=layout[1];dateSelector=layout[2];
    if(source.id==='kbc_jobs')dateSelector='td:nth-child(5)';
  }
  requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
  return rows.flatMap(row=>{
    const a=one(row,anchorSelector,requireValue,'missing_link');
    // DIST publishes one external job portal shortcut in the notice list.
    // Do not follow or ingest that external link as a university article.
    if(source.id==='dist_main' && URL.parse(a.getAttribute('href'),source.url)?.href==='https://kbgoodjob.kbstar.com/job/GW000010.kb')return [];
    const date=one(row,dateSelector,requireValue,'missing_date');
    const title=a.cloneNode(true);
    title.querySelectorAll('.new,.new_ico,.b-new,.b-new-box,.file,.isFileIcon,script,style').forEach(n=>n.remove());
    const href=checkDetail(source,a.getAttribute('href'),helpers);
    return notice(source,[source.id],requireValue(text(title),'bad_title'),href,cleanDate(text(date),requireValue));
  });
}

export function parseRound5College1Json(source,data,helpers) {
  const {notice,requireValue}=helpers,c=configFor(source,requireValue);
  if(!c || c.family!=='kit')return null;
  const entries=data?.list?.data;
  requireValue(Array.isArray(entries)&&entries.length>0&&entries.length<=200,'missing_items');
  const result=[];
  for(const x of entries){
    requireValue(x&&typeof x==='object'&&String(x.bbs_id)===c.board&&digits.test(String(x.id))&&
      typeof x.secret==='boolean'&&typeof x.blinded==='boolean'&&Object.hasOwn(x,'deleted_at'),'bad_json_item');
    if(x.secret||x.blinded||x.deleted_at||x.rejected===true)continue;
    requireValue(typeof x.values?.title==='string'&&x.values.title.trim()&&typeof x.created_at==='string','bad_json_item');
    const u=new URL(c.boardUrl);u.search=new URLSearchParams({command:'read',id:String(x.id)});
    result.push(notice(source,[source.id],x.values.title,checkDetail(source,u.href,helpers),cleanDate(x.created_at,requireValue)));
  }
  requireValue(result.length,'missing_items');return result;
}

function standaloneNotice(source,channel_ids,rawTitle,href,date) {
  const u=schoolURL(source,href,{stripSession:true});
  const title=rawTitle.replace(/\s+/g,' ').trim();
  need(title&&title.length<=1000&&u.href.length<=2048,'bad_title');
  const original_url=u.href;normalizeRound5College1Identity(source,u);
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}

export function parseBatchPage(source,body,pageUrl=source.url) {
  const c=need(configFor(source,need),'unverified_list_route');
  need(pageUrl===source.url,'unverified_list_route');
  need(!/contrary to the web firewall|보안\s*정책에 의해.{0,35}(?:거부|차단)|접근이?\s*차단되었습니다|access denied|403\s*(?:-\s*)?forbidden/i.test(body.slice(0,4096)),'blocked');
  const helpers={notice:standaloneNotice,schoolURL,text,requireValue:need};
  let items;
  if(c.family==='kit')items=parseRound5College1Json(source,JSON.parse(body),helpers);
  else{
    const document=parseHTML(body).document;
    need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
    items=parseRound5College1Html(source,document,helpers);
  }
  need(items.length>0&&items.length<=200,'unexpected_count');
  const map=new Map();mergeNotices(map,items);return {items:[...map.values()],nextUrl:null};
}
