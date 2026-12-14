import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError } from '../src/parser.js';
import { parseBatchPage, normalizeRound4RescueIdentity, verifyRound4RescueOriginal, titleMatchKind, round4RescueSources } from '../src/round4-rescue-layouts.js';

const json = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const docs = new URL('../../docs/',import.meta.url);
const hasParentDocs = existsSync(docs);
const candidates = hasParentDocs ? json('../../docs/round4-rescue-review/candidates.json') : round4RescueSources;
const existing = json('../sources.json');
const checks = hasParentDocs ? json('../../docs/round4-rescue-review/list-checks.json') : null;
const siblingBundles = hasParentDocs ? readdirSync(docs).filter(name => /^round4-.*-review$/.test(name) && name !== 'round4-rescue-review' && existsSync(new URL(name+'/candidates.json',docs))) : [];
const prior = hasParentDocs ? siblingBundles.flatMap(name => json('../../docs/'+name+'/candidates.json')) : existing.slice(202,452).filter(s=>!candidates.some(c=>c.id===s.id));
const fixture = id => readFileSync(new URL('./fixtures/'+id+'.html',import.meta.url),'utf8');
const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k,sorted(value[k])])) : value;
const hash = value => createHash('sha256').update(JSON.stringify(sorted(value)),'utf8').digest('hex');
const byId = id => candidates.find(s => s.id === id);
const kwMarker = s => ({kw_all:'일반',kw_main:'일반',kw_academic:'학사',kw_student:'학생',kw_volunteer:'봉사',kw_scholarship:'등록/장학',kw_external:'외부',kw_international:'국제교류',kw_international_students:'국제학생',kw_job:'취업'})[s.id];
function original(source,title,date) {
  if (source.id === 'dhu_exchange') return `<div class="board_view"><div class="title">${title}</div><div class="desc"><dl><dt>작성일</dt><dd>${date}</dd></dl></div></div>`;
  if (source.id.startsWith('dhu_')) return `<div class="board-view-title"><div class="subject">${title}</div><div class="date">${date}</div></div>`;
  if (source.id.startsWith('kbsu_')) return `<div class="board_view"><h2>${title}</h2><div class="board_info"><dl><dt>등록일</dt><dd class="date">${date}</dd></dl></div></div>`;
  if (source.id.startsWith('sjs_')) return `<table><tr class="view_title"><td>${title}</td></tr><tr class="view_info"><td><dl><dt>작성일</dt><dd>${date}</dd></dl></td></tr></table>`;
  if (source.id.startsWith('grad_')) return `<header class="boardTop"><h1 id="board_tlt">${title}</h1><section id="board_info">작성일 ${date.slice(2)} 12:30 / 조회 10</section></header>`;
  return `<div class="board-view-box"><ul><li class="title"><p class="title"><strong class="category">[${kwMarker(source)}]</strong>${title}<span class="ico-new">신규게시글</span></p><p class="info">조회수 10 | 작성일 ${date.replaceAll('-','.')} | 수정일 2026.12.20</p></li></ul></div>`;
}
function wrongId(body,source) {
  if (/^(dhu|kbsu)_/.test(source.id)) return body.replace(/mv_data=([^&"\s]+)/,(_,raw)=>{
    const f=new URLSearchParams(Buffer.from(raw.slice(0,-2),'base64').toString('utf8'));
    f.set('idx','invalid'); return 'mv_data='+Buffer.from(f.toString()).toString('base64')+'||';
  });
  return body.replace(/(bbs_idx=|wr_id=|DUID=)800001/,'$1invalid');
}

test('all candidates have exact live evidence and no source/channel collisions across other Round 4 bundles', () => {
  assert.equal(candidates.length,23);
  assert.deepEqual(candidates,round4RescueSources);
  assert.equal(new Set(candidates.map(s=>s.university_id)).size,5);
  assert.equal(new Set(candidates.map(s=>s.id)).size,candidates.length);
  const allIds = new Set();
  const merged = [...existing];
  const siblingIds = new Set(prior.flatMap(s=>[s.id,...s.channels.map(c=>c.id)]));
  for (const source of candidates) {
    const own = new Set([source.id,...source.channels.map(c=>c.id)]);
    for (const id of own) { assert.ok(!allIds.has(id)); assert.ok(!siblingIds.has(id)); allIds.add(id); }
    const installed = existing.find(s=>s.id===source.id);
    if (installed) assert.deepEqual(installed,source);
    else {
      const existingIds = new Set(existing.flatMap(s=>[s.id,...s.channels.map(c=>c.id)]));
      assert.ok([...own].every(id=>!existingIds.has(id)));
      merged.push(source);
    }
    if (hasParentDocs) {
      const check=checks.find(c=>c.source_id===source.id);
      assert.ok(check);
      assert.equal(check.descriptor_sha256,hash(source));
      assert.ok(check.item_count>0 && check.item_count===check.dated_count);
      assert.equal(check.original.status,200);
      assert.ok(check.original.title_matches && check.original.date_matches && check.original_date_present);
      assert.equal(check.original_urls.length,check.original_checks.length);
      assert.ok(check.original_checks.every(o=>o.status===200&&o.title_matches&&o.date_matches&&o.policy_allowed&&o.host_allowed&&o.verified));
      assert.ok(Number.isFinite(Date.parse(check.checked_at))&&check.checked_at.endsWith('Z'));
    }
  }
  if (hasParentDocs) {
    assert.equal(checks.length,candidates.length);
    assert.equal(checks.reduce((n,c)=>n+c.item_count,0),414);
    assert.equal(checks.reduce((n,c)=>n+c.original_urls.length,0),28);
  }
  validateCatalog(readInventory(),merged);
});

for (const source of candidates) {
  test(source.id+': synthetic list, canonical identity, exact original metadata and fail-closed changes',()=>{
    const body=fixture(source.id);
    const {items,nextUrl}=parseBatchPage(source,body);
    assert.equal(nextUrl,null);
    assert.equal(items.length,2);
    assert.deepEqual(items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
    assert.deepEqual(items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
    assert.notEqual(items[0].canonical_key,items[1].canonical_key);
    for(const item of items){
      assert.deepEqual(item.channel_ids,[source.channels[0].id]);
      assert.match(item.canonical_key,/^[a-f0-9]{64}$/);
      assert.equal(new URL(item.original_url).hostname,source.allowed_hosts[0]);
      assert.equal(new URL(item.original_url).protocol,'https:');
      const proof=verifyRound4RescueOriginal(source,item,original(source,item.title,item.published_at));
      assert.equal(proof.title_match_kind,'exact_normalized');
      assert.equal(proof.date_matches,true);
      assert.equal(verifyRound4RescueOriginal(source,item,original(source,'합성 다른 제목',item.published_at)).title_matches,false);
      assert.equal(verifyRound4RescueOriginal(source,item,original(source,item.title,'2026-12-01')).date_matches,false);
    }
    assert.throws(()=>parseBatchPage(source,'<html>합성 잘못된 구조</html>'),SourceError);
    assert.deepEqual(parseBatchPage(source, '<meta name="robots" content="noindex">' + body), parseBatchPage(source, body));
    assert.throws(()=>parseBatchPage(source,'<meta name="UnivNoti" content="nofollow">'+body),/blocked/);
    assert.throws(()=>parseBatchPage(source,body.replaceAll('2026-12-14','2026-02-30')),/bad_date/);
    assert.throws(()=>parseBatchPage({...source,university_id:'합성대학'},body),/unverified_list_route/);
    assert.throws(()=>parseBatchPage({...source,url:source.url+(source.url.includes('?')?'&':'?')+'fake=1'},body),/unverified_list_route/);
    const invalid=wrongId(body,source);
    assert.notEqual(invalid,body);
    assert.throws(()=>parseBatchPage(source,invalid),/bad_detail_url/);
    const a=new URL(items[0].original_url), b=new URL(items[0].original_url);
    if(a.searchParams.has('mv_data')){
      const f=new URLSearchParams(Buffer.from(b.searchParams.get('mv_data').slice(0,-2),'base64').toString('utf8'));f.set('startPage','999');
      b.searchParams.set('mv_data',Buffer.from(f.toString()).toString('base64')+'||');
    }else if(a.searchParams.has('bbs_idx'))b.searchParams.set('pageno','999');
    else if(a.searchParams.has('wr_id'))b.searchParams.set('page','999');
    else b.searchParams.set('tpage','999');
    normalizeRound4RescueIdentity(source,a);normalizeRound4RescueIdentity(source,b);
    a.searchParams.sort();b.searchParams.sort();assert.equal(a.href,b.href);
  });
}

test('only explicit meaningful ellipses permit title prefix matching, and date still must match',()=>{
  const s=byId('dhu_main');const prefix='합성 게시글 원문 제목의 충분한 앞부분';const full=prefix+' 뒤쪽 추가 내용';
  const body=fixture(s.id).replaceAll('합성 게시글 첫째',prefix+' ..');
  const item=parseBatchPage(s,body).items[0];
  assert.equal(item.title,prefix+' ..');
  const proof=verifyRound4RescueOriginal(s,item,original(s,full,item.published_at));
  assert.equal(proof.title_match_kind,'explicit_ellipsis_prefix');assert.equal(proof.date_matches,true);
  assert.equal(titleMatchKind(prefix,full),null);
  assert.equal(titleMatchKind('짧은 ..',full),null);
  assert.equal(titleMatchKind(prefix+' ..','다른 '+full),null);
  assert.equal(titleMatchKind(prefix+'..',prefix),'explicit_ellipsis_prefix');
  const wrong=verifyRound4RescueOriginal(s,item,original(s,full,'2026-12-01'));
  assert.equal(wrong.title_matches,true);assert.equal(wrong.date_matches,false);
  assert.throws(()=>parseBatchPage(s,body.replace('title="'+prefix+' .."','title="무관한 제목"')),/bad_title/);
});

test('GnuBoard category tabs reject wrong non-pinned categories and keep disjoint canonical membership',()=>{
  const a=byId('grad_sunhakup_academic'), b=byId('grad_sunhakup_main');
  const aBody=fixture(a.id);const items=parseBatchPage(a,aBody).items;
  assert.equal(items.length,2);assert.ok(items.every(i=>!i.title.includes('타 분류')));
  assert.throws(()=>parseBatchPage(a,aBody.replace('class="notiIcon"','class="not-a-pin"')),/bad_category/);
  assert.throws(()=>parseBatchPage(a,aBody.replace('class="bo_cate_link"','class="unknown_category"')),/missing_category/);
  const bItems=parseBatchPage(b,fixture(b.id)).items;
  assert.deepEqual(items.map(i=>i.canonical_key),bItems.map(i=>i.canonical_key));
  assert.notDeepEqual(items[0].channel_ids,bItems[0].channel_ids);
  assert.throws(()=>verifyRound4RescueOriginal(a,items[0],original(a,items[0].title,'2025-12-14')),/original_date_mismatch/);
});

test('KW exact category and creation date checks preserve overlapping overall identity but reject wrong category',()=>{
  const all=byId('kw_all'),academic=byId('kw_academic');
  const a=parseBatchPage(all,fixture(all.id)).items,b=parseBatchPage(academic,fixture(academic.id)).items;
  assert.deepEqual(a.map(i=>i.canonical_key),b.map(i=>i.canonical_key));
  assert.notDeepEqual(a[0].channel_ids,b[0].channel_ids);
  assert.throws(()=>parseBatchPage(academic,fixture(academic.id).replace('[학사]','[일반]')),/bad_category/);
  assert.throws(()=>verifyRound4RescueOriginal(academic,b[0],original(academic,b[0].title,b[0].published_at).replace('[학사]','[일반]')),/bad_category/);
  assert.throws(()=>parseBatchPage(academic,fixture(academic.id).replaceAll('작성일','등록일')),/missing_date/);
});

test('all verified original route guards reject wrong board, foreign origin and restricted links',()=>{
  const d=byId('dhu_academic'), s=byId('sjs_main'), k=byId('kw_main'), g=byId('grad_sunhakup_main');
  const mutateEncoded=fixture(d.id).replace(/mv_data=([^&"\s]+)/,(_,raw)=>{
    const f=new URLSearchParams(Buffer.from(raw.slice(0,-2),'base64').toString());f.set('code','other_board');
    return 'mv_data='+Buffer.from(f.toString()).toString('base64')+'||';
  });
  assert.throws(()=>parseBatchPage(d,mutateEncoded),/bad_detail_url/);
  assert.throws(()=>parseBatchPage(s,fixture(s.id).replace('bbsid=main3010','bbsid=site3000')),/bad_detail_url/);
  assert.throws(()=>parseBatchPage(s,fixture(s.id).replace(/href="[^"]+"/,'href="javascript:alert(1)"')),SourceError);
  assert.throws(()=>parseBatchPage(k,fixture(k.id).replace('href="/ko/life/','href="https://example.invalid/ko/life/')),/untrusted_url/);
  assert.throws(()=>parseBatchPage(g,fixture(g.id).replace('wr_id=800001','wr_id=invalid')),/bad_detail_url/);
});
