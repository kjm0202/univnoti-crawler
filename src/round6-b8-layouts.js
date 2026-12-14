import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { SourceError, schoolURL, publicationDate, mergeNotices } from './parser.js';

const text = n => n?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const need = (value, code) => { if (!value) throw new SourceError(code); return value; };
const numeric = /^[1-9]\d{0,19}$/;
export const round6B8Routes = Object.freeze({
  deu_main: ['동의대학교','일반공지','일반','https://www.deu.ac.kr/www/deu-notice.do','deu'],
  deu_scholarship: ['동의대학교','장학공지','장학','https://www.deu.ac.kr/www/deu-scholarship.do','deu'],
  deu_job: ['동의대학교','채용공지','취업/인턴','https://www.deu.ac.kr/www/deu-job.do','deu'],
  jvision_main: ['전주비전대학교','공지사항','일반','https://www.jvision.ac.kr/vision/main/?menu=191','jvision'],
  jvision_bid: ['전주비전대학교','입찰공고','기타','https://www.jvision.ac.kr/vision/main/?menu=193','jvision'],
  jvision_job: ['전주비전대학교','교직원 채용 공고','취업/인턴','https://www.jvision.ac.kr/vision/main/?menu=309','jvision'],
  saekyung_rise: ['세경대학교','RISE 사업단 공지사항','비교과/행사','https://rise.saekyung.ac.kr/bbs/data/list.do?menu_idx=78','rise'],
});
export function round6B8Candidates() {
  return Object.entries(round6B8Routes).map(([id,[university_id,label,category,url]])=>({
    id,university_id,label,url,allowed_hosts:[new URL(url).hostname],adapter:'html',
    channels:[{id,label,category,campus:null}],
  }));
}
function config(source, check=need) {
  const c=round6B8Routes[source.id]; if(!c)return null;
  check(source.university_id===c[0] && source.url===c[3] && source.adapter==='html' &&
    source.allowed_hosts?.length===1 && source.allowed_hosts[0]===new URL(c[3]).hostname &&
    source.channels?.length===1 && source.channels[0].id===source.id,'unverified_list_route');
  return c;
}
function detailRoute(url,c,check=need) {
  const list=new URL(c[3]), p=url.searchParams;
  check(url.origin===list.origin && !url.hash && !url.username && !url.password,'bad_detail_url');
  const eq=(key,value)=>p.getAll(key).length===1 && p.get(key)===value;
  const matches=(key,pattern)=>p.getAll(key).length===1 && pattern.test(p.get(key));
  const keys=allowed=>check([...p.keys()].every(k=>allowed.includes(k)&&p.getAll(k).length===1),'bad_detail_url');
  if(c[4]==='deu'){
    keys(['mode','articleNo','article.offset','articleLimit']);
    check(url.pathname===list.pathname && eq('mode','view') && matches('articleNo',numeric) &&
      (!p.has('article.offset')||matches('article.offset',/^\d+$/)) &&
      (!p.has('articleLimit')||matches('articleLimit',numeric)),'bad_detail_url');
    return ['mode','articleNo'];
  }
  if(c[4]==='jvision'){
    keys(['menu','mode','no','pno']);
    check(url.pathname===list.pathname && eq('menu',list.searchParams.get('menu')) && eq('mode','view') &&
      matches('no',numeric) && (!p.has('pno')||matches('pno',numeric)),'bad_detail_url');
    return ['menu','mode','no'];
  }
  keys(['menu_idx','bbs_mst_idx','data_idx']);
  check(url.pathname==='/bbs/data/view.do' && eq('menu_idx','78') &&
    eq('bbs_mst_idx','BM0000000147') && matches('data_idx',/^BD\d{10}$/),'bad_detail_url');
  return ['menu_idx','bbs_mst_idx','data_idx'];
}
export function normalizeRound6B8Identity(source,url,check=need) {
  const c=config(source,check);if(!c||url.href===source.url)return;
  const stable=detailRoute(url,c,check);
  url.search=new URLSearchParams(stable.map(k=>[k,url.searchParams.get(k)]));
  url.searchParams.sort();
}
function unique(node,selector,check) {
  const nodes=[...node.querySelectorAll(selector)]; return check(nodes.length===1&&nodes[0],'table_changed');
}
export function parseRound6B8Html(source,document,{notice,schoolURL,requireValue:check}) {
  const c=config(source,check);if(!c)return null;
  const kind=c[4], titleSelector=kind==='deu'?'td.subject a':kind==='jvision'?'td.left a':'td.cell a';
  const rows=[...document.querySelectorAll('tr')].filter(r=>r.querySelector(titleSelector));
  check(rows.length>0&&rows.length<=200,'unexpected_count');
  const result=[];
  for(const row of rows){
    const a=unique(row,titleSelector,check);
    let href=a.getAttribute('href')??'';
    if(kind==='rise'){
      const match=check(/^javascript:fn_view\('(BM0000000147)','(BD\d{10})',''\);$/.exec(href),'bad_detail_url');
      href='/bbs/data/view.do?bbs_mst_idx='+match[1]+'&data_idx='+match[2]+'&menu_idx=78';
    }
    const url=schoolURL(source,href);detailRoute(url,c,check);
    const dateNodes=[...row.querySelectorAll(kind==='jvision'?'td.mhide':'td.data')];
    const dates=kind==='jvision'?dateNodes.filter(n=>/^20\d{2}[-./]\d{1,2}[-./]\d{1,2}$/.test(text(n))):dateNodes;
    check(dates.length===1,'table_changed');
    const date=check(publicationDate(text(dates[0])),'bad_date');
    const clone=a.cloneNode(true);
    clone.querySelectorAll('img,.icNew,.blind,.sr-only').forEach(n=>n.remove());
    const title=text(clone);check(title&&title.length<=1000,'bad_title');
    result.push(notice(source,[source.id],title,url.href,date));
  }
  return result;
}
export function assertPublicRound6B8Page(document,body) {
  const heading=text(document.querySelector('title')), visible=text(document.body).slice(0,4000);
  need(!/웹\s*방화벽|access\s+denied|request\s+(?:blocked|rejected)|403\s*(?:-\s*)?forbidden|web\s*application\s*firewall|접근.{0,12}(?:차단|거부|금지)되|보안\s*정책에\s*의해|비정상적인\s*접근|captcha\s*(?:verification|required)|verify\s+(?:you are|that you are)\s+human/i.test(heading+' '+visible),'blocked');
  need(!/^(?:로그인|sign in|login)(?:\s*[|:-]|$)/i.test(heading),'login_wall');
  need(!document.querySelector('iframe[src*="captcha"],#cf-challenge-running,form[action*="challenge"],.g-recaptcha'),'blocked');
  need(![...document.querySelectorAll('meta[http-equiv]')].some(n=>/^refresh$/i.test(n.getAttribute('http-equiv'))),'unexpected_redirect');
  need(![...document.querySelectorAll('meta[name]')].some(n=>/^univnoti$/i.test(n.getAttribute('name'))&&/\b(noindex|nofollow|none)\b/i.test(n.getAttribute('content')??'')),'blocked');
  need(!(document.querySelector('input[type=password]') && document.querySelectorAll('tr').length<3),'login_wall');
  need(!(/NetFunnel_(?:Action|Start|start|Check|check)\s*\(|NetFunnel\.start\s*\(/i.test(body)&&document.querySelectorAll('tr').length<3),'netfunnel_gate');
}
function standaloneNotice(source,channel_ids,title,href,date) {
  const url=schoolURL(source,href),original_url=url.href;
  normalizeRound6B8Identity(source,url);
  return {canonical_key:createHash('sha256').update(url.href).digest('hex'),title,original_url,published_at:date,channel_ids};
}
export function parseBatchPage(source,body,pageUrl=source.url) {
  need(config(source)&&pageUrl===source.url,'unverified_list_route');
  const document=parseHTML(body).document;
  assertPublicRound6B8Page(document,body);
  const items=parseRound6B8Html(source,document,{notice:standaloneNotice,schoolURL,requireValue:need});
  const merged=new Map();mergeNotices(merged,items);
  return {items:[...merged.values()],nextUrl:null};
}
