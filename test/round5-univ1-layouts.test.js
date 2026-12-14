import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError, mergeNotices } from '../src/parser.js';
import { parseBatchPage, round5Univ1Routes, round5Univ1Candidates, normalizeRound5Univ1Identity } from '../src/round5-univ1-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-univ1-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(712,757);
const aliases=hasParentDocs ? read('aliases.json') : null;
const evidence=hasParentDocs ? read('list-checks.json') : null;
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);

test('all eleven schools, exact aliases and collision-free catalog',()=>{
 const inv=readInventory();
 if(hasParentDocs){
  assert.equal(aliases.length,1);
  for(const a of aliases){
   assert.deepEqual(Object.keys(a).sort(),['checked_at','from_domain','host','source_url','target_url','university_id']);
   const school=inv.get(a.university_id);
   assert.equal(school.domain,a.from_domain);
   assert.equal(new URL(a.target_url).hostname,a.host);
   assert.equal(new URL(a.source_url).hostname.replace(/^www\./,''),a.from_domain);
   assert.ok(a.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(a.checked_at)));
   school.aliases=[...new Set([...(school.aliases??[]),a.host])];
  }
 }
 assert.equal(new Set(sources.map(s=>s.university_id)).size,11);
 assert.equal(new Set(sources.map(s=>s.id)).size,sources.length);
 assert.equal(new Set(sources.map(s=>canonical(s.url))).size,sources.length);
 assert.deepEqual(sources,round5Univ1Candidates());
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
 const merged=[...existing];
 for(const s of sources){
  const installed=existing.find(x=>x.id===s.id);
  if(installed)assert.deepEqual(installed,s);
  else {assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s)}
  assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);assert.ok(categories.has(s.channels[0].category));
 }
 validateCatalog(inv,merged);
});

test('live evidence covers each descriptor and every school review',{skip: !hasParentDocs}, ()=>{
 assert.equal(evidence.length,sources.length);
 for(const s of sources){
  const e=evidence.find(x=>x.source_id===s.id);
  assert.ok(e,s.id);
  assert.equal(e.descriptor_sha256,createHash('sha256').update(JSON.stringify(sorted(s))).digest('hex'));
  assert.ok(e.item_count>=e.dated_count&&e.dated_count>0,s.id);
  assert.ok(e.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(e.checked_at)));
  assert.equal(e.original.status,200);
  assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
  assert.equal(new URL(e.original_url).hostname,s.allowed_hosts[0]);
 }
 const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
 const rows=parse(readFileSync(new URL('review.csv',bundle),'utf8'),{columns:true,skip_empty_lines:true});
 assert.equal(rows.length,11);assert.equal(new Set(rows.map(r=>r['학교명'])).size,11);
 for(const r of rows){
  assert.deepEqual(Object.keys(r),headers);
  assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
  assert.equal(r['확인시각(UTC)'],evidence.filter(e=>e.university_id===r['학교명']).map(e=>e.checked_at).sort().at(-1));
 }
});
for(const s of sources)test(s.id+' synthetic parse, identity and fail-closed structure',()=>{
 const body=fixture(s);
 const result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);
 assert.equal(result.items.length,2);
 assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const item of result.items){
  assert.deepEqual(item.channel_ids,[s.id]);
  assert.match(item.canonical_key,/^[a-f0-9]{64}$/);
  assert.equal(new URL(item.original_url).hostname,s.allowed_hosts[0]);
  const url=new URL(item.original_url);
  normalizeRound5Univ1Identity(s,url);
  assert.equal(item.canonical_key,createHash('sha256').update(url.href).digest('hex'));
 }
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('<th>제목</th>','<th>잘못된 열</th>')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('2026-12-14','2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(round5Univ1Routes[s.id].family==='gnu'?/href="[^"]*wr_id=[^"]+"/:/href="[^"]+"/,'href="https://untrusted.example.org/notice"')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
 assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body),result);
});
test('JNU category-specific lists share a canonical article identity only when article IDs match',()=>{
 const a=sources.find(s=>s.id==='jnu_academic'),b=sources.find(s=>s.id==='jnu_scholarship');
 const map=new Map();mergeNotices(map,parseBatchPage(a,fixture(a)).items);mergeNotices(map,parseBatchPage(b,fixture(b)).items);
 assert.equal(map.size,2);
 for(const item of map.values())assert.deepEqual(item.channel_ids,[a.id,b.id]);
 assert.throws(()=>parseBatchPage(a,fixture(a).replace('value="5" selected','value="8" selected')),/category_filter_not_exclusive/);
});
test('duplicate board query values, wrong article IDs and invalid external links fail closed',()=>{
 const s=sources.find(s=>s.id==='pusan_recruit');
 assert.throws(()=>parseBatchPage(s,fixture(s).replace('mgr_seq=10','mgr_seq=10&amp;mgr_seq=3')),/bad_detail_url/);
 const k=sources.find(s=>s.id==='mokpo_academic');
 assert.throws(()=>parseBatchPage(k,fixture(k).replace("'149'","'148'")),/bad_detail_url/);
 const g=sources.find(s=>s.id==='kgu_main');
 assert.throws(()=>parseBatchPage(g,fixture(g).replace('sf.pnos=888','sf.pnos=999')),/bad_detail_url/);
});
