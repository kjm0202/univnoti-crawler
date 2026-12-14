import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseList,schoolURL} from '../src/parser.js';
const sources={
  ukp_main:['김포대학교','https://ukp.ac.kr/홍보센터/대학소식/공지사항'],
  ukp_academic:['김포대학교','https://ukp.ac.kr/이용가이드/학사정보/학사공지'],
  ck_general:['청강문화산업대학교','https://www.ck.ac.kr/archives/category/ck-notice/notice'],
  ck_academic:['청강문화산업대학교','https://www.ck.ac.kr/archives/category/ck-notice/bachelor'],
  bhu_main:['부산보건대학교','https://www.bhu.ac.kr/www/board/11'],
  bhu_academic:['부산보건대학교','https://www.bhu.ac.kr/www/board/27'],
  dyu_main:['동양대학교','https://www.dyu.ac.kr/plaza/news/news-inform/'],
  dyu_academic:['동양대학교','https://www.dyu.ac.kr/plaza/news/study-inform/'],
  dyu_scholarship:['동양대학교','https://www.dyu.ac.kr/plaza/news/encourage-inform/'],
  gumi_main:['구미대학교','https://www.gumi.ac.kr/pages/sub.htm?nav_code=gum1545994986'],
  gumi_academic:['구미대학교','https://www.gumi.ac.kr/pages/sub.htm?nav_code=gum1545994992'],
  cdu_main:['초당대학교','https://www.cdu.ac.kr/mod/board/list.do?MID=KR_06010100'],
  cdu_academic:['초당대학교','https://www.cdu.ac.kr/mod/board/list.do?MID=KR_06010200'],
  bist_main:['부산과학기술대학교','https://www.bist.ac.kr/univ/board/list.php?board_id=noticemain&menu=293'],
  bist_academic:['부산과학기술대학교','https://www.bist.ac.kr/univ/board/list.php?menu=220&board_id=haksaNotice'],
  dankook_main:['단국대학교','https://www.dankook.ac.kr/web/kor/-390'],
  ytus_main:['영남신학대학교','https://www.ytus.ac.kr/board/resources'],
  naju_main:['나주대학교','https://www.naju.ac.kr/board.jsp?sID=0703'],
  global_main:['글로벌사이버대학교','https://www.global.ac.kr/user/nd61807.do'],
  global_academic:['글로벌사이버대학교','https://www.global.ac.kr/user/nd1930.do'],
  yu_news:['영남대학교','https://www.yu.ac.kr/main/intro/yu-news.do'],
  yu_academic:['영남대학교','https://www.yu.ac.kr/main/bachelor/bachelor-guide.do'],
};
function source(id){const [university_id,url]=sources[id];return {id,university_id,url,label:'공지사항',allowed_hosts:[new URL(url).hostname],adapter:'html',channels:[{id,label:'공지사항',category:'일반'}]};}
const fixture=id=>readFileSync(new URL('./fixtures/'+id+'.html',import.meta.url),'utf8');
test('public CMS variants preserve their school and board audience',()=>{
  for(const id of Object.keys(sources)){
    const rows=parseList(source(id),fixture(id));
    assert.equal(rows.length,2,id);
    assert.deepEqual(rows.map(r=>r.channel_ids),[[id],[id]]);
    assert.deepEqual(rows.map(r=>r.published_at),['2026-12-14','2026-12-13']);
    assert.equal(rows[0].title,'합성 공지 하나');
    assert.equal(Object.hasOwn(rows[0],'author'),false);
  }
});
test('KBoard pagination does not create a new notice and comments do not change the title',()=>{
  const descriptor=source('ukp_main'),html=fixture('ukp_main');
  const first=parseList(descriptor,html)[0];
  const next=parseList(descriptor,html.replaceAll('pageid=1','pageid=2').replace('[2]','[8]'))[0];
  assert.equal(first.canonical_key,next.canonical_key);
  assert.equal(first.title,next.title);
  assert.notEqual(first.original_url,next.original_url);
});
test('compact Jini tables keep article titles and explicit publication dates across return months',()=>{
  const descriptor=source('yu_academic'),html=fixture('yu_academic');
  const first=parseList(descriptor,html)[0];
  const next=parseList(descriptor,html.replaceAll('srYearMonth=2026-12','srYearMonth=2026-11').replaceAll('article.offset=0','article.offset=10'))[0];
  assert.equal(first.canonical_key,next.canonical_key);
  assert.notEqual(first.original_url,next.original_url);
  assert.throws(()=>parseList(descriptor,html.replace('<span class="b-date">2026.12.13</span>','')),/missing_full_year_date/);
  assert.throws(()=>parseList(descriptor,html.replace('ref=calendar','ref=other')),/bad_detail_url/);
  assert.throws(()=>parseList(descriptor,html.replace('bachelor-guide.do?mode=view','other-board.do?mode=view')),/bad_detail_url/);
});
test('WordPress category links never become article URLs',()=>{
  const rows=parseList(source('ck_general'),fixture('ck_general'));
  assert.ok(rows.every(row=>/^\/archives\/\d+$/.test(new URL(row.original_url).pathname)));
});
test('private links, unrelated boards and schema drift fail before partial publication',()=>{
  assert.throws(()=>parseList(source('ukp_main'),fixture('ukp_main').replace('kboard-comments-count','kboard-icon-lock')),/private_notice/);
  assert.throws(()=>parseList(source('bhu_main'),fixture('bhu_main').replace('/boardview/11/90002','/boardview/27/90002')),/bad_detail_url/);
  assert.throws(()=>parseList(source('ck_general'),fixture('ck_general').replace('https://www.ck.ac.kr/archives/90002','https://outside.example/archives/90002')),/untrusted_url/);
  assert.throws(()=>parseList({...source('ukp_main'),university_id:'다른대학교'},fixture('ukp_main')),/bad_source/);
});

test('encoded list positions and filters never change a Gumi article identity',()=>{
  const descriptor=source('gumi_main'),html=fixture('gumi_main');
  const first=parseList(descriptor,html)[0];
  const updated=html.replace(/mv_data=([A-Za-z0-9+/=]+)\|\|/g,(_,encoded)=>{
    const fields=new URLSearchParams(Buffer.from(encoded,'base64').toString('utf8'));
    fields.set('startPage','20');fields.set('listNo','3');fields.set('search_order','합성 검색어');
    return 'mv_data='+Buffer.from(fields.toString()).toString('base64')+'||';
  });
  const next=parseList(descriptor,updated)[0];
  assert.equal(first.canonical_key,next.canonical_key);
  assert.notEqual(first.original_url,next.original_url);
  const crossBoard=html.replace(/mv_data=([A-Za-z0-9+/=]+)\|\|/g,(_,encoded)=>
    'mv_data='+Buffer.from(Buffer.from(encoded,'base64').toString('utf8').replace('code=notice','code=schoolnotice')).toString('base64')+'||');
  assert.throws(()=>parseList(descriptor,crossBoard),/bad_detail_url/);
});

test('PHP list filters and KBoard percent encoding do not split stable notices',()=>{
  const php=source('bist_main'),html=fixture('bist_main');
  assert.equal(parseList(php,html)[0].canonical_key,parseList(php,html.replaceAll('p=1','p=2').replaceAll('keyword=','keyword=합성'))[0].canonical_key);
  const kboard=source('ukp_main'),list=fixture('ukp_main');
  const path=new URL(kboard.url).pathname;
  const upper=list.replaceAll('?uid=',path+'?uid='),lower=list.replaceAll('?uid=',path.toLowerCase()+'?uid=');
  assert.equal(parseList(kboard,upper)[0].canonical_key,parseList(kboard,lower)[0].canonical_key);
});

test('public dynamic links never execute script or open a protected post',()=>{
  const descriptor=source('dankook_main'),html=fixture('dankook_main');
  const first=parseList(descriptor,html)[0];
  assert.equal(new URL(first.original_url).searchParams.get('_dku_bbs_web_BbsPortlet_bbsMessageId'),'90001');
  assert.equal(first.title,'합성 공지 하나');
  assert.throws(()=>parseList(descriptor,html.replace('90001, true, false','90001, false, true')),/private_notice/);
  assert.throws(()=>parseList(descriptor,html.replace('90001, true, false)','90001, true, false);alert(1)')),/private_notice/);
});

test('a reviewed public menu identifier does not allow session identifiers elsewhere',()=>{
  const descriptor=source('naju_main');
  const row=parseList(descriptor,fixture('naju_main'))[0];
  assert.equal(new URL(row.original_url).searchParams.get('sID'),'0703');
  assert.equal(new URL(row.original_url).searchParams.get('no'),'90001');
  for(const url of [descriptor.url.replace('sID','sid'),descriptor.url.replace('0703','0704'),
      descriptor.url+'&sid=secret',descriptor.url.replace('/board.jsp','/login.jsp')]) {
    assert.throws(()=>schoolURL(descriptor,url),/use_public_permanent_url/);
  }
  assert.throws(()=>schoolURL({...descriptor,id:'another_main'},descriptor.url),/use_public_permanent_url/);
  assert.throws(()=>parseList(descriptor,fixture('naju_main').replace('toPage(&quot;90001&quot;)','toPage(&quot;90001&quot;);alert(1)')),/bad_detail_url/);
});

test('public view handlers preserve the exact board and reject injected or password actions',()=>{
  const descriptor=source('global_main'),html=fixture('global_main');
  assert.equal(new URL(parseList(descriptor,html)[0].original_url).searchParams.get('boardNo'),'00090001');
  assert.throws(()=>parseList(descriptor,html.replaceAll('/user/nd61807.do','/user/nd1930.do')),/bad_detail_url/);
  assert.throws(()=>parseList(descriptor,html.replaceAll("'View'","'Password'")),/bad_detail_url/);
});
