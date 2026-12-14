import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {SourceError} from '../src/parser.js';
import {round5Rescue1Candidates,round5Rescue1Routes,parseBatchPage,normalizeRound5Rescue1Identity} from '../src/round5-rescue1-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-rescue1-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(663,681);
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);

test('five schools, exact routes, no catalog collisions',()=>{
 assert.deepEqual(sources,round5Rescue1Candidates());
 assert.equal(new Set(sources.map(s=>s.university_id)).size,5);
 assert.equal(new Set(sources.map(s=>s.id)).size,sources.length);
 assert.equal(new Set(sources.map(s=>canonical(s.url))).size,sources.length);
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
 const merged=[...existing];
 for(const s of sources){
   const installed=existing.find(x=>x.id===s.id);
   if(installed)assert.deepEqual(installed,s);
   else{assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s)}
   assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);assert.ok(categories.has(s.channels[0].category));
   if(s.id.startsWith('donga_'))assert.equal(s.max_bytes,5000000);
 }
 validateCatalog(readInventory(),merged);
});
test('live evidence and review rows cover every candidate',{skip: !hasParentDocs}, ()=>{
 const evidence=read('list-checks.json');
 assert.equal(evidence.length,sources.length);
 for(const s of sources){
   const e=evidence.find(x=>x.source_id===s.id);
   assert.ok(e,s.id);assert.equal(e.descriptor_sha256,createHash('sha256').update(JSON.stringify(sorted(s))).digest('hex'));
   assert.equal(e.list_status,200);assert.ok(e.item_count>=e.dated_count&&e.dated_count>0,s.id);
   assert.ok(e.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(e.checked_at)));
   assert.equal(e.original.status,200);assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
   assert.equal(new URL(e.original_url).hostname,s.allowed_hosts[0]);
   if(s.id.startsWith('ut_'))assert.ok(e.original_checks.some(x=>x.form_get&&x.verified),s.id);
 }
 const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
 const rows=parse(readFileSync(new URL('review.csv',bundle),'utf8'),{columns:true,skip_empty_lines:true});
 assert.equal(rows.length,5);assert.equal(new Set(rows.map(r=>r['학교명'])).size,5);
 for(const r of rows){
   assert.deepEqual(Object.keys(r),headers);
   assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
   assert.equal(r['확인시각(UTC)'],evidence.filter(e=>e.university_id===r['학교명']).map(e=>e.checked_at).sort().at(-1));
 }
 const boards=parse(readFileSync(new URL('board-review.csv',bundle),'utf8'),{columns:true,skip_empty_lines:true});
 assert.equal(boards.length,sources.length);
});
for(const s of sources)test(s.id+' parses synthetic rows, deduplicates and rejects malformed content',()=>{
 const html=fixture(s),r=round5Rescue1Routes[s.id],result=parseBatchPage(s,html);
 assert.equal(result.nextUrl,null);assert.equal(result.items.length,2);
 assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const i of result.items){
  assert.deepEqual(i.channel_ids,[s.id]);assert.ok(!i.original_url.includes('jsessionid'));
  const u=new URL(i.original_url);normalizeRound5Rescue1Identity(s,u);
  assert.equal(i.canonical_key,createHash('sha256').update(u.href).digest('hex'));
 }
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,html.replace('2026-12-14','2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},html),SourceError);
 assert.throws(()=>parseBatchPage(s,html.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
 assert.deepEqual(parseBatchPage(s,html.replace('</head>','<meta name="robots" content="noindex"></head>')),result);
 if(r.family==='donga'){
   assert.throws(()=>parseBatchPage(s,html.replace('data-cms-board-bbs-code="'+r.board+'"','data-cms-board-bbs-code="wrong"')),SourceError);
   assert.throws(()=>parseBatchPage(s,html.replace(/href="[^"]+"/,'href="https://untrusted.example.org/notice"')),SourceError);
 }else{
   assert.throws(()=>parseBatchPage(s,html.replace('<th>제목</th>','<th>다른 열</th>')),SourceError);
   if(r.family==='changwon')assert.throws(()=>parseBatchPage(s,html.replace('data-id="900001"','data-id="bad"')),SourceError);
   else assert.throws(()=>parseBatchPage(s,html.replace(/href="[^"]+"/,'href="https://untrusted.example.org/notice"')),SourceError);
 }
});
test('UT form rejects other board and conflicting duplicate IDs',()=>{
 const s=sources.find(s=>s.id==='ut_main'),html=fixture(s);
 assert.throws(()=>parseBatchPage(s,html.replace('name="bbsId" value="BBSMSTR_000000000059"','name="bbsId" value="BBSMSTR_000000000060"')),SourceError);
 assert.throws(()=>parseBatchPage(s,html.replace('name="nttId" value="900002"','name="nttId" value="900002"><input type="hidden" name="nttId" value="999999"')),SourceError);
});
test('Donga known external recruitment shortcut is skipped; arbitrary external links are rejected',()=>{
 const s=sources.find(s=>s.id==='donga_main'),html=fixture(s);
 const modified=html.replace(/href="[^"]+"/,'href="https://dxrcrt.donga.ac.kr/employee/schedule"');
 assert.equal(parseBatchPage(s,modified).items.length,2);
 assert.throws(()=>parseBatchPage(s,modified.replace('/employee/schedule','/employee/unknown')),SourceError);
});
