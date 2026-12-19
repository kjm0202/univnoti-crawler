// Round 5 final2: exact public list and original routes. No page JavaScript is executed.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseHTML} from 'linkedom';
import {SourceError,schoolURL,publicationDate,paginationKey,mergeNotices,parsePage} from './parser.js';
const definitions = [
  {
    "family": "kaywon",
    "source": {
      "id": "kaywon_coss",
      "university_id": "계원예술대학교",
      "label": "COSS 공지사항",
      "url": "https://coss.kaywon.ac.kr/blog-feed.xml",
      "allowed_hosts": [
        "coss.kaywon.ac.kr"
      ],
      "adapter": "rss",
      "board_url": "https://coss.kaywon.ac.kr/updates",
      "channels": [
        {
          "id": "kaywon_coss",
          "label": "COSS 공지사항",
          "category": "비교과/행사",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "du",
    "source": {
      "id": "du_main",
      "university_id": "동서울대학교",
      "label": "공지사항",
      "url": "https://www.du.ac.kr/submenu.do?menuUrl=VYlDwaWjKSwAGszRXT2bcg%3d%3d&",
      "allowed_hosts": [
        "www.du.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "du_main",
          "label": "공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "dhc",
    "extra": "01",
    "detailPath": "/dhc/community/board_view.jsp",
    "source": {
      "id": "dhc_main",
      "university_id": "대구보건대학교",
      "label": "공지사항",
      "url": "https://www.dhc.ac.kr/dhc/community/community01.jsp?strBoardID=mNotice",
      "allowed_hosts": [
        "www.dhc.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "dhc_main",
          "label": "공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "du",
    "source": {
      "id": "du_project",
      "university_id": "동서울대학교",
      "label": "혁신지원사업 공지",
      "url": "https://www.du.ac.kr/submenu.do?menuUrl=lktmA6TpgpjUpNE2tkO4bw%3d%3d&",
      "allowed_hosts": [
        "www.du.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "du_project",
          "label": "혁신지원사업 공지",
          "category": "비교과/행사",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "dhc",
    "extra": "02",
    "detailPath": "/dhc/community/board_view.jsp",
    "source": {
      "id": "dhc_registration",
      "university_id": "대구보건대학교",
      "label": "등록금 안내",
      "url": "https://www.dhc.ac.kr/dhc/community/community02.jsp?strBoardID=RegiInfo",
      "allowed_hosts": [
        "www.dhc.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "dhc_registration",
          "label": "등록금 안내",
          "category": "학사",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "gangdong",
    "extra": "DAE_NOTICE_IMPL",
    "source": {
      "id": "gangdong_recruitment",
      "university_id": "강동대학교",
      "label": "채용공지",
      "url": "https://www.gangdong.ac.kr/gangdong/contents/MENU030103.do",
      "allowed_hosts": [
        "www.gangdong.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "gangdong_recruitment",
          "label": "채용공지",
          "category": "취업/인턴",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "dhc",
    "extra": "01",
    "detailPath": "/iphak/help/help_view.jsp",
    "source": {
      "id": "dhc_admission",
      "university_id": "대구보건대학교",
      "label": "입학공지",
      "url": "https://www.dhc.ac.kr/iphak/help/help01.jsp?strBoardID=Notice",
      "allowed_hosts": [
        "www.dhc.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "dhc_admission",
          "label": "입학공지",
          "category": "기타",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "gangdong",
    "extra": "DAE_NOTICE_BID",
    "source": {
      "id": "gangdong_bid",
      "university_id": "강동대학교",
      "label": "입찰공고",
      "url": "https://www.gangdong.ac.kr/gangdong/contents/MENU030105.do",
      "allowed_hosts": [
        "www.gangdong.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "gangdong_bid",
          "label": "입찰공고",
          "category": "기타",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "gangdong",
    "source": {
      "id": "gangdong_project",
      "university_id": "강동대학교",
      "label": "사업공고",
      "url": "https://www.gangdong.ac.kr/gangdong/contents/MENU030107.do",
      "allowed_hosts": [
        "www.gangdong.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "gangdong_project",
          "label": "사업공고",
          "category": "비교과/행사",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "doowon",
    "source": {
      "id": "doowon_bootcamp",
      "university_id": "두원공과대학교",
      "label": "부트캠프 공지사항",
      "url": "https://bootcamp.doowon.ac.kr/community/noticeList.do",
      "allowed_hosts": [
        "bootcamp.doowon.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "doowon_bootcamp",
          "label": "부트캠프 공지사항",
          "category": "비교과/행사",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "gangdong",
    "extra": "DAE_NOTICE_NOTICE",
    "source": {
      "id": "gangdong_main",
      "university_id": "강동대학교",
      "label": "공지사항",
      "url": "https://www.gangdong.ac.kr/gangdong/contents/MENU030101.do",
      "allowed_hosts": [
        "www.gangdong.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "gangdong_main",
          "label": "공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "dkc",
    "extra": "0601",
    "source": {
      "id": "dkc_main",
      "university_id": "동강대학교",
      "label": "공지사항",
      "url": "https://www.dkc.ac.kr/new_bb/boardList.php?boardNM=main20601",
      "allowed_hosts": [
        "www.dkc.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "dkc_main",
          "label": "공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "gangdong",
    "extra": "DAE_NOTICE_BACH",
    "source": {
      "id": "gangdong_academic",
      "university_id": "강동대학교",
      "label": "학사공지",
      "url": "https://www.gangdong.ac.kr/gangdong/contents/MENU030102.do",
      "allowed_hosts": [
        "www.gangdong.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "gangdong_academic",
          "label": "학사공지",
          "category": "학사",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "gangdong",
    "extra": "DAE_NOTICE_SCHO",
    "source": {
      "id": "gangdong_scholarship",
      "university_id": "강동대학교",
      "label": "장학공지",
      "url": "https://www.gangdong.ac.kr/gangdong/contents/MENU030104.do",
      "allowed_hosts": [
        "www.gangdong.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "gangdong_scholarship",
          "label": "장학공지",
          "category": "장학",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "dima",
    "source": {
      "id": "dima_main",
      "university_id": "동아방송예술대학교",
      "label": "디마소식",
      "url": "https://www.dima.ac.kr/?p=111",
      "allowed_hosts": [
        "www.dima.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "dima_main",
          "label": "디마소식",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "dima",
    "source": {
      "id": "dima_bid",
      "university_id": "동아방송예술대학교",
      "label": "입찰공고",
      "url": "https://www.dima.ac.kr/?p=207",
      "allowed_hosts": [
        "www.dima.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "dima_bid",
          "label": "입찰공고",
          "category": "기타",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "kunjang",
    "detailPath": "/home/main/board/bbsDetail.do",
    "source": {
      "id": "kunjang_main",
      "university_id": "군장대학교",
      "label": "공지사항",
      "url": "https://www.kunjang.ac.kr/home/main/board/bbsNormalList.do?encMenuId=553062474547486450322b586974745233554a6c50413d3d",
      "allowed_hosts": [
        "www.kunjang.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "kunjang_main",
          "label": "공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "bsks",
    "source": {
      "id": "bsks_home_notice",
      "university_id": "부산경상대학교",
      "label": "홈페이지 최신 공지사항",
      "url": "https://univ.bsks.ac.kr/",
      "allowed_hosts": [
        "univ.bsks.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "bsks_home_notice",
          "label": "홈페이지 최신 공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  },
  {
    "family": "motor",
    "source": {
      "id": "motor_main",
      "university_id": "아주자동차대학교",
      "label": "공지사항",
      "url": "https://www.motor.ac.kr/CmsHome/commu_01.aspx",
      "allowed_hosts": [
        "www.motor.ac.kr"
      ],
      "adapter": "html",
      "channels": [
        {
          "id": "motor_main",
          "label": "공지사항",
          "category": "일반",
          "campus": null
        }
      ]
    }
  }
];
const layouts=new Map(definitions.map(d=>[d.source.id,d]));
export const reviewDescriptors=definitions.map(d=>d.source);
const check=(v,code)=>{if(!v)throw new SourceError(code);return v;};
const txt=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const digits=/^\d{1,20}$/;
const wall=/(?:contrary to the Web firewall|보안\s*정책에 의해.{0,40}(?:거부|차단)|접근이?\s*차단되었습니다|접속이?\s*차단되었습니다|웹\s*방화벽|access denied|403\s*[-–:]?\s*forbidden|request blocked|the requested url was rejected|접근 권한이 없습니다|비정상적인 접근|사이트 접근이 제한|verify you are human|just a moment)/i;
function one(n,s,requireValue=check){const a=[...n.querySelectorAll(s)];requireValue(a.length===1,'structure_changed');return a[0];}
function dt(n,requireValue=check){const v=typeof n==='string'?n:txt(n);const m=requireValue(/^(?:(?:작성일|등록일|게시일|날짜|일자)\s*[:：]?\s*)?(\d{4}[-./]\s*\d{1,2}[-./]\s*\d{1,2}\.?)(?:\s+(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?)?$/.exec(v),'bad_date');const d=publicationDate(m[1].replace(/\s/g,''));return requireValue(d,'bad_date');}
function textTitle(n){const c=n.cloneNode(true);c.querySelectorAll('.blind,.sr-only,.sound_only,.new,.new_icon,.ico_new,.icon-new,.mobile-info,script,style').forEach(x=>x.remove());return txt(c);}
function href(source,path,query){const u=new URL(path,source.url);for(const [k,v] of Object.entries(query))if(v!==undefined)u.searchParams.set(k,v);return u.href;}
function key(u,k,v){return u.searchParams.getAll(k).length===1&&u.searchParams.get(k)===String(v);}
function idKey(u,k){return u.searchParams.getAll(k).length===1&&digits.test(u.searchParams.get(k));}
function same(source,d,requireValue=check){requireValue(isDeepStrictEqual(source,d.source),'unverified_list_route');}
function validateDetail(d,source,value,toURL=schoolURL,requireValue=check){const u=toURL(source,value,{stripSession:true}),l=new URL(source.url);requireValue(u.origin===l.origin&&!u.hash,'bad_detail_url');const seen=new Set();for(const [k,v] of u.searchParams){const kl=k.toLowerCase();requireValue(!seen.has(kl),'bad_detail_url');seen.add(kl);requireValue(!(/^(?:act|mode|action|schm|btype|viewmode)$/i.test(k)&&/^(?:download|write|delete|modify|login|logout|upload|edit)$/i.test(v)),'bad_detail_url');}
 let valid=false,keep=[];switch(d.family){
 case 'gangdong':valid=u.pathname===l.pathname&&key(u,'schM','view')&&idKey(u,'id')&&(!u.searchParams.has('notice')||(d.extra&&key(u,'notice',d.extra)));keep=['schM','id'];break;
 case 'du':valid=u.pathname==='/detail.do'&&key(u,'menuUrl',l.searchParams.get('menuUrl'))&&idKey(u,'board_seq')&&idKey(u,'row_num');keep=['menuUrl','board_seq'];break;
 case 'dhc':valid=u.pathname===d.detailPath&&key(u,'viewPgNum',d.extra)&&key(u,'strBoardID',l.searchParams.get('strBoardID'))&&idKey(u,'intSeq')&&idKey(u,'intThread')&&key(u,'intDepth','0');keep=['viewPgNum','strBoardID','intSeq','intThread','intDepth'];break;
 case 'dima':valid=u.pathname==='/'&&key(u,'p',l.searchParams.get('p'))&&key(u,'viewMode','view')&&idKey(u,'reqIdx');keep=['p','viewMode','reqIdx'];break;
 case 'doowon':valid=u.pathname==='/community/noticeDetail.do'&&idKey(u,'seq');keep=['seq'];break;
 case 'ccn':valid=u.pathname==='/Admission/board.jsp'&&key(u,'sID','02')&&key(u,'btype','view')&&key(u,'bcode','Ipsi_Notice')&&key(u,'sctype','calendar')&&idKey(u,'no');keep=['sID','btype','bcode','sctype','no'];break;
 case 'dkc':valid=u.pathname==='/new_bb/boardView.php'&&key(u,'boardNM',l.searchParams.get('boardNM'))&&idKey(u,'SEQ')&&key(u,'page',d.extra)&&key(u,'movePage','1');keep=['boardNM','SEQ'];break;
 case 'gtec':valid=u.pathname==='/cms/FrBoardCon/BoardView.do'&&key(u,'MENU_ID',l.searchParams.get('MENU_ID'))&&key(u,'SITE_NO',l.searchParams.get('SITE_NO'))&&key(u,'BOARD_SEQ',l.searchParams.get('BOARD_SEQ'))&&idKey(u,'BBS_SEQ');keep=['MENU_ID','SITE_NO','BOARD_SEQ','BBS_SEQ'];break;
 case 'kaywon':valid=/^\/post\/[^/]+\/?$/.test(u.pathname)&&!u.search;keep=[];break;
 case 'bsks':valid=/^\/notice\/view\/notice\/\d{1,20}$/.test(u.pathname)&&!u.search;keep=[];break;
 case 'motor':valid=u.pathname===l.pathname&&key(u,'T','C')&&idKey(u,'sn');keep=['T','sn'];break;
 case 'kunjang':valid=u.pathname===d.detailPath&&key(u,'encMenuId',l.searchParams.get('encMenuId'))&&/^[a-f0-9]{20,200}$/i.test(u.searchParams.get('encBbsNo')??'');keep=['encMenuId','encBbsNo'];break;
 }
 requireValue(valid,'bad_detail_url');return {u,keep};}
export function normalizeRound5Final2Identity(source,url,requireValue=check){const d=layouts.get(source.id);if(!d)return;same(source,d,requireValue);if(url.href===source.url)return;const {keep}=validateDetail(d,source,url.href,schoolURL,requireValue);for(const k of [...url.searchParams.keys()])if(!keep.includes(k))url.searchParams.delete(k);}
// This entry point also accepts an explicit draft layout during isolated review.
// Production hook below accepts only the final, exact descriptors.
export function parseDraftHtml(d,source,document,{notice,schoolURL:toURL,text,requireValue}){
 same(source,d,requireValue);let rows,make;
 switch(d.family){
 case 'gangdong':rows=[...one(document,'table.board.tb01',requireValue).querySelectorAll('tbody tr')];make=row=>{const a=one(row,'td.subj .tablist_tit > a',requireValue);const m=requireValue(/^fn_goView\('(\d{1,20})'(?:,\s*'([A-Z0-9_]+)')?\);?$/.exec(a.getAttribute('onclick')??''),'bad_detail_url');requireValue(!m[2]||m[2]===d.extra,'bad_detail_url');const dates=[...row.querySelectorAll('td.subj .add .n_mobile')].filter(n=>/\d{4}[-./]\d{1,2}[-./]\d{1,2}/.test(txt(n)));requireValue(dates.length===1,'bad_date');return [textTitle(a),href(source,new URL(source.url).pathname,{schM:'view',id:m[1],notice:m[2]}),dt(dates[0],requireValue)];};break;
 case 'du':rows=[...document.querySelectorAll('tbody tr')].filter(row=>row.querySelector('td.title.left'));make=row=>{const a=one(row,'td.title.left > a[onclick]',requireValue);const m=requireValue(/^pop_pass_open\('(\d{1,20})','([NY])',\s*(\d{1,20}),\s*(?:'([0-9]*)')?\s*\);?$/.exec(a.getAttribute('onclick')??''),'bad_detail_url');if(m[2]!=='N')return null;return [textTitle(one(a,'.title-wrapper',requireValue)),href(source,'/detail.do',{menuUrl:new URL(source.url).searchParams.get('menuUrl'),board_seq:m[1],row_num:m[3],pageNo:'1',categoryid:m[4]??''}),dt(one(row,'td.date',requireValue),requireValue)];};break;
 case 'dhc':rows=[...one(document,'table.boardTable',requireValue).querySelectorAll('tbody tr')];make=row=>{const a=one(row,'td.subject a',requireValue);const m=requireValue(/^viewArticle\('([A-Za-z0-9_]+)','(\d{1,20})','(\d{1,20})','(\d+)','([a-z_]+\.jsp)','(\d+)'\);?$/.exec(a.getAttribute('onClick')??a.getAttribute('onclick')??''),'bad_detail_url');requireValue(m[1]===new URL(source.url).searchParams.get('strBoardID')&&m[4]==='0'&&d.detailPath.endsWith('/'+m[5])&&m[6]===d.extra,'bad_detail_url');return [textTitle(a),href(source,d.detailPath,{viewPgNum:m[6],strBoardID:m[1],intSeq:m[2],intThread:m[3],intDepth:m[4]}),dt(one(row,'td.date',requireValue),requireValue)];};break;
 case 'dima':rows=[...one(document,'.bbs_box',requireValue).querySelectorAll(':scope > ul > li')];make=row=>{const a=one(row,'a[href]',requireValue);const raw=txt(one(a,'.date',requireValue));const match=requireValue(/^(\d{4}\.\d{1,2}\.\d{1,2})\s*[|│]\s*(?:Hit|조회수)\s*:\s*[\d,]+$/.exec(raw),'bad_date');return [textTitle(one(a,'.txt .tit',requireValue)),a.getAttribute('href'),dt(match[1],requireValue)];};break;
 case 'doowon':rows=[...one(document,'table.bbs_con',requireValue).querySelectorAll('tbody tr')];make=row=>{const a=one(row,'td.left .pc_line a.ellipsis',requireValue);const m=requireValue(/^doowon\.goDetail\('\/community\/noticeDetail\.do',\s*\{'params':\s*\{'seq':\s*'(\d{1,20})'\}\}\);\s*return false;$/.exec(a.getAttribute('onclick')??''),'bad_detail_url');return [textTitle(a),href(source,'/community/noticeDetail.do',{seq:m[1]}),dt(one(row,'td.wdate',requireValue),requireValue)];};break;
 case 'ccn':rows=[...one(document,'table.base',requireValue).querySelectorAll('tbody tr')];make=row=>{requireValue(row.children.length===6,'structure_changed');const a=one(row,'td.left a',requireValue);const m=requireValue(/^javascript:toPage\("(\d{1,20})"\);?$/.exec(a.getAttribute('href')??''),'bad_detail_url');return [textTitle(a),href(source,'/Admission/board.jsp',{sID:'02',btype:'view',bcode:'Ipsi_Notice',sctype:'calendar',no:m[1]}),dt(row.children[4],requireValue)];};break;
 case 'dkc':rows=[...document.querySelectorAll('div.summary')].filter(r=>r.querySelector('a.sbj'));make=row=>{const a=one(row,'a.sbj',requireValue);const u=toURL(source,a.getAttribute('href'),{stripSession:true});const l=new URL(source.url);requireValue(u.origin===l.origin&&u.pathname==='/new_bb/readcount.php'&&key(u,'boardNM',l.searchParams.get('boardNM'))&&idKey(u,'SEQ')&&u.searchParams.getAll('page').includes(d.extra)&&key(u,'movePage','1'),'bad_detail_url');const dates=[...row.querySelectorAll('ul.datalist > li')].filter(n=>/\d{4}[-./]\d{1,2}[-./]\d{1,2}/.test(txt(n)));requireValue(dates.length===1,'bad_date');return [textTitle(a),href(source,'/new_bb/boardView.php',{boardNM:l.searchParams.get('boardNM'),SEQ:u.searchParams.get('SEQ'),movePage:'1',page:d.extra}),dt(dates[0],requireValue)];};break;
 case 'bsks':rows=[...one(document,'#mBoard2 .mboard-list',requireValue).querySelectorAll(':scope > li')];make=row=>{const a=one(row,'a[href]',requireValue);return [textTitle(one(a,'.tit',requireValue)),a.getAttribute('href'),dt(one(a,'.date',requireValue),requireValue)];};break;
 case 'motor':{const data=motorData(document,requireValue);requireValue(data.TYPEPAGE==='LIST'&&data.isML==='1'&&data.isMR==='1'&&data.pageUCODE==='Body_00010512'&&data.DOMAIN==='motormain'&&Array.isArray(data.DATAE_FOOT),'structure_changed');rows=data.DATAE_FOOT;make=r=>{requireValue(r&&typeof r.IDX==='string'&&digits.test(r.IDX)&&typeof r.LINK==='string'&&typeof r.R_1_T==='string'&&typeof r.R_3==='string','bad_json_item');const m=requireValue(/^\s*(?:javascript:)?BOARDXG\.VIEW\('(\d{1,20})','[^'\r\n]*','([01])'\);return false;\s*$/.exec(r.LINK),'bad_detail_url');requireValue(m[1]===r.IDX,'bad_detail_url');if(m[2]!=='0')return null;return [r.R_1_T.replace(/\s+/g,' ').trim(),href(source,new URL(source.url).pathname,{T:'C',sn:r.IDX}),dt(r.R_3,requireValue)];};break;}
 case 'kunjang':rows=[...one(document,'ul.board-body',requireValue).querySelectorAll('li.board-item')];make=row=>{const a=one(row,'a.btn-bbs-detail',requireValue);const b=a.getAttribute('data-bbs-no');requireValue(/^[a-f0-9]{20,200}$/i.test(b??'')&&!a.getAttribute('data-mng-no'),'bad_detail_url');return [textTitle(a),href(source,d.detailPath,{encMenuId:new URL(source.url).searchParams.get('encMenuId'),encBbsNo:b}),dt(one(row,'.col-date',requireValue),requireValue)];};break;
 default:return null;
 }
 requireValue(rows.length>0&&rows.length<=200,'unexpected_count');const items=[];for(const row of rows){const t=make(row);if(t===null)continue;const [title,value,date]=t;const {u}=validateDetail(d,source,value,toURL,requireValue);requireValue(title&&title.length<=1000,'bad_title');items.push(notice(source,[source.channels[0].id],title,u.href,date));}requireValue(items.length>0,'unexpected_count');return items;
}
export function motorData(document,requireValue=check){const scripts=[...document.querySelectorAll('script')].filter(n=>/\bvar\s+TGLISTE\s*=/.test(n.textContent));requireValue(scripts.length===1,'structure_changed');const m=requireValue(/\bvar\s+TGLISTE\s*=\s*({[\s\S]*?})\s*;/.exec(scripts[0].textContent),'structure_changed');try{return JSON.parse(m[1]);}catch{throw new SourceError('bad_json_item');}}
export function parseRound5Final2Html(source,document,helpers){const d=layouts.get(source.id);return d?parseDraftHtml(d,source,document,helpers):null;}
export function parseDraftJson(d,source,data,{notice,schoolURL:toURL,requireValue}){same(source,d,requireValue);if(d.family!=='gtec')return null;const l=new URL(source.url);const rows=data?.data?.list;requireValue(Array.isArray(rows)&&rows.length>0&&rows.length<=200,'bad_json_item');const out=[];for(const r of rows){requireValue(r&&typeof r==='object'&&['N','Y'].includes(r.SECRET_YN)&&['N','Y'].includes(r.LINK_URL_YN)&&['N','Y'].includes(r.USE_YN)&&String(r.SITE_NO)===l.searchParams.get('SITE_NO')&&String(r.BOARD_SEQ)===l.searchParams.get('BOARD_SEQ')&&digits.test(String(r.BBS_SEQ)),'bad_json_item');if(r.SECRET_YN!=='N'||r.LINK_URL_YN!=='N'||r.USE_YN!=='Y')continue;requireValue(typeof r.SUBJECT==='string'&&typeof r.WRITE_DATE==='string','bad_json_item');const value=href(source,'/cms/FrBoardCon/BoardView.do',{pageNo:'1',pagePerCnt:'15',MENU_ID:l.searchParams.get('MENU_ID'),CONTENTS_NO:'',SITE_NO:r.SITE_NO,BOARD_SEQ:r.BOARD_SEQ,BBS_SEQ:r.BBS_SEQ,P_BBS_SEQ:'',SEARCH_SEQ:'',SEARCH_FLD:'',SEARCH:''});const {u}=validateDetail(d,source,value,toURL,requireValue);const title=r.SUBJECT.replace(/\s+/g,' ').trim();requireValue(title&&title.length<=1000,'bad_title');out.push(notice(source,[source.channels[0].id],title,u.href,dt(r.WRITE_DATE,requireValue)));}requireValue(out.length>0,'unexpected_count');return out;}
export function parseRound5Final2Json(source,data,helpers){const d=layouts.get(source.id);return d?parseDraftJson(d,source,data,helpers):null;}
export function blockedDocument(body,doc=parseHTML(body).document){const heading=txt(doc.querySelector('title'))+' '+txt(doc.querySelector('h1'));return wall.test(body.slice(0,4096))||wall.test(heading)||wall.test(txt(doc.body).slice(0,650))||!!doc.querySelector('meta[http-equiv="refresh" i]')||[...doc.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??''))||!!(doc.querySelector('input[type=password]')&&/로그인|login|인증/i.test(heading));}
export function parseDraftPage(d,body,pageUrl=d.source.url){const source=d.source;check(pageUrl===source.url,'unverified_list_route');if(source.adapter==='rss'){const result=parsePage(source,body,pageUrl);for(const i of result.items)validateDetail(d,source,i.original_url);return result;}
 const helpers={schoolURL,text:txt,requireValue:check,notice:(s,channel_ids,title,value,date)=>{const {u,keep}=validateDetail(d,s,value);const original_url=u.href;check(original_url.length<=2048,'bad_detail_url');for(const k of [...u.searchParams.keys()])if(!keep.includes(k)||paginationKey.test(k))u.searchParams.delete(k);u.searchParams.sort();return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};}};
 let items;if(source.adapter==='json'){check(!wall.test(body.slice(0,4096)),'blocked');items=parseDraftJson(d,source,JSON.parse(body),helpers);}else{const doc=parseHTML(body).document;check(!blockedDocument(body,doc),'blocked');items=parseDraftHtml(d,source,doc,helpers);}const unique=new Map();mergeNotices(unique,items);return {items:[...unique.values()],nextUrl:null};}
export function parseBatchPage(source,body,pageUrl=source.url){const d=layouts.get(source.id);if(!d)return parsePage(source,body,pageUrl);same(source,d);return parseDraftPage(d,body,pageUrl);}
