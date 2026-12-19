import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { parsePage, publicationDate, schoolURL, SourceError, mergeNotices, paginationKey } from './parser.js';

// Board routes discovered from the existing official list navigation.
export const enrich1Routes = Object.freeze({
  "snu_employment": {
    "school": "서울대학교",
    "url": "https://www.snu.ac.kr/snunow/notice/job-openings",
    "family": "snu",
    "base": "snu_main"
  },
  "korea_scholarship": {
    "school": "고려대학교",
    "url": "https://www.korea.ac.kr/ko/568/subview.do",
    "family": "korea",
    "base": "korea_academic",
    "board": "3"
  },
  "korea_sejong_registration": {
    "school": "고려대학교(세종)",
    "url": "https://sejong.korea.ac.kr/koreaSejong/7905/subview.do",
    "family": "table",
    "base": "korea_sejong_main"
  },
  "korea_sejong_scholarship": {
    "school": "고려대학교(세종)",
    "url": "https://sejong.korea.ac.kr/koreaSejong/7906/subview.do",
    "family": "table",
    "base": "korea_sejong_main"
  },
  "korea_sejong_events": {
    "school": "고려대학교(세종)",
    "url": "https://sejong.korea.ac.kr/koreaSejong/7904/subview.do",
    "family": "table",
    "base": "korea_sejong_main"
  },
  "dongguk_academic": {
    "school": "동국대학교",
    "url": "https://www.dongguk.edu/article/HAKSANOTICE/list",
    "family": "dongguk",
    "base": "dongguk_main"
  },
  "dongguk_scholarship": {
    "school": "동국대학교",
    "url": "https://www.dongguk.edu/article/JANGHAKNOTICE/list",
    "family": "dongguk",
    "base": "dongguk_main"
  },
  "dongguk_international": {
    "school": "동국대학교",
    "url": "https://www.dongguk.edu/article/INTEXNOTICE/list",
    "family": "dongguk",
    "base": "dongguk_main"
  },
  "dongguk_events": {
    "school": "동국대학교",
    "url": "https://www.dongguk.edu/article/BUDDHISTEVENT/list",
    "family": "dongguk",
    "base": "dongguk_main"
  },
  "dongguk_academic_events": {
    "school": "동국대학교",
    "url": "https://www.dongguk.edu/article/HAKSULNOTICE/list",
    "family": "dongguk",
    "base": "dongguk_main"
  },
  "wise_academic": {
    "school": "동국대학교(WISE)",
    "url": "https://wise.dongguk.ac.kr/article/acdnotice/list",
    "family": "dongguk",
    "base": "wise_general"
  },
  "wise_scholarship": {
    "school": "동국대학교(WISE)",
    "url": "https://wise.dongguk.ac.kr/article/servicenotice/list",
    "family": "dongguk",
    "base": "wise_general"
  },
  "wise_employment": {
    "school": "동국대학교(WISE)",
    "url": "https://wise.dongguk.ac.kr/article/jobnotice/list",
    "family": "dongguk",
    "base": "wise_general"
  },
  "wise_career_program": {
    "school": "동국대학교(WISE)",
    "url": "https://wise.dongguk.ac.kr/article/empprg/list",
    "family": "dongguk",
    "base": "wise_general"
  },
  "wise_events": {
    "school": "동국대학교(WISE)",
    "url": "https://wise.dongguk.ac.kr/article/event/list",
    "family": "dongguk",
    "base": "wise_general"
  },
  "catholic_events": {
    "school": "가톨릭대학교",
    "url": "https://www.catholic.ac.kr/ko/campuslife/notice_event.do",
    "family": "catholic_events",
    "base": "catholic_academic"
  },
  "catholic_external": {
    "school": "가톨릭대학교",
    "url": "https://www.catholic.ac.kr/ko/campuslife/notice_outside.do",
    "family": "table",
    "base": "catholic_academic"
  },
  "catholic_employment": {
    "school": "가톨릭대학교",
    "url": "https://www.catholic.ac.kr/ko/service/Job-posting.do",
    "family": "table",
    "base": "catholic_academic"
  },
  "dankook_employment": {
    "school": "단국대학교",
    "url": "https://www.dankook.ac.kr/web/kor/apply_noti",
    "family": "dankook",
    "base": "dankook_main"
  },
  "mju_general": {
    "school": "명지대학교",
    "url": "https://www.mju.ac.kr/mjukr/255/subview.do",
    "family": "mju",
    "base": "mju_academic",
    "board": "141"
  },
  "mju_scholarship": {
    "school": "명지대학교",
    "url": "https://www.mju.ac.kr/mjukr/259/subview.do",
    "family": "mju",
    "base": "mju_academic",
    "board": "145"
  },
  "mju_employment": {
    "school": "명지대학교",
    "url": "https://www.mju.ac.kr/mjukr/260/subview.do",
    "family": "mju",
    "base": "mju_academic",
    "board": "146"
  },
  "smu_employment": {
    "school": "상명대학교",
    "url": "https://www.smu.ac.kr/kor/intro/recruitment.do",
    "family": "smu",
    "base": "smu_main"
  },
  "seoultech_academic": {
    "school": "서울과학기술대학교",
    "url": "https://www.seoultech.ac.kr/service/info/matters",
    "family": "table",
    "base": "seoultech_main"
  },
  "seoultech_scholarship": {
    "school": "서울과학기술대학교",
    "url": "https://www.seoultech.ac.kr/service/info/janghak",
    "family": "table",
    "base": "seoultech_main"
  },
  "seoultech_employment": {
    "school": "서울과학기술대학교",
    "url": "https://www.seoultech.ac.kr/service/info/job",
    "family": "table",
    "base": "seoultech_main"
  },
  "seoultech_external": {
    "school": "서울과학기술대학교",
    "url": "https://www.seoultech.ac.kr/service/board/rec",
    "family": "table",
    "base": "seoultech_main"
  },
  "swu_academic": {
    "school": "서울여자대학교",
    "url": "https://www.swu.ac.kr/swu/743/subview.do",
    "family": "table",
    "base": "swu_main"
  },
  "swu_scholarship": {
    "school": "서울여자대학교",
    "url": "https://www.swu.ac.kr/swu/744/subview.do",
    "family": "table",
    "base": "swu_main"
  },
  "swu_events": {
    "school": "서울여자대학교",
    "url": "https://www.swu.ac.kr/swu/745/subview.do",
    "family": "table",
    "base": "swu_main"
  },
  "swu_employment": {
    "school": "서울여자대학교",
    "url": "https://www.swu.ac.kr/swu/746/subview.do",
    "family": "table",
    "base": "swu_main"
  },
  "swu_recruit": {
    "school": "서울여자대학교",
    "url": "https://www.swu.ac.kr/swu/3052/subview.do",
    "family": "table",
    "base": "swu_main"
  },
  "sungshin_academic": {
    "school": "성신여자대학교",
    "url": "https://www.sungshin.ac.kr/main_kor/11107/subview.do",
    "family": "sungshin",
    "base": "sungshin_main",
    "board": "3181"
  },
  "sungshin_scholarship": {
    "school": "성신여자대학교",
    "url": "https://www.sungshin.ac.kr/main_kor/18962/subview.do",
    "family": "sungshin",
    "base": "sungshin_main",
    "board": "4719"
  },
  "sungshin_employment": {
    "school": "성신여자대학교",
    "url": "https://www.sungshin.ac.kr/main_kor/11116/subview.do",
    "family": "sungshin",
    "base": "sungshin_main",
    "board": "3183"
  },
  "sungshin_recruit": {
    "school": "성신여자대학교",
    "url": "https://www.sungshin.ac.kr/main_kor/11117/subview.do",
    "family": "sungshin",
    "base": "sungshin_main",
    "board": "3207"
  },
  "catholic_general": {
    "school": "가톨릭대학교",
    "url": "https://www.catholic.ac.kr/ko/campuslife/notice.do?mode=list&srCategoryId=20",
    "family": "catholic_category",
    "base": "catholic_academic",
    "category": "일반"
  },
  "catholic_scholarship": {
    "school": "가톨릭대학교",
    "url": "https://www.catholic.ac.kr/ko/campuslife/notice.do?mode=list&srCategoryId=22",
    "family": "catholic_category",
    "base": "catholic_academic",
    "category": "장학"
  }
});
const text = node => node?.textContent.replace(/\s+/g,' ').trim() ?? '';
const need = (value,code) => { if (!value) throw new SourceError(code); return value; };
const digits = /^[1-9]\d{0,19}$/;
const unique = (node,selector,requireValue,code) => { const matches=node.querySelectorAll(selector); requireValue(matches.length===1,code); return matches[0]; };
const clean = (node, selectors) => {const copy=node.cloneNode(true); copy.querySelectorAll(selectors).forEach(n=>n.remove());return text(copy);};

export function parseRound4Enrich1Html(source, document, {notice,schoolURL,text,requireValue}) {
  const config=enrich1Routes[source.id];
  if (!config || config.family==='table') return null;
  requireValue(source.university_id===config.school && source.url===config.url && source.channels.length===1 && source.channels[0].id===source.id,'unverified_list_route');
  const list=new URL(source.url), channel=[source.id];
  const emit=(title,href,date)=>{const detail=schoolURL(source,href,{stripSession:true});requireValue(detail.origin===list.origin && !detail.hash && publicationDate(date),'bad_detail_url');return notice(source,channel,title,detail.href,date);};
  const rows=(selector)=>{const r=[...document.querySelectorAll(selector)];requireValue(r.length>0,'missing_table');return r;};
  switch(config.family){
    case 'dongguk': return rows('.board_list > ul > li').map(row=>{
      const a=unique(row,'a[onclick]',requireValue,'missing_link');
      const m=requireValue(/^goDetail\(([1-9]\d{0,19})\);?$/.exec(a.getAttribute('onclick')),'bad_detail_url');
      return emit(clean(unique(row,'.tit',requireValue,'missing_title'),'.mobile'),list.pathname.replace(/\/list$/,'/detail/')+m[1],text(unique(row,'.info span:first-child',requireValue,'missing_date')));
    });
    case 'korea': {
      const form=unique(document,'form#frm',requireValue,'missing_form');
      requireValue(form.getAttribute('method')?.toLowerCase()==='post' && form.getAttribute('action')==='/portalBoard/ko/portalBoardList.do' && form.querySelector('input[name="siteId"]')?.getAttribute('value')==='ko','bad_detail_url');
      const board=requireValue(config.board,'unverified_list_route');
      return rows('table.board-table.horizon10 tbody tr').map(row=>{
        const a=unique(row,'td.td-title a',requireValue,'missing_link');
        const m=requireValue(/^jf_view\('(\d{1,20})','([1-9]\d{0,19})','ko'\);?$/.exec(a.getAttribute('onclick')),'bad_detail_url');
        requireValue(board===m[2],'bad_detail_url');
        return emit(text(a),`/portalBoard/ko/${board}/${m[1]}/portalBoardView.do`,text(unique(row,'td.td-date',requireValue,'missing_date')));
      });
    }
    case 'snu':{
      const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='분류|제목|등록일');
      requireValue(tables.length===1,'table_changed');const table=tables[0];
      return [...table.querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children]; requireValue(cells.length===2 && cells[0].classList.contains('col-title') && cells[1].classList.contains('col-date'),'table_changed');
      const a=unique(cells[0],'a[href]',requireValue,'missing_link'); const detail=schoolURL(source,a.getAttribute('href'));
      requireValue(detail.pathname===list.pathname && [...detail.searchParams.keys()].sort().join(',')==='bbsidx,md' && detail.searchParams.get('md')==='v' && digits.test(detail.searchParams.get('bbsidx')),'bad_detail_url');
      return emit(text(unique(a,'span.clip',requireValue,'missing_title')),detail.href,text(cells[1]));
    });}
    case 'mju':
    case 'sungshin': {
      const board=requireValue(config.board,'unverified_list_route');
      return rows(config.family==='mju'?'table.artclTable tbody tr':'table.artclTable.artclHorNum1 tbody tr').flatMap(row=>{
        const a=unique(row,'td._artclTdTitle a.artclLinkView',requireValue,'missing_link');
        const detail=schoolURL(source,a.getAttribute('href'),{stripSession:true});
        const m=requireValue(/^\/bbs\/(main_kor|mjukr)\/(\d+)\/([1-9]\d{0,19})\/artclView\.do$/.exec(detail.pathname),'bad_detail_url');
        requireValue(m[1]===(config.family==='mju'?'mjukr':'main_kor'),'bad_detail_url');
        if (config.family === 'sungshin' && board !== '3181' && m[2] === '3181' &&
            !detail.search && !detail.hash && row.matches('tr.headline') &&
            row.querySelector('td._artclTdNum ._artclTnotice')) return [];
        requireValue(board===m[2]&&!detail.search,'bad_detail_url');
        return emit(text(unique(a,'strong',requireValue,'missing_title')),detail.href,text(unique(row,'td._artclTdRdate',requireValue,'missing_date')));
      });
    }
    case 'dankook':{
      const root=unique(document,'.dku-bbs-view',requireValue,'missing_table');
      const header=unique(root,'.dku-list-body-item.header',requireValue,'missing_table');requireValue([...header.children].map(text).join('|')==='번호|제목|작성자|작성일|조회수|파일첨부','table_changed');
      return rows('.dku-list-body-item:not(.header)').map(row=>{
        const cells=[...row.children];requireValue(cells.length===6,'table_changed');
        const a=unique(cells[1],'h4 > a[onclick]',requireValue,'missing_link');
        const m=requireValue(/^_dku_bbs_web_BbsPortlet_viewMessage\(([1-9]\d{0,19}),\s*true,\s*false\)\s*;?$/.exec(a.getAttribute('onclick')),'bad_detail_url');
        const detail=new URL(list);detail.search=new URLSearchParams({p_p_id:'dku_bbs_web_BbsPortlet',p_p_lifecycle:'0',p_p_state:'normal',p_p_mode:'view',_dku_bbs_web_BbsPortlet_cur:'1',_dku_bbs_web_BbsPortlet_action:'view_message',_dku_bbs_web_BbsPortlet_orderBy:'createDate',_dku_bbs_web_BbsPortlet_bbsMessageId:m[1]});
        return emit(clean(a,'.category,img,.badge'),detail.href,text(cells[3]));
      });
    }
    case 'catholic_category': {
      const id=list.searchParams.get('srCategoryId');
      requireValue(document.querySelector('form#searchForm input[name="srCategoryId"]')?.getAttribute('value')===id,'category_filter_not_exclusive');
      const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='번호|분류|제목|등록일|작성자|조회수');
      requireValue(tables.length===1,'table_changed');
      return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
        const cells=[...row.children];requireValue(cells.length===6&&text(cells[1])===config.category,'category_filter_not_exclusive');
        const a=unique(cells[2],'a.b-title[href]',requireValue,'missing_link');const detail=schoolURL(source,a.getAttribute('href'),{stripSession:true});
        requireValue(detail.pathname===list.pathname&&detail.searchParams.get('mode')==='view'&&digits.test(detail.searchParams.get('articleNo'))&&detail.searchParams.get('srCategoryId')===id,'bad_detail_url');
        return emit(clean(a,'.new,.txtBox01,.cate,.b-notice,.btn_S,.p-icon,.file,script,style'),detail.href,text(cells[3]));
      });
    }
    case 'catholic_events':return rows('li.b-img-con-box').map(row=>{
      const a=unique(row,'a[href*="articleNo="]',requireValue,'missing_link');
      const detail=schoolURL(source,a.getAttribute('href'),{stripSession:true});
      requireValue(detail.pathname===list.pathname && detail.searchParams.get('mode')==='view' && digits.test(detail.searchParams.get('articleNo')),'bad_detail_url');
      return emit(clean(unique(a,'.b-img-title p',requireValue,'missing_title'),'.new'),detail.href,text(unique(a,'.b-date',requireValue,'missing_date')));
    });
    case 'smu':return rows('dl.board-thumb-content-wrap').map(row=>{
      const a=unique(row,'.board-thumb-content-title a[href*="articleNo="]',requireValue,'missing_link');const detail=schoolURL(source,a.getAttribute('href'),{stripSession:true});
      requireValue(detail.pathname===list.pathname && detail.searchParams.get('mode')==='view' && digits.test(detail.searchParams.get('articleNo')),'bad_detail_url');
      return emit(clean(a,'.noti,.cate,.cmp,.new'),detail.href,text(unique(row,'.board-thumb-content-date',requireValue,'missing_date')).replace(/^작성일\s*/,''));
    });
    default: throw new SourceError('unverified_list_route');
  }
}
// SeoulTech's public link repeats nowpage as list context. Preserve the original
// GET URL for the reader while excluding that context from new-source identities.
export function normalizeRound4Enrich1Identity(source,url,requireValue=need){
  const config=enrich1Routes[source.id];
  if (!config || !source.id.startsWith('seoultech_')) return;
  requireValue(source.university_id===config.school && source.url===config.url,'unverified_list_route');
  const list=new URL(source.url);
  if(url.href===list.href)return;
  requireValue(url.origin===list.origin&&url.pathname===list.pathname&&url.searchParams.get('do')==='commonview'&&digits.test(url.searchParams.get('bidx'))&&digits.test(url.searchParams.get('bnum')),'bad_detail_url');
  url.searchParams.delete('nowpage');
}
function standaloneNotice(source,channel_ids,title,href,date){
  const url=schoolURL(source,href,{stripSession:true});need(title && title.length<=1000 && !url.hash && url.href!==source.url && url.href.length<=2048,'bad_detail_url');
  const original_url=url.href;normalizeRound4Enrich1Identity(source,url);for(const key of [...url.searchParams.keys()])if(paginationKey.test(key)||/^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(key))url.searchParams.delete(key);
  url.searchParams.sort();return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  const config=enrich1Routes[source.id];
  if(!config)return parsePage(source,body,pageUrl);
  need(source.university_id===config.school&&source.url===config.url&&pageUrl===source.url,'unverified_list_route');
  if(config.family==='table'){
    const parsed=parsePage(source,body,pageUrl);
    if(!source.id.startsWith('seoultech_'))return parsed;
    const map=new Map();mergeNotices(map,parsed.items.map(item=>standaloneNotice(source,item.channel_ids,item.title,item.original_url,item.published_at)));return {...parsed,items:[...map.values()]};
  }
  need(pageUrl===source.url,'unverified_list_route');need(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)),'blocked');
  const document=parseHTML(body).document;
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  const items=parseRound4Enrich1Html(source,document,{notice:standaloneNotice,schoolURL,text,requireValue:need});need(items.length>0&&items.length<=200,'unexpected_count');const map=new Map();mergeNotices(map,items);return {items:[...map.values()],nextUrl:null};
}
