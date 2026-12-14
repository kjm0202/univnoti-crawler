import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {SourceError} from '../src/parser.js';
import {reviewDescriptors,parseBatchPage,normalizeRound5Final2Identity} from '../src/round5-final2-layouts.js';
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-final2-review/',import.meta.url);
const read=n=>JSON.parse(readFileSync(new URL(n,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(644,663),evidence=hasParentDocs ? read('list-checks.json') : null,layouts=hasParentDocs ? read('verified-layouts.json') : null;
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const stable=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]))):x;
const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
test('verified descriptors, collision-free catalog, exact evidence and review rows',()=>{
 assert.deepEqual(reviewDescriptors,sources);
 assert.equal(sources.length,19);
 assert.equal(new Set(sources.map(s=>s.university_id)).size,10);
 if(hasParentDocs){
  assert.equal(evidence.reduce((n,e)=>n+e.dated_count,0),234);
  assert.deepEqual(read('aliases.json'),[]);
 }
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
 const merged=[...existing];
 for(const s of sources){
  const same=existing.find(x=>x.id===s.id);
  if(same)assert.deepEqual(same,s);else merged.push(s);
  if(hasParentDocs){
   const e=evidence.find(x=>x.source_id===s.id);
   assert.equal(e.descriptor_sha256,hash(JSON.stringify(stable(s))));
   assert.equal(e.list_url,s.url);
   assert.equal(e.list_status,200);
   assert.ok(e.item_count>=e.dated_count&&e.dated_count>0);
   assert.equal(e.original.status,200);
   for(const k of ['title_matches','date_matches','policy_allowed','host_allowed','verified'])assert.equal(e.original[k],true);
   assert.equal(e.original_url,e.original.url);
   normalizeRound5Final2Identity(s,new URL(e.original_url));
  }
 }
 validateCatalog(readInventory(),merged);
 if(hasParentDocs){
  for(const [name,count] of [['review.csv',14],['board-review.csv',23]]){
   const rows=parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
   assert.equal(rows.length,count);
   if(name==='review.csv')assert.equal(new Set(rows.map(r=>r['학교명'])).size,14);
   for(const r of rows){
    assert.deepEqual(Object.keys(r),headers);
    assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
   }
  }
 }
});
for(const s of sources)test(s.id+' synthetic fixture, exact date/title, dedup, fail-closed',()=>{
 const f=hasParentDocs ? layouts.find(d=>d.source.id===s.id).family : s.id.split('_')[0];
 const ext=s.adapter==='rss'?'xml':'html';
 const body=readFileSync(new URL('fixtures/'+s.id+'.'+ext,import.meta.url),'utf8');
 const result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);
 assert.equal(result.items.length,2);
 assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const i of result.items){
  assert.deepEqual(i.channel_ids,[s.id]);
  const u=new URL(i.original_url);
  normalizeRound5Final2Identity(s,u);
  u.searchParams.sort();
  assert.equal(i.canonical_key,hash(u.href));
  u.hostname='invalid.example';
  assert.throws(()=>normalizeRound5Final2Identity(s,u),SourceError);
 }
 if(f==='motor'){
  const duplicate=body.replace(/var TGLISTE = (.*);<\/script>/,(_,raw)=>{const o=JSON.parse(raw);o.DATAE_FOOT.push(o.DATAE_FOOT[0]);return 'var TGLISTE = '+JSON.stringify(o)+';</script>';});
  assert.equal(parseBatchPage(s,duplicate).items.length,2);
 }else{
  const first=body.split('\n')[1];
  assert.ok(first.includes('합성 게시글 첫째'));
  assert.equal(parseBatchPage(s,body.replace(first,first+'\n'+first)).items.length,2);
 }
 assert.throws(()=>parseBatchPage({...s,label:'변조 게시판'},body),SourceError);
 assert.throws(()=>parseBatchPage(s,body,s.url+'#wrong'),SourceError);
 assert.throws(()=>parseBatchPage(s,'<html><body>변형 구조</body></html>'),SourceError);
 if(ext==='html'){
  const malformed=body.replace(f==='dima'?'2026.12.14':'2026-12-14','2026-99-99');
  assert.throws(()=>parseBatchPage(s,malformed),SourceError);
  assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
  assert.deepEqual(parseBatchPage(s,body.replace('<head>','<head><meta name="robots" content="noindex">')),result);
 }else{
  assert.throws(()=>parseBatchPage(s,body.replace('coss.kaywon.ac.kr','invalid.example')),SourceError);
 }
});
test('password-protected DU entries are not collected',()=>{
 const s=sources.find(s=>s.id==='du_main');
 const body=readFileSync(new URL('fixtures/du_main.html',import.meta.url),'utf8');
 assert.equal(parseBatchPage(s,body.replace("'N'","'Y'")).items.length,1);
});
