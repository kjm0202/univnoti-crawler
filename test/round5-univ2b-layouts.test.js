import { beforeCheongjuMigration } from './cheongju-history.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {SourceError,mergeNotices} from '../src/parser.js';
import {parseBatchPage,round5Univ2bCandidates,round5Univ2bRoutes,normalizeRound5Univ2bIdentity} from '../src/round5-univ2b-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-univ2b-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(beforeCheongjuMigration(readFileSync(new URL('../sources.json',import.meta.url),'utf8'))).slice(796,809);
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const canonical=u=>{const url=new URL(u);url.searchParams.sort();return url.href};

test('13 distinct board descriptors and collision-free inventory',()=>{
  assert.equal(sources.length,13);assert.equal(new Set(sources.map(s=>s.university_id)).size,4);
  assert.deepEqual(sources,round5Univ2bCandidates());
  const existing=JSON.parse(beforeCheongjuMigration(readFileSync(new URL('../sources.json',import.meta.url),'utf8')));
  const merged=[...existing];
  for(const s of sources){
    const installed=existing.find(x=>x.id===s.id);
    if(installed)assert.deepEqual(installed,s);
    else {assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s);}
  }
  assert.equal(new Set(sources.map(s=>canonical(s.url))).size,13);
  assert.equal(new Set(sources.flatMap(s=>s.channels.map(c=>c.id))).size,13);
  validateCatalog(readInventory(),merged);
});

test('all candidate descriptors backed by live list and original evidence',{skip: !hasParentDocs}, ()=>{
 const evidence=read('list-checks.json');assert.equal(evidence.length,sources.length);
 for(const s of sources){
  const e=evidence.find(x=>x.source_id===s.id);assert.ok(e,s.id);
  assert.equal(e.descriptor_sha256,createHash('sha256').update(JSON.stringify(sorted(s))).digest('hex'));
  assert.ok(e.item_count>=e.dated_count&&e.dated_count>0);
  assert.equal(e.original.status,200);assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
  assert.ok(e.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(e.checked_at)));
  assert.equal(new URL(e.original_url).hostname,s.allowed_hosts[0]);
 }
 const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
 for(const name of ['review.csv','board-review.csv']){
   const rows=parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
   assert.equal(rows.length,name==='review.csv'?4:13);
   for(const r of rows){
     assert.deepEqual(Object.keys(r),headers);
     assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
     if(name==='review.csv')assert.equal(r['확인시각(UTC)'],evidence.filter(e=>e.university_id===r['학교명']).map(e=>e.checked_at).sort().at(-1));
   }
 }
});

for(const s of sources)test(s.id+' synthetic parsing, route, date and deduplication',()=>{
 const body=fixture(s),r=round5Univ2bRoutes[s.id];
 const result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);
 assert.deepEqual(result.items.map(i=>i.title),['합성 공지 1','합성 공지 2']);
 assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const item of result.items){
  assert.deepEqual(item.channel_ids,[s.id]);assert.equal(new URL(item.original_url).hostname,s.allowed_hosts[0]);
  const url=new URL(item.original_url);normalizeRound5Univ2bIdentity(s,url);
  assert.equal(item.canonical_key,createHash('sha256').update(url.href).digest('hex'));
 }
 const map=new Map();mergeNotices(map,result.items);mergeNotices(map,result.items);assert.equal(map.size,2);
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('2026-12-14','2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(/href="[^"]+"/,'href="https://untrusted.example.org/notice"')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(r.family==='kboard'?'kboard-search-form-'+r.board:'<th>제목</th>','변경된 구조')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학'},body),SourceError);
 assert.deepEqual(parseBatchPage(s,body.replace('</head>','<meta name="robots" content="noindex"></head>')),result);
 const dup=body.replace(/(<tr><td[\s\S]*?<\/tr>)/,'$1$1');assert.equal(parseBatchPage(s,dup).items.length,2);
 if(r.family==='kboard')assert.deepEqual(parseBatchPage(s,body.replaceAll('pageid=1','pageid=2')).items.map(i=>i.canonical_key),result.items.map(i=>i.canonical_key));
 if(r.family==='ntt')assert.deepEqual(parseBatchPage(s,body.replaceAll('pageIndex=1','pageIndex=2')).items.map(i=>i.canonical_key),result.items.map(i=>i.canonical_key));
});
test('KBoard identity is host scoped and distinguishes admission from main website',()=>{
 const a=sources.find(s=>s.id==='cha_main'),b=sources.find(s=>s.id==='cha_teacher'),c=sources.find(s=>s.id==='cha_admission');
 const get=s=>parseBatchPage(s,fixture(s)).items[0].canonical_key;
 assert.equal(get(a),get(b));assert.notEqual(get(a),get(c));
});
test('different board routes reject identical article IDs from other boards',()=>{
 const s=sources.find(s=>s.id==='ptu_main');
 assert.throws(()=>parseBatchPage(s,fixture(s).replace('/bbs/www/310/','/bbs/www/312/')),/bad_detail_url/);
 const n=sources.find(s=>s.id==='cju_main');
 assert.throws(()=>parseBatchPage(n,fixture(n).replace('bbsNo=881','bbsNo=882')),/bad_detail_url/);
 assert.throws(()=>parseBatchPage(n,fixture(n).replace('bbsNo=881','bbsNo=881&amp;bbsNo=881')),/bad_detail_url/);
});
