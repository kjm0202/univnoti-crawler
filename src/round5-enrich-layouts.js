import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { decode } from 'html-entities';
import { parsePage, publicationDate, schoolURL, paginationKey, mergeNotices, SourceError } from './parser.js';
import { parsePublicRowForm } from './directory-layouts.js';

const need = (v, code) => { if (!v) throw new SourceError(code); return v; };
const txt = n => n?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const numeric = /^[1-9]\d{0,19}$/;
const exact = (n, selector, requireValue, code='table_changed') => {
  const nodes = n.querySelectorAll(selector);
  requireValue(nodes.length === 1, code);
  return nodes[0];
};
const clean = (node, selector) => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll(selector).forEach(n => n.remove());
  return txt(copy);
};
const custom = new Map();
const add = (id, school, url, family, extra={}) => custom.set(id, {school,url,family,...extra});
for (const [id, n] of [['academic',9],['career',4],['scholarship',8]])
  add('hannam_'+id,'한남대학교','https://www.hannam.ac.kr/kor/community/community_01_'+n+'.html','hannam');
for (const [id, code] of [['academic','anotice'],['career','jobnotice'],['events','evtboard']])
  add('silla_'+id,'신라대학교','https://www.silla.ac.kr/ko/index.php?pCode='+code+'&mode=list','silla');
for (const [id, mid, bid] of [['academic','a10301000000','0007'],['scholarship','a10302000000','0008'],['extracurricular','a10303000000','0009'],['recruit','a10504070000','0447']])
  add('joongbu_'+id,'중부대학교','https://www.joongbu.ac.kr/board.es?mid='+mid+'&bid='+bid,'joongbu');
for (const [id, code, board] of [['scholarship','03','106'],['recruit','04','107'],['general','01','104']])
  add('bnue_'+id,'부산교육대학교','https://www.bnue.ac.kr/board/community01_'+code,'bnue',{boardId:'BOARD_000000'+board});
add('bufs_scholarship','부산외국어대학교','https://www.bufs.ac.kr/bbs/board.php?bo_table=notice_sch','bufs');
for (const [id, code, menu] of [['academic','000210','notice_university'],['scholarship','000219','scholar_notice'],['recruit','000209','notice_job']])
  add('cje_'+id,'청주교육대학교','https://www.cje.ac.kr/web/board/ajax/list.do?menu_cd='+code+'&searchData=contdata&searchText=&currentPage=1','cje',{menu});
for (const [id, board, query] of [['general','000000000031',''],['registration','000000000052','?cmsNoStr=35'],['scholarship','000000000042','?cmsNoStr=43'],['recruit','000000000689',''],['education','000000007002','']])
  add('sangji_'+id,'상지대학교','https://www.sangji.ac.kr/prog/bbsArticle/BBSMSTR_'+board+'/list.do'+query,'sangji');
for (const [id,no,bbs] of [['academic','11699','BRD0617'],['scholarship','11700','BRD0618'],['volunteer','11701','BRD0619']])
  add('hansei_'+id,'한세대학교','https://hansei.ac.kr/view.do?no='+no,'hansei',{bbs});
for (const [id,path,code] of [['scholarship','scholarship','janghak'],['volunteer','service','insung'],['recruitment','recruitment','curecruit']])
  add('cu_'+id,'대구가톨릭대학교','https://www.cu.ac.kr/plaza/notice/'+path,'cu',{code});
for (const [id,code] of [['academic','0602'],['scholarship','0603'],['career','0604']])
  add('mokwon_'+id,'목원대학교','https://www.mokwon.ac.kr/kr/html/sub06/'+code+'.html','mokwon');
for (const [id,mid] of [[5,'KWU_B04080101'],[7,'KWU_B06010201'],[8,'KWU_B06010301'],[9,'KWU_B06010401'],[11,'KWU_B06010501']])
  add('kwu_round5_'+id,'광주여자대학교','https://www.kwu.ac.kr/mod/board/list.do?MID='+mid,'kwu');

const cuFields=['idx','startPage','listNo','table','code','search_item','search_order','order_list','list_scale'];
function cuDetail(source,u,config,requireValue) {
  const list=new URL(source.url);
  requireValue(u.origin===list.origin && u.pathname===list.pathname &&
    u.searchParams.size===2 && u.searchParams.get('mode')==='view' && u.searchParams.getAll('mv_data').length===1,'bad_detail_url');
  const encoded=u.searchParams.get('mv_data');
  requireValue(/^[A-Za-z0-9+/]+={0,2}\|\|$/.test(encoded),'bad_detail_url');
  const raw=Buffer.from(encoded.slice(0,-2),'base64');
  requireValue(raw.toString('base64')===encoded.slice(0,-2),'bad_detail_url');
  const params=new URLSearchParams(raw.toString('utf8'));
  requireValue(params.size===cuFields.length && cuFields.every(k=>params.getAll(k).length===1) &&
    numeric.test(params.get('idx')) && /^\d+$/.test(params.get('startPage')) && /^\d+$/.test(params.get('listNo')) &&
    params.get('table')==='cs_bbs_data' && params.get('code')===config.code &&
    ['search_item','search_order','order_list','list_scale'].every(k=>params.get(k)===''),'bad_detail_url');
  return params;
}
export function normalizeRound5EnrichIdentity(source,url,requireValue=need) {
  const config=custom.get(source.id);
  if(config?.family==='hannam'){
    verifyRoute(source,config,requireValue);
    if(url.href===source.url)return;
    const list=new URL(source.url);
    requireValue(url.origin===list.origin && url.pathname===list.pathname &&
      url.searchParams.getAll('pPostNo').length===1 && numeric.test(url.searchParams.get('pPostNo')),'bad_detail_url');
    for(const key of ['pPageNo','pRowCount','isGongjiPostList'])url.searchParams.delete(key);
    return;
  }
  if(config?.family!=='cu')return;
  verifyRoute(source,config,requireValue);
  if(url.href===source.url)return;
  const params=cuDetail(source,url,config,requireValue);
  // The URL carries a base64-encoded list row number. It is not part of article identity.
  url.searchParams.set('mv_data',Buffer.from(new URLSearchParams({idx:params.get('idx'),table:'cs_bbs_data',code:config.code}).toString()).toString('base64')+'||');
}

function verifyRoute(source, config, requireValue) {
  requireValue(source.university_id === config.school && source.url === config.url &&
    source.allowed_hosts.length === 1 && source.allowed_hosts[0] === new URL(config.url).hostname &&
    source.channels.length === 1 && source.channels[0].id === source.id, 'unverified_list_route');
}
export function parseRound5EnrichHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const config = custom.get(source.id);
  if (!config || config.family === 'cje') return null;
  verifyRoute(source, config, requireValue);
  const list = new URL(source.url);
  const rows = selector => { const r = [...document.querySelectorAll(selector)]; requireValue(r.length > 0, 'missing_table'); return r; };
  const emit = (title, href, date) => {
    const u = schoolURL(source, href, {stripSession:true});
    requireValue(u.origin === list.origin && !u.hash && publicationDate(date), 'bad_detail_url');
    return notice(source,[source.id],title,u.href,date);
  };
  const same = (u, key) => u.searchParams.getAll(key).length === 1 && u.searchParams.get(key) === list.searchParams.get(key);
  const id = (u,key) => u.searchParams.getAll(key).length === 1 && numeric.test(u.searchParams.get(key));
  if (config.family === 'bnue') return parsePublicRowForm(source, document, {
    listUrl:source.url, boardId:config.boardId, detailPrefix:'/board/detail/'+list.pathname.split('/').at(-1)+'/',titleSelector:'td.left.title'
  }, {notice, schoolURL, text, requireValue});
  if (config.family === 'bufs') return rows('form#fboardlist table tbody tr').flatMap(row => {
    const a = exact(row,'td.td_subject a[href]',requireValue,'missing_article_link');
    const u = schoolURL(source,a.getAttribute('href'),{stripSession:true});
    requireValue(u.origin===list.origin && same(u,'bo_table') && id(u,'wr_id'),'bad_detail_url');
    if (u.pathname==='/bbs/link.php') {
      requireValue(id(u,'no') && u.searchParams.size===3,'bad_detail_url'); return [];
    }
    requireValue(u.pathname===list.pathname && u.searchParams.size===2,'bad_detail_url');
    return [emit(clean(a,'script,style,img,.new,.icon_file'),u.href,text(exact(row,'td.td_date',requireValue)))];
  });
  if (config.family === 'hansei') {
    const form = exact(document,'form[name=pst_form]',requireValue);
    for (const [key,value] of [['no',list.searchParams.get('no')],['siteId','SITE003'],['bbsId',config.bbs]])
      requireValue(exact(form,'input[name='+key+']',requireValue).getAttribute('value')===value,'unverified_detail_route');
    return rows('table.tbl01.board_type01.allCheck tbody tr').map(row=>{
      const a=exact(row,'td.title a',requireValue);
      const m=requireValue(/^javascript:show\(([1-9]\d{0,19})\);$/.exec(a.getAttribute('onclick')),'missing_link');
      requireValue(a.getAttribute('href')==='#none','bad_detail_url');
      return emit(text(a),'/view.do?no='+list.searchParams.get('no')+'&pgMode=show&pstSn='+m[1]+'&siteId=SITE003&bbsId='+config.bbs,text(exact(row,'td.date',requireValue)));
    });
  }
  if(config.family==='sangji') return rows('table.board_list tbody tr').map(row=>{
    const a=exact(row,'td.subject a[href="#view"]',requireValue);
    const m=requireValue(/^javascript:\s*fn_search_detail\('(B[0-9A-Za-z]{8,40})'\);\s*return false;?$/.exec(a.getAttribute('onclick')),'missing_link');
    const board=list.pathname.split('/').at(-2);
    const heads=[...row.closest('table').querySelectorAll('thead th')].map(text);
    const index=heads.findIndex(x=>/^(등록일|작성일|게시일|날짜|일자|작성일자|등록일자)$/.test(x));
    requireValue(index>=0 && heads.length===row.children.length,'table_changed');
    return emit(text(a),'/prog/bbsArticle/'+board+'/view.do?bbsId='+board+'&nttId='+m[1],text(row.children[index]));
  });
  if(['cu','mokwon','kwu'].includes(config.family)) {
    const table=requireValue([...document.querySelectorAll('table')].find(t=>[...t.querySelectorAll('thead th')].some(n=>text(n)==='제목')),'missing_table');
    const headers=[...table.querySelectorAll('thead th')].map(text);
    const titleIndex=headers.indexOf('제목');
    const dateIndex=headers.findIndex(h=>['등록일시','작성일','등록일','작성일자','날짜','게시일','게시일자','작성일시','입력일시','등록일자'].includes(h));
    requireValue(dateIndex>=0,'table_changed');
    return [...table.querySelectorAll('tbody tr')].map(row=>{
      const cells=[...row.querySelectorAll('td')];
      requireValue(cells.length===headers.length,'table_changed');
      const anchor=requireValue(cells[titleIndex].querySelector('a[href]'),'missing_link');
      const u=schoolURL(source,anchor.getAttribute('href'),{stripSession:true});
      if(config.family==='cu')cuDetail(source,u,config,requireValue);
      if(config.family==='mokwon')requireValue(u.pathname===list.pathname && u.searchParams.get('mode')==='V' &&
        /^[a-f0-9]{32}$/.test(u.searchParams.get('no')) && u.searchParams.getAll('no').length===1 &&
        [...u.searchParams.keys()].every(k=>['mode','no','GotoPage'].includes(k)),'bad_detail_url');
      if(config.family==='kwu')requireValue(u.pathname==='/mod/board/view.do' && same(u,'MID') && id(u,'DOC_NO') &&
        [...u.searchParams.keys()].every(k=>['MID','DOC_NO','page'].includes(k)),'bad_detail_url');
      return emit(clean(anchor,'.new,.txtBox01,.cate,.b-notice,.btn_S,.p-icon,.file,script,style'),u.href,text(cells[dateIndex]));
    });
  }
  const specs = {
    hannam:['section.hnuboard .list table.simple-type tbody tr','td.txt-l a','td:nth-child(5)','span.post-label'],
    silla:['ol.isDataList.board-list-li > li','.board-li-wrap .ptitle .ptit a','.board-li-wrap .pcont .date','img,script,style'],
    joongbu:['#listView.dbody > ul','li.title a','li:nth-child(4)','.xi-new'],
  };
  const [rowSelector,anchorSelector,dateSelector,badges] = specs[config.family];
  return rows(rowSelector).map(row=>{
    const a=exact(row,anchorSelector,requireValue,'missing_link');
    const u=schoolURL(source,a.getAttribute('href'),{stripSession:true});
    if(config.family==='hannam') requireValue(u.pathname===list.pathname && id(u,'pPostNo'),'bad_detail_url');
    if(config.family==='silla') requireValue(u.pathname===list.pathname && same(u,'pCode') && u.searchParams.get('mode')==='view' && id(u,'idx'),'bad_detail_url');
    if(config.family==='joongbu') requireValue(u.pathname===list.pathname && same(u,'mid') && same(u,'bid') && u.searchParams.get('act')==='view' && id(u,'list_no'),'bad_detail_url');
    let date=text(exact(row,dateSelector,requireValue,'missing_date'));
    if(config.family==='hannam') date=requireValue(/(?:^|\s)(\d{4}-\d{1,2}-\d{1,2})$/.exec(date),'bad_date')[1];
    return emit(clean(a,badges),u.href,date);
  });
}
export function parseRound5EnrichJson(source,data,{notice,requireValue}) {
  const config=custom.get(source.id);
  if(config?.family!=='cje') return null;
  verifyRoute(source,config,requireValue);
  const list=new URL(source.url), code=list.searchParams.get('menu_cd');
  requireValue(source.board_url==='https://www.cje.ac.kr/web/board/brdList.do?menu_cd='+code &&
    Array.isArray(data?.brdList) && Array.isArray(data?.fstBrdList) &&
    data.pagingInfoVO?.currentPageNo===1,'json_schema_changed');
  return [...data.fstBrdList,...data.brdList].flatMap(row=>{
    requireValue(row?.menu_id===config.menu && ['secret_yn','private_yn','del_yn'].every(k=>[null,undefined,'','N','Y'].includes(row[k])),'json_schema_changed');
    if(['secret_yn','private_yn','del_yn'].some(k=>row[k]==='Y'))return [];
    requireValue(numeric.test(String(row.num)) && typeof row.title==='string' && typeof row.write_dt==='string' && publicationDate(row.write_dt),'json_schema_changed');
    return [notice(source,[source.id],decode(row.title),'/web/board/brdDetail.do?menu_cd='+code+'&num='+row.num,row.write_dt)];
  });
}
function standaloneNotice(source, channel_ids, title, href, date) {
  const u=schoolURL(source,href,{stripSession:true});
  need(title && title.length<=1000 && !u.hash && u.href!==source.url && u.href.length<=2048,'bad_detail_url');
  const original_url=u.href, published_at=publicationDate(date);
  need(published_at,'bad_date');
  normalizeRound5EnrichIdentity(source,u);
  for(const k of [...u.searchParams.keys()]) if(paginationKey.test(k)||/^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k))u.searchParams.delete(k);
  u.searchParams.sort();
  return {canonical_key:createHash('sha256').update(u.href).digest('hex'),title,original_url,published_at,channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  need(pageUrl===source.url,'unverified_list_route');
  const config=custom.get(source.id);
  if(!config)return parsePage(source,body,pageUrl);
  need(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(body.slice(0,4096)),'blocked');
  const helpers={notice:standaloneNotice,schoolURL,text:txt,requireValue:need};
  const doc=source.adapter==='html'?parseHTML(body).document:null;
  if(doc)need(![...doc.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  const items=doc?parseRound5EnrichHtml(source,doc,helpers):parseRound5EnrichJson(source,JSON.parse(body),helpers);
  need(items?.length>0&&items.length<=200,'unexpected_count');
  const map=new Map();mergeNotices(map,items);return {items:[...map.values()],nextUrl:null};
}
export const enrichRoutes = custom;
