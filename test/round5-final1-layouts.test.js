import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError } from '../src/parser.js';
import { parseBatchPage, round5Final1Candidates, round5Final1Routes, normalizeRound5Final1Identity } from '../src/round5-final1-layouts.js';
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-final1-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(632,644),aliases=hasParentDocs ? read('aliases.json') : null,evidence=hasParentDocs ? read('list-checks.json') : null;
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=s=>createHash('sha256').update(s).digest('hex');
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
test('eight schools and twelve collision-free sources',()=>{
 assert.equal(sources.length,12);assert.equal(new Set(sources.map(s=>s.university_id)).size,8);
 assert.deepEqual(sources,round5Final1Candidates());
 assert.equal(new Set(sources.map(s=>s.id)).size,12);
 assert.equal(new Set(sources.map(s=>canonical(s.url))).size,12);
 const inv=readInventory();
 if(hasParentDocs){
  for(const a of aliases){
   const school=inv.get(a.university_id);assert.equal(school.domain,a.from_domain);
   assert.equal(new URL(a.target_url).hostname,a.host);assert.ok(a.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(a.checked_at)));
   school.aliases=[...new Set([...(school.aliases??[]),a.host])];
  }
 }
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')),merged=[...existing];
 for(const s of sources){
  const installed=existing.find(x=>x.id===s.id);
  if(installed)assert.deepEqual(installed,s);
  else{assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s);}
  assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);assert.ok(categories.has(s.channels[0].category));
 }
 validateCatalog(inv,merged);
});
test('live evidence exact descriptor hashes, original verification, and 13 school rows',{skip: !hasParentDocs}, ()=>{
 assert.equal(evidence.length,12);assert.equal(evidence.reduce((n,e)=>n+e.dated_count,0),193);
 for(const s of sources){
  const e=evidence.find(x=>x.source_id===s.id);assert.ok(e,s.id);
  assert.equal(e.descriptor_sha256,hash(JSON.stringify(sorted(s))));
  assert.equal(e.university_id,s.university_id);assert.equal(e.list_url,s.url);
  assert.ok(e.item_count>=e.dated_count&&e.dated_count>0);
  assert.equal(e.chain.at(-1).status,200);assert.equal(e.original.status,200);
  assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
  normalizeRound5Final1Identity(s,new URL(e.original_url));
 }
 const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
 for(const [name,count] of [['review.csv',13],['board-review.csv',12]]){
  const rows=parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
  assert.equal(rows.length,count);if(name==='review.csv')assert.equal(new Set(rows.map(r=>r['학교명'])).size,13);
  for(const r of rows){assert.deepEqual(Object.keys(r),headers);assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));}
 }
});
for(const s of sources)test(s.id+' synthetic parse, dedup, malformed and untrusted URL rejection',()=>{
 const body=fixture(s),result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);assert.equal(result.items.length,2);
 assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const i of result.items){
  assert.deepEqual(i.channel_ids,[s.id]);const u=new URL(i.original_url);
  normalizeRound5Final1Identity(s,u);assert.equal(i.canonical_key,hash(u.href));
  u.hostname='invalid.example';assert.throws(()=>normalizeRound5Final1Identity(s,u),SourceError);
 }
 const row=body.split('\n')[0].match(/(<(?:tr|li|div class="board_row")(?:\s[^>]*)?>.*?<\/(?:tr|li|div)>)(?=\n|<\/tbody|<\/ul)/)?.[1];
 // Duplicate complete fixture body inside one HTML document, preserving wrapper layout.
 const inner=body.match(/<body>([\s\S]*)<\/body>/)[1];
 assert.equal(parseBatchPage(s,body.replace('</body>',inner+'</body>')).items.length,2);
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('2026-12-14','2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
 assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body),result);
});
test('identity normalization strips display pagination and distinguishes boards',()=>{
 const s=sources.find(x=>x.id==='howon_main'),[a,b]=parseBatchPage(s,fixture(s)).items;
 const u=new URL(a.original_url);u.searchParams.set('start','20');u.searchParams.set('menu_div','notice');
 normalizeRound5Final1Identity(s,u);assert.equal(hash(u.href),a.canonical_key);
 const v=new URL(b.original_url);v.searchParams.set('code','H999');assert.throws(()=>normalizeRound5Final1Identity(s,v),SourceError);
 const hy=sources.find(x=>x.id==='hy_admission');const bad=fixture(hy).replace("nPage=1","nPage=1&amp;evil=1");assert.throws(()=>parseBatchPage(hy,bad),SourceError);
});
