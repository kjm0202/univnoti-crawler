import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { publicationDate, schoolURL, SourceError, mergeNotices } from './parser.js';

const routes = {};
function add(id, school, label, category, url, family, board) {
  routes[id] = Object.freeze({school,label,category,url,family,board});
}
for (const [id,code,label,category] of [
  ['main','0701','새소식','일반'], ['academic','0702','학사정보','학사'],
  ['education','0704','교육정보','비교과/행사'], ['recruit','0705','채용/초빙','취업/인턴'],
  ['startup','0709','사업단 창업ㆍ교육','비교과/행사'],
]) add('cnu_'+id,'충남대학교',label,category,'https://plus.cnu.ac.kr/_prog/_board/?code=sub07_'+code+'&site_dvs_cd=kr&menu_dvs_cd='+code,'cnu',code);
add('donga_main','동아대학교','일반공지','일반','https://www.donga.ac.kr/community/notices','donga','bbs-61');
add('donga_academic','동아대학교','학사공지','학사','https://www.donga.ac.kr/community/academic-notices','donga','bbs-62');
for (const [id,mi,bbs,label,category] of [
  ['main','10177','2932','공지사항','일반'],['recruit','10179','2933','채용','취업/인턴'],
  ['academic','11605','3120','학사','학사'],['scholarship','16478','5849','장학','장학'],
  ['registration','16479','6253','등록','학사'],['admission','11606','1624','입학안내','기타'],
]) add('changwon_'+id,'국립창원대학교',label,category,'https://www.changwon.ac.kr/kor/na/ntt/selectNttList.do?mi='+mi+'&bbsId='+bbs,'changwon',bbs);
for (const [id,code,label,category] of [
  ['main','059','일반소식','일반'],['scholarship','060','장학안내','장학'],
  ['academic','055','학사공지사항','학사'],['admission','661','입학처 공지사항','기타'],
]) add('ut_'+id,'국립한국교통대학교',label,category,'https://www.ut.ac.kr/cop/bbs/BBSMSTR_000000000'+code+'/selectBoardList.do','ut',code);
add('kunsan_admission','국립군산대학교','입학공지','기타','https://www.kunsan.ac.kr/iphak/board/list.kunsan?boardId=BBS_0000041&menuCd=DOM_000001218001000000','kunsan','BBS_0000041');
export const round5Rescue1Routes = Object.freeze(routes);
export const round5Rescue1Candidates = () => Object.entries(routes).map(([id,r])=>({
  id, university_id:r.school,label:r.label,url:r.url,allowed_hosts:[new URL(r.url).hostname],adapter:'html',
  ...(r.family==='donga'?{max_bytes:5000000}:{}),
  channels:[{id,label:r.label,category:r.category,campus:null}],
}));
const text=n=>n?.textContent.replace(/\s+/g,' ').trim()??'';
const need=(v,e)=>{if(!v)throw new SourceError(e);return v};
const digits=/^[1-9]\d{0,19}$/;
function configFor(source,requireValue=need){
  const r=Object.hasOwn(routes,source.id)?routes[source.id]:null;
  if(!r)return null;
  requireValue(source.university_id===r.school&&source.url===r.url&&source.adapter==='html'&&
    source.allowed_hosts.length===1&&source.allowed_hosts[0]===new URL(r.url).hostname&&
    source.channels.length===1&&source.channels[0].id===source.id,'unverified_list_route');
  return r;
}
function detail(source,url,r,requireValue){
  const list=new URL(r.url),p=url.searchParams,q=list.searchParams;
  requireValue(url.origin===list.origin&&!url.hash,'bad_detail_url');
  const seen=new Map();
  for(const [key,val] of p){
    const k=key.toLowerCase();
    requireValue(!seen.has(k)||seen.get(k)===val,'bad_detail_url');
    seen.set(k,val);
    requireValue(!/^(act|mode|action|command)$/i.test(key)||!/^(fdn|download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout|update)$/i.test(val),'not_a_notice');
  }
  const one=(key,val)=>p.has(key)&&p.getAll(key).every(x=>x===val);
  const number=key=>digits.test(p.get(key)??'')&&one(key,p.get(key));
  switch(r.family){
    case 'cnu': requireValue(url.pathname===list.pathname&&one('mode','V')&&number('no')&&one('code',q.get('code'))&&one('site_dvs_cd','kr')&&one('menu_dvs_cd',r.board),'bad_detail_url');break;
    case 'donga': requireValue(new RegExp('^/article/'+r.board+'/[1-9]\\d{0,19}$').test(url.pathname)&&(!p.has('from')||one('from',list.pathname)),'bad_detail_url');break;
    case 'changwon': requireValue(url.pathname===list.pathname.replace('List.do','Info.do')&&one('mi',q.get('mi'))&&one('bbsId',r.board)&&number('nttSn'),'bad_detail_url');break;
    case 'ut': requireValue(url.pathname===list.pathname.replace('List.do','Article.do')&&number('nttId'),'bad_detail_url');break;
    case 'kunsan': requireValue(url.pathname===list.pathname.replace('list.kunsan','view.kunsan')&&one('boardId',r.board)&&one('menuCd',q.get('menuCd'))&&number('dataSid'),'bad_detail_url');break;
    default: throw new SourceError('unverified_list_route');
  }
}
export function normalizeRound5Rescue1Identity(source,url,requireValue=need){
  const r=configFor(source,requireValue);if(!r||url.href===source.url)return;
  detail(source,url,r,requireValue);
  const keys={cnu:['code','mode','no','site_dvs_cd'],donga:[],changwon:['bbsId','nttSn'],ut:['nttId'],kunsan:['boardId','dataSid']}[r.family];
  url.search=new URLSearchParams(keys.map(k=>[k,url.searchParams.get(k)]));
  url.searchParams.sort();
}
function cleanedTitle(a){
  const c=a.cloneNode(true);
  c.querySelectorAll('img,.new,.icon_new,.sr-only,.blind,.sound_only,script,style').forEach(x=>x.remove());
  return text(c);
}
export function parseRound5Rescue1Html(source,document,{notice,schoolURL,requireValue}){
  const r=configFor(source,requireValue);if(!r)return null;
  const items=[];
  function emit(a,href,date,title=cleanedTitle(a)){
    requireValue(publicationDate(date),'bad_date');
    requireValue(title&&title.length<=1000,'bad_title');
    const u=schoolURL(source,href,{stripSession:true});
    detail(source,u,r,requireValue);
    items.push(notice(source,[source.id],title,u.href,date));
  }
  if(r.family==='donga'){
    const boards=[...document.querySelectorAll('.widget-ssr-board-list[data-cms-board-bbs-code]')];
    requireValue(boards.length===1&&boards[0].getAttribute('data-cms-board-bbs-code')===r.board,'table_changed');
    const rows=[...boards[0].querySelectorAll('ul.skin-default-list > li.skin-default-item')];
    requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
    for(const row of rows){
      const a=requireValue(row.querySelector('a.cms-board-item-link[href]'),'missing_link');
      requireValue(row.querySelectorAll('a.cms-board-item-link').length===1,'table_changed');
      const title=requireValue(a.querySelector('.cms-board-title-cell > span:first-child'),'missing_title');
      const writer=requireValue(a.querySelector('.cms-board-writer'),'table_changed');
      const date=requireValue(writer.nextElementSibling,'bad_date');
      requireValue(date.localName==='span'&&date.nextElementSibling?.classList.contains('cms-board-hits'),'table_changed');
      // The general board has a direct shortcut to an employee recruitment
      // schedule, not a board article. Never fetch it or invent an article ID.
      if(source.id==='donga_main'&&a.getAttribute('href')==='https://dxrcrt.donga.ac.kr/employee/schedule'){
        requireValue(publicationDate(text(date)),'bad_date');continue;
      }
      emit(a,a.getAttribute('href'),text(date),cleanedTitle(title));
    }
  }else{
    const tables=[...document.querySelectorAll('table')].filter(t=>[...t.querySelectorAll('thead th')].some(x=>text(x)==='제목'));
    requireValue(tables.length===1,'missing_table');
    const table=tables[0],headers=[...table.querySelectorAll('thead th')].map(text);
    const ti=headers.indexOf('제목'),di=headers.findIndex(h=>/^(작성일|등록일|게시일|작성일자|등록일자)$/.test(h));
    requireValue(ti>=0&&di>=0&&headers.filter(h=>/^(작성일|등록일|게시일|작성일자|등록일자)$/.test(h)).length===1,'table_changed');
    const rows=[...table.querySelectorAll('tbody tr')];
    requireValue(rows.length>0&&rows.length<=200,'unexpected_count');
    for(const row of rows){
      const cells=[...row.children];
      requireValue(cells.length===headers.length&&cells.every(x=>x.localName==='td'),'table_changed');
      const selector={cnu:'a[href]',changwon:'a.nttInfoBtn[data-id]',ut:'.list_subject .link > a[href]',kunsan:'a[href]'}[r.family];
      const as=[...cells[ti].querySelectorAll(selector)];
      if(r.family==='ut'&&as.length===0){
        // The public list renders some rows as read-only POST forms. The
        // same article endpoint also accepts the documented public GET link.
        const forms=[...cells[ti].querySelectorAll('.list_subject .link > form')];
        requireValue(forms.length===1,'missing_link');
        const form=forms[0];
        requireValue(form.getAttribute('method')?.toLowerCase()==='post','bad_detail_url');
        const u=schoolURL(source,form.getAttribute('action'),{stripSession:true});
        requireValue(u.pathname===new URL(source.url).pathname.replace('List.do','Article.do')&&!u.search&&!u.hash,'bad_detail_url');
        const hidden=name=>{
          const fields=[...form.querySelectorAll('input[type=hidden]')].filter(n=>n.getAttribute('name')===name);
          requireValue(fields.length===1&&fields[0].hasAttribute('value'),'table_changed');return fields[0].getAttribute('value');
        };
        requireValue(hidden('bbsId')==='BBSMSTR_000000000'+r.board,'bad_detail_url');
        for(const k of ['nttId','kind','mno','pageIndex'])u.searchParams.set(k,hidden(k));
        u.searchParams.set('searchCnd','');u.searchParams.set('searchWrd','');
        const submits=[...form.querySelectorAll('input[type=submit]')];
        requireValue(submits.length===1,'missing_title');
        emit(submits[0],u.href,text(cells[di]),submits[0].getAttribute('value')?.replace(/\s+/g,' ').trim());
        continue;
      }
      requireValue(as.length===1,'missing_link');
      const a=as[0];let href=a.getAttribute('href');
      if(r.family==='changwon'){
        const id=a.getAttribute('data-id');
        requireValue(digits.test(id??'')&&href==='javascript:','bad_detail_url');
        const u=new URL(source.url);u.pathname=u.pathname.replace('List.do','Info.do');u.searchParams.set('nttSn',id);href=u.href;
      }
      emit(a,href,text(cells[di]));
    }
  }
  requireValue(items.length>0,'unexpected_count');return items;
}
export function assertRescue1PublicPage(doc,body){
  const first=text(doc.querySelector('title'))+' '+text(doc.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(first),'blocked');
  need(![...doc.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(text(doc.querySelector('title'))),'login_wall');
  need(!(doc.querySelector('input[type=password]')&&doc.querySelectorAll('tr').length<3),'login_wall');
  need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&doc.querySelectorAll('tr').length<3),'netfunnel_gate');
  need(!([...doc.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv')))),'unexpected_redirect');
  need(!(doc.querySelector('iframe[src*="captcha"],#cf-challenge-running,form[action*="challenge"],.g-recaptcha')&&doc.querySelectorAll('tr').length<3),'blocked');
}
function standaloneNotice(source,channel_ids,title,href,date){
  const url=schoolURL(source,href,{stripSession:true}),original_url=url.href;
  need(original_url.length<=2048,'bad_detail_url');
  normalizeRound5Rescue1Identity(source,url);
  return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,original_url,published_at:publicationDate(date),channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url){
  need(configFor(source)&&pageUrl===source.url,'unverified_list_route');
  const doc=parseHTML(body).document;
  assertRescue1PublicPage(doc,body);
  const items=parseRound5Rescue1Html(source,doc,{notice:standaloneNotice,schoolURL,requireValue:need});
  const merged=new Map();mergeNotices(merged,items);
  return {items:[...merged.values()],nextUrl:null};
}
