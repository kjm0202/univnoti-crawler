import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {SourceError} from '../src/parser.js';
import {parseBatchPage,round6B8Candidates,normalizeRound6B8Identity} from '../src/round6-b8-layouts.js';
const dir=new URL('../../docs/round6-b8-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,dir),'utf8'));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const sources=hasParentDocs?read('candidates.json'):round6B8Candidates();
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=s=>createHash('sha256').update(s).digest('hex');
const canonical=s=>{const u=new URL(s);u.searchParams.sort();return u.href;};
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
test('verified seven sources, three schools, no catalog collisions',()=>{
 assert.equal(sources.length,7);assert.equal(new Set(sources.map(x=>x.university_id)).size,3);
 assert.deepEqual(sources,round6B8Candidates());
 assert.equal(new Set(sources.map(x=>x.id)).size,7);
 assert.equal(new Set(sources.map(x=>canonical(x.url))).size,7);
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')),merged=[...existing];
 for(const s of sources){
  const installed=existing.find(x=>x.id===s.id);
  if(installed)assert.deepEqual(installed,s);
  else{assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s);}
 }
 validateCatalog(readInventory(),merged);
});
test('live evidence hashes, originals and both six-school reviews',{skip:!hasParentDocs},()=>{
 const evidence=read('list-checks.json');
 assert.equal(evidence.length,7);assert.equal(evidence.reduce((a,x)=>a+x.dated_count,0),97);
 for(const s of sources){
  const e=evidence.find(x=>x.source_id===s.id);assert.ok(e);
  assert.equal(e.descriptor_sha256,hash(JSON.stringify(sorted(s))));
  assert.equal(e.list_url,s.url);assert.equal(e.chain.at(-1).status,200);
  assert.equal(e.original.status,200);assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
  assert.ok(e.item_count>=e.dated_count&&e.dated_count>0);
  normalizeRound6B8Identity(s,new URL(e.original_url));
 }
 const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
 for(const name of ['review.csv','board-review.csv']){
  const rows=parse(readFileSync(new URL(name,dir),'utf8'),{columns:true,skip_empty_lines:true});
  assert.equal(rows.length,6);assert.equal(new Set(rows.map(r=>r['학교명'])).size,6);
  for(const r of rows){assert.deepEqual(Object.keys(r),headers);assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));}
 }
});
for(const s of sources)test(s.id+' synthetic dated notices and safe identity',()=>{
 const body=fixture(s),result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);assert.equal(result.items.length,2);
 assert.deepEqual(result.items.map(x=>x.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.map(x=>x.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const item of result.items){
  assert.deepEqual(item.channel_ids,[s.id]);
  const url=new URL(item.original_url);normalizeRound6B8Identity(s,url);assert.equal(item.canonical_key,hash(url.href));
  url.hostname='invalid.example';assert.throws(()=>normalizeRound6B8Identity(s,url),SourceError);
 }
 const inner=body.match(/<body>([\s\S]*)<\/body>/)[1];
 assert.equal(parseBatchPage(s,body.replace('</body>',inner+'</body>')).items.length,2);
 assert.throws(()=>parseBatchPage(s,body.replace('2026-12-14','2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 빈 목록</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('합성 공지 목록','Access denied')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성학교'},body),SourceError);
 assert.deepEqual(parseBatchPage(s,body.replace('<head>','<head><meta name="robots" content="noindex">')),result);
});
test('strict board routes reject cross-board and tracking parameters; pagination dedup',()=>{
 const s=sources.find(x=>x.id==='jvision_main'),item=parseBatchPage(s,fixture(s)).items[0];
 let url=new URL(item.original_url);url.searchParams.set('menu','309');
 assert.throws(()=>normalizeRound6B8Identity(s,url),SourceError);
 url=new URL(item.original_url);url.searchParams.set('pno','4');normalizeRound6B8Identity(s,url);
 assert.equal(hash(url.href),item.canonical_key);
 url=new URL(item.original_url);url.searchParams.set('token','synthetic');
 assert.throws(()=>normalizeRound6B8Identity(s,url),SourceError);
 const d=sources.find(x=>x.id==='deu_main');assert.throws(()=>parseBatchPage(d,fixture(d).replace('mode=view','mode=download')),SourceError);
 const r=sources.find(x=>x.id==='saekyung_rise');assert.throws(()=>parseBatchPage(r,fixture(r).replace('BM0000000147','BM0000009999')),SourceError);
});
