import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError, mergeNotices } from '../src/parser.js';
import { parseBatchPage, normalizeRound5Univ2a1Identity, round5Univ2a1Candidates } from '../src/round5-univ2a1-layouts.js';
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-univ2a1-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const candidates=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(757,784), evidence=hasParentDocs ? read('list-checks.json') : null;
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href;};
const csv=name=>parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
const hash=s=>createHash('sha256').update(s).digest('hex');
test('27 descriptors, six inventory schools, exact channels and collision-free catalog',()=>{
 assert.equal(candidates.length,27);
 assert.deepEqual(candidates,round5Univ2a1Candidates());
 assert.equal(new Set(candidates.map(s=>s.university_id)).size,6);
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
 const merged=[...existing];
 for(const s of candidates){
  const installed=existing.find(x=>x.id===s.id);
  if(installed)assert.deepEqual(installed,s);
  else{assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s);}
 }
 assert.equal(new Set(candidates.map(s=>s.id)).size,candidates.length);
 validateCatalog(readInventory(),merged);
});
test('each live verification is bound to exact descriptor and review rows',{skip: !hasParentDocs}, ()=>{
 assert.equal(evidence.length,candidates.length);
 for(const s of candidates){
  const e=evidence.find(e=>e.source_id===s.id);
  assert.ok(e);assert.equal(e.descriptor_sha256,hash(JSON.stringify(sorted(s))));
  assert.equal(e.item_count,e.dated_count);assert.ok(e.dated_count>0);
  assert.equal(e.original.status,200);assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
  assert.equal(new URL(e.original_url).hostname,s.allowed_hosts[0]);
  const u=new URL(e.original_url);normalizeRound5Univ2a1Identity(s,u);
 }
 const rows=csv('review.csv'),board=csv('board-review.csv');
 assert.equal(rows.length,6);assert.equal(new Set(rows.map(r=>r['학교명'])).size,6);assert.equal(board.length,27);
 for(const r of [...rows,...board]){
  assert.deepEqual(Object.keys(r),headers);
  assert.ok(r['확인시각(UTC)'].endsWith('Z'));
  assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
 }
 for(const r of rows)assert.equal(r['확인시각(UTC)'],evidence.filter(e=>e.university_id===r['학교명']).map(e=>e.checked_at).sort().at(-1));
 for(const e of evidence)assert.ok(board.some(r=>r['목록 링크']===e.list_url&&r['원문 열람']===e.original_url));
});
for(const s of candidates)test(s.id+' synthetic list, strict route, dedup and structure rejection',()=>{
 const body=fixture(s),r=parseBatchPage(s,body);
 assert.equal(r.items.length,2);assert.equal(r.nextUrl,null);
 assert.deepEqual(r.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.notEqual(r.items[0].canonical_key,r.items[1].canonical_key);
 for(const [i,item] of r.items.entries()){
  assert.deepEqual(item.channel_ids,[s.id]);
  assert.equal(item.published_at,'2026-12-'+(14-i));
  const u=new URL(item.original_url);normalizeRound5Univ2a1Identity(s,u);assert.equal(item.canonical_key,hash(u.href));
 }
 const m=new Map();mergeNotices(m,r.items);mergeNotices(m,r.items);assert.equal(m.size,2);
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(/2026[-.]12[-.]14/,'2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(/href="[^"]+"/,'href="https://untrusted.example.org/notice"')),SourceError);
 assert.throws(()=>parseBatchPage(s,{...body}),Error);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('합성 공지 목록','Access denied')),SourceError);
 assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body).items,r.items);
 const bad=new URL(r.items[0].original_url);bad.searchParams.set('unexpected','1');
 assert.throws(()=>normalizeRound5Univ2a1Identity(s,bad),SourceError);
});
test('detail identifiers cannot cross reviewed boards and pagination variants deduplicate',()=>{
 const b=candidates.find(s=>s.id==='bpu_main'),body=fixture(b);
 assert.throws(()=>parseBatchPage(b,body.replace('BoardMstNo=1','BoardMstNo=2')),SourceError);
 assert.equal(parseBatchPage(b,body).items[0].canonical_key,parseBatchPage(b,body.replaceAll('PageNo=1','PageNo=9')).items[0].canonical_key);
 const m=candidates.find(s=>s.id==='mcu_main');assert.throws(()=>parseBatchPage(m,fixture(m).replace('boardID=NOTICE','boardID=UNIVNOTICE')),SourceError);
 const y=candidates.find(s=>s.id==='ysu_main');assert.throws(()=>parseBatchPage(y,fixture(y).replace('mgr_seq=423','mgr_seq=419')),SourceError);
});
