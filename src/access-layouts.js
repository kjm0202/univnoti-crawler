import { isRound6B3ReviewedMenuKey } from './round6-b3-layouts.js';

// Public CMS layouts shared by boards whose homepages also contain login forms.
// Explicit school, list path and article route checks precede metadata extraction.
const kboards = {
  ukp_main: ['김포대학교','ukp.ac.kr','/홍보센터/대학소식/공지사항'],
  ukp_academic: ['김포대학교','ukp.ac.kr','/이용가이드/학사정보/학사공지'],
  dyu_main: ['동양대학교','www.dyu.ac.kr','/plaza/news/news-inform/'],
  dyu_academic: ['동양대학교','www.dyu.ac.kr','/plaza/news/study-inform/'],
  dyu_scholarship: ['동양대학교','www.dyu.ac.kr','/plaza/news/encourage-inform/'],
  grad_nk_main: ['북한대학원대학교','nk.ac.kr','/대학생활/공지사항/'],
};
const wordpress = {
  ck_general: '/archives/category/ck-notice/notice',
  ck_academic: '/archives/category/ck-notice/bachelor',
};
const numbered = {bhu_main:'11',bhu_academic:'27'};
const encodedBoards = {
  gumi_main: ['gum1545994986','notice'],
  gumi_academic: ['gum1545994992','schoolnotice'],
};
const phpBoards = {bist_main:['noticemain','293'],bist_academic:['haksaNotice','220']};
const globalBoards = {global_main:'/user/nd61807.do',global_academic:'/user/nd1930.do'};
const jiniBoards = {yu_news:'/main/intro/yu-news.do',yu_academic:'/main/bachelor/bachelor-guide.do'};

export function needsKBoardDates(source) {
  const [school,host,path]=kboards[source.id]??[];
  const list=new URL(source.url);
  return Boolean(path && source.university_id===school && list.hostname===host &&
    decodeURIComponent(list.pathname)===path && !list.search);
}

// The official Naju navigation uses case-sensitive sID as a public menu code.
// Do not confuse this exact documented menu with arbitrary SID session values.
export function isReviewedMenuKey(source, url, key) {
  return isRound6B3ReviewedMenuKey(source, url, key) || source.id==='naju_main' && source.university_id==='나주대학교' &&
    url.hostname==='www.naju.ac.kr' && url.pathname==='/board.jsp' && key==='sID' &&
    url.searchParams.getAll(key).length===1 && url.searchParams.get(key)==='0703';
}

function encodedArticle(source, url, requireValue) {
  const [nav,board]=encodedBoards[source.id];
  requireValue(source.university_id==='구미대학교' && url.hostname==='www.gumi.ac.kr' &&
    url.pathname==='/pages/sub.htm' && url.searchParams.get('mode')==='view' &&
    [...url.searchParams.keys()].every(k=>['mode','mv_data'].includes(k)) &&
    url.searchParams.getAll('mv_data').length===1,'bad_detail_url');
  const raw=url.searchParams.get('mv_data');
  requireValue(raw.length<=1800 && /^[A-Za-z0-9+/]+={0,2}\|\|$/.test(raw),'bad_detail_url');
  const encoded=raw.slice(0,-2), bytes=Buffer.from(encoded,'base64');
  requireValue(bytes.toString('base64')===encoded,'bad_detail_url');
  const fields=new URLSearchParams(bytes.toString('utf8'));
  const keys=['idx','startPage','listNo','table','nav_code','code','search_item','search_order','order_list','list_scale','view_level','view_cate','view_cate2'];
  requireValue([...fields.keys()].every(k=>keys.includes(k) && fields.getAll(k).length===1) &&
    /^[1-9]\d{0,19}$/.test(fields.get('idx')??'') && fields.get('table')==='cs_bbs_data' &&
    fields.get('nav_code')===nav && fields.get('code')===board,'bad_detail_url');
  return fields;
}

export function normalizeAccessIdentity(source, url, requireValue) {
  if(jiniBoards[source.id] && source.university_id==='영남대학교' && url.hostname==='www.yu.ac.kr' &&
      url.pathname===jiniBoards[source.id] && url.searchParams.get('mode')==='view') {
    url.searchParams.delete('srYearMonth');
    url.searchParams.delete('ref');
  }
  if(source.id==='cau_main' && source.university_id==='중앙대학교' && url.hostname==='www.cau.ac.kr' &&
      url.pathname==='/cms/FR_CON/BoardView.do' && url.searchParams.get('MENU_ID')==='100' &&
      url.searchParams.get('SITE_NO')==='2' && url.searchParams.get('BOARD_SEQ')==='4' &&
      /^[1-9]\d*$/.test(url.searchParams.get('BBS_SEQ')??'')) {
    for(const key of ['CONTENTS_NO','P_TAB_NO','TAB_NO','BOARD_CATEGORY_NO','pageNo'])url.searchParams.delete(key);
  }
  const [school,host,path]=kboards[source.id]??[];
  if(path && source.university_id===school && url.hostname===host &&
      decodeURIComponent(url.pathname)===path && url.searchParams.get('mod')==='document' &&
      /^[1-9]\d*$/.test(url.searchParams.get('uid')??'')) {
    url.pathname=path;
    url.searchParams.delete('pageid');
  }
  if(encodedBoards[source.id] && url.searchParams.get('mode')==='view') {
    const fields=encodedArticle(source,url,requireValue);
    const stable=new URLSearchParams(['idx','table','nav_code','code'].map(key=>[key,fields.get(key)]));
    url.searchParams.set('mv_data',Buffer.from(stable.toString()).toString('base64')+'||');
  }
  const phpBoard=phpBoards[source.id];
  if(phpBoard && source.university_id==='부산과학기술대학교' && url.hostname==='www.bist.ac.kr' &&
      url.pathname==='/univ/board/view.php' && url.searchParams.get('board_id')===phpBoard[0] &&
      url.searchParams.get('menu')===phpBoard[1]) {
    for(const key of [...url.searchParams.keys()])if(!['board_id','menu','no'].includes(key))url.searchParams.delete(key);
  }
  if(source.id==='dankook_main' && source.university_id==='단국대학교' && url.hostname==='www.dankook.ac.kr' &&
      url.pathname==='/web/kor/-390' && url.searchParams.get('_dku_bbs_web_BbsPortlet_action')==='view_message') {
    url.searchParams.delete('_dku_bbs_web_BbsPortlet_cur');
    url.searchParams.delete('_dku_bbs_web_BbsPortlet_orderBy');
  }
}

export function parseAccessHtml(source, document, {notice,schoolURL,text,requireValue}) {
  const list=schoolURL(source,source.url);
  const channelIds=source.channels.map(c=>c.id);
  const jiniBoard=jiniBoards[source.id];
  if(jiniBoard){
    requireValue(source.university_id==='영남대학교' && list.origin==='https://www.yu.ac.kr' &&
      list.pathname===jiniBoard && !list.search,'bad_source');
    const compact=source.id==='yu_academic';
    const header=compact?'제목|첨부파일':'번호|제목|작성자|작성일|조회|파일';
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')===header);
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===(compact?2:6),'table_changed');
      const anchor=requireValue(row.querySelector('td.b-td-left .b-title-box > a[href]'),'missing_link');
      const detail=schoolURL(source,anchor.getAttribute('href'));
      const keys=['mode','articleNo','article.offset','articleLimit',...(compact?['srYearMonth','ref']:[])];
      requireValue(detail.origin===list.origin && detail.pathname===jiniBoard && !detail.hash &&
        detail.searchParams.get('mode')==='view' && /^[1-9]\d{0,19}$/.test(detail.searchParams.get('articleNo')??'') &&
        [...detail.searchParams.keys()].every(k=>keys.includes(k) && detail.searchParams.getAll(k).length===1) &&
        /^\d{1,8}$/.test(detail.searchParams.get('article.offset')??'') && detail.searchParams.get('articleLimit')==='10' &&
        (!compact || /^\d{4}-(?:0[1-9]|1[0-2])$/.test(detail.searchParams.get('srYearMonth')??'') && detail.searchParams.get('ref')==='calendar'), 'bad_detail_url');
      let title=anchor;
      if(compact){
        const spans=[...anchor.children];
        requireValue(spans.length===2 && spans.every(n=>n.localName==='span') && /^\d{1,8}$/.test(text(spans[0])),'title_changed');
        title=spans[1];
      }
      const date=compact?text(row.querySelector('.b-date')):text(cells[3]);
      requireValue(/^\d{4}\.\d{2}\.\d{2}$/.test(date),'missing_full_year_date');
      return notice(source,channelIds,text(title),detail.href,date);
    });
  }
  const globalBoard=globalBoards[source.id];
  if(globalBoard){
    requireValue(source.university_id==='글로벌사이버대학교' && list.hostname==='www.global.ac.kr' &&
      list.pathname===globalBoard && !list.search,'bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>{
      const h=[...t.querySelectorAll('thead th')].map(text);
      return h.length===5&&h.slice(0,3).join('|')==='번호|제목|작성일'&&h[4]==='조회수';
    });
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===5,'table_changed');
      const anchor=requireValue(cells[1].querySelector('a[href]'),'missing_link');
      const match=requireValue(/^javascript:goBoardView\('(\/user\/nd\d+\.do)','View','(\d{1,20})'\);?$/.exec(anchor.getAttribute('href')),'bad_detail_url');
      requireValue(match[1]===globalBoard && /[1-9]/.test(match[2]),'bad_detail_url');
      requireValue(!row.querySelector('.lock,img[alt*="비밀"],img[alt*="잠금"]'),'private_notice');
      const title=anchor.cloneNode(true);title.querySelectorAll('img,.new,script,style').forEach(n=>n.remove());
      return notice(source,channelIds,text(title),globalBoard+'?View&boardNo='+match[2],text(cells[2]));
    });
  }
  if(source.id==='naju_main'){
    requireValue(source.university_id==='나주대학교' && list.href==='https://www.naju.ac.kr/board.jsp?sID=0703','bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='번호|제목|파일|글쓴이|작성일|조회');
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===6,'table_changed');
      const anchor=requireValue(cells[1].querySelector('a[href]'),'missing_link');
      requireValue(!row.querySelector('.lock,img[alt*="비밀"],img[alt*="잠금"]'),'private_notice');
      const id=requireValue(/^javascript:\s*toPage\(["']([1-9]\d{0,19})["']\);?$/.exec(anchor.getAttribute('href')),'bad_detail_url')[1];
      const detail='/board.jsp?sID=0703&btype=view&bcode=NOTICE&sctype=calendar&no='+id;
      return notice(source,channelIds,text(anchor),detail,text(cells[4]));
    });
  }
  if(source.id==='dankook_main'){
    requireValue(source.university_id==='단국대학교' && list.href==='https://www.dankook.ac.kr/web/kor/-390','bad_source');
    const root=requireValue(document.querySelector('.dku-bbs-view'),'missing_table');
    const headers=[...root.querySelectorAll('.dku-list-body-item.header')];
    requireValue(headers.length===1 && [...headers[0].children].map(text).join('|')==='번호|제목|작성자|작성일|조회수|파일첨부','table_changed');
    const rows=[...root.querySelectorAll('.dku-list-body-item:not(.header)')];
    requireValue(rows.length>0,'missing_table');
    return rows.map(row=>{
      const cells=[...row.children];requireValue(cells.length===6,'table_changed');
      const anchor=requireValue(cells[1].querySelector('h4 > a[onclick]'),'missing_link');
      // The official handler's true/false flags mean public view / not password protected.
      const match=requireValue(/^_dku_bbs_web_BbsPortlet_viewMessage\(([1-9]\d{0,19}),\s*true,\s*false\)\s*;?$/.exec(anchor.getAttribute('onclick')),'private_notice');
      const detail=new URL(list);
      detail.search=new URLSearchParams({p_p_id:'dku_bbs_web_BbsPortlet',p_p_lifecycle:'0',p_p_state:'normal',p_p_mode:'view',
        _dku_bbs_web_BbsPortlet_cur:'1',_dku_bbs_web_BbsPortlet_action:'view_message',
        _dku_bbs_web_BbsPortlet_orderBy:'createDate',_dku_bbs_web_BbsPortlet_bbsMessageId:match[1]});
      const title=anchor.cloneNode(true);title.querySelectorAll('.category,img,.badge').forEach(n=>n.remove());
      return notice(source,channelIds,text(title),detail.href,text(cells[3]));
    });
  }
  const kboard=kboards[source.id];
  if(kboard){
    const [school,host,path]=kboard;
    requireValue(source.university_id===school && list.hostname===host &&
      decodeURIComponent(list.pathname)===path && !list.search, 'bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>t.querySelector('td.kboard-list-title'));
    requireValue(tables.length===1,'table_changed');
    const rows=[...tables[0].querySelectorAll('tbody tr')].filter(r=>r.querySelector('td.kboard-list-title > a[href]'));
    requireValue(rows.length>0,'missing_table');
    return rows.map(row=>{
      const cell=requireValue(row.querySelector('td.kboard-list-title'),'missing_title');
      const anchors=cell.querySelectorAll(':scope > a[href]');
      requireValue(anchors.length===1,'missing_article_link');
      const anchor=anchors[0],detail=schoolURL(source,anchor.getAttribute('href'));
      requireValue(decodeURIComponent(detail.pathname)===path && detail.searchParams.get('mod')==='document' &&
        detail.searchParams.getAll('mod').length===1 &&
        detail.searchParams.getAll('uid').length===1 && /^[1-9]\d*$/.test(detail.searchParams.get('uid')??'') &&
        [...detail.searchParams.keys()].every(k=>['uid','mod','pageid'].includes(k)) &&
        (!detail.searchParams.has('pageid')||/^[1-9]\d*$/.test(detail.searchParams.get('pageid'))),'bad_detail_url');
      const title=anchor.cloneNode(true);
      title.querySelectorAll('.kboard-comments-count,.kboard-icon-lock,.kboard-new-document,.kboard-default-new-notify,.new').forEach(n=>n.remove());
      requireValue(!anchor.querySelector('.kboard-icon-lock'),'private_notice');
      return notice(source,channelIds,text(title),detail.href,text(requireValue(row.querySelector('td.kboard-list-date'),'missing_date')));
    });
  }
  const encodedBoard=encodedBoards[source.id];
  if(encodedBoard){
    requireValue(source.university_id==='구미대학교' && list.hostname==='www.gumi.ac.kr' &&
      list.pathname==='/pages/sub.htm' && list.searchParams.get('nav_code')===encodedBoard[0] &&
      [...list.searchParams.keys()].every(k=>k==='nav_code'),'bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='번호|제목|첨부|작성자|등록일|조회');
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===6,'table_changed');
      const anchor=requireValue(cells[1].querySelector('a[href]'),'missing_link');
      const detail=schoolURL(source,anchor.getAttribute('href'));
      encodedArticle(source,detail,requireValue);
      const title=anchor.cloneNode(true);title.querySelectorAll('.new,.file,script,style').forEach(n=>n.remove());
      return notice(source,channelIds,text(title),detail.href,text(cells[4]));
    });
  }
  const wp=wordpress[source.id];
  if(wp){
    requireValue(source.university_id==='청강문화산업대학교' && list.hostname==='www.ck.ac.kr' && list.pathname===wp && !list.search,'bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='번호|제목|작성일|작성자');
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===4,'table_changed');
      const links=[...cells[1].querySelectorAll('a[href]')].filter(a=>/^\/archives\/[1-9]\d*$/.test(schoolURL(source,a.getAttribute('href')).pathname));
      requireValue(links.length===1,'missing_article_link');
      const detail=schoolURL(source,links[0].getAttribute('href'));requireValue(!detail.search,'bad_detail_url');
      const title=links[0].cloneNode(true);title.querySelectorAll('i,.new,.screen-reader-text').forEach(n=>n.remove());
      return notice(source,channelIds,text(title),detail.href,text(cells[2]));
    });
  }
  const phpBoard=phpBoards[source.id];
  if(phpBoard){
    requireValue(source.university_id==='부산과학기술대학교' && list.hostname==='www.bist.ac.kr' &&
      list.pathname==='/univ/board/list.php' && list.searchParams.get('board_id')===phpBoard[0] &&
      list.searchParams.get('menu')===phpBoard[1],'bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='번호|제목|작성자|첨부파일|등록일|조회');
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===6,'table_changed');
      const anchor=requireValue(cells[1].querySelector('a[href]'),'missing_link');
      const detail=schoolURL(source,anchor.getAttribute('href'));
      requireValue(detail.pathname==='/univ/board/view.php' && detail.searchParams.get('board_id')===phpBoard[0] &&
        detail.searchParams.get('menu')===phpBoard[1] && /^[1-9]\d{0,19}$/.test(detail.searchParams.get('no')??'') &&
        ['no','board_id','menu'].every(k=>detail.searchParams.getAll(k).length===1) &&
        [...detail.searchParams.keys()].every(k=>['board_id','menu','key','keyword','p','category','child','search','sel_type','no'].includes(k)), 'bad_detail_url');
      requireValue(!anchor.getAttribute('onclick') && !row.querySelector('.icon-lock'),'private_notice');
      return notice(source,channelIds,text(anchor),detail.href,text(cells[4]));
    });
  }
  const board=numbered[source.id];
  if(board){
    requireValue(source.university_id==='부산보건대학교' && list.hostname==='www.bhu.ac.kr' && list.pathname==='/www/board/'+board && !list.search,'bad_source');
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].map(text).join('|')==='순번|제목|작성자|작성일|조회수');
    requireValue(tables.length===1,'table_changed');
    return [...tables[0].querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.children];requireValue(cells.length===5&&cells[0].tagName==='TH','table_changed');
      const anchor=requireValue(cells[1].querySelector('a[href]'),'missing_link');
      const detail=schoolURL(source,anchor.getAttribute('href'));
      requireValue(new RegExp('^/www/boardview/'+board+'/[1-9]\\d*$').test(detail.pathname)&&!detail.search,'bad_detail_url');
      return notice(source,channelIds,text(anchor),detail.href,text(cells[3]));
    });
  }
  return null;
}
