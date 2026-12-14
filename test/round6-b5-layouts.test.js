import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {SourceError} from '../src/parser.js';
import {parseBatchPage,round6B5Candidates,normalizeRound6B5Identity,isRound6B5JsonSource} from '../src/round6-b5-layouts.js';
const bundle=new URL('../../docs/round6-b5-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const sources=hasParentDocs?read('candidates.json'):round6B5Candidates();
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.'+(s.adapter==='json'?'json':'html'),import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
test('22 verified sources, six schools, catalog compatibility, no ID/channel/URL collisions',()=>{
 assert.equal(sources.length,22);
 assert.equal(new Set(sources.map(s=>s.university_id)).size,6);
 assert.deepEqual(sources,round6B5Candidates());
 assert.equal(new Set(sources.map(s=>s.id)).size,22);
 assert.equal(new Set(sources.map(s=>canonical(s.url))).size,22);
 if(hasParentDocs)assert.deepEqual(read('aliases.json'),[]);
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')),merged=[...existing];
 for(const s of sources){
  assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);
  const installed=existing.find(x=>x.id===s.id);
  if(installed)assert.deepEqual(installed,s);
  else{assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s);}
 }
 validateCatalog(readInventory(),merged);
});
test('exact descriptor hashes, successful originals, all seven school review rows',{skip:!hasParentDocs},()=>{
 const evidence=read('list-checks.json');
 assert.equal(evidence.length,22);assert.equal(evidence.reduce((n,e)=>n+e.dated_count,0),347);
 for(const s of sources){
  const e=evidence.find(x=>x.source_id===s.id);
  assert.ok(e,s.id);assert.equal(e.descriptor_sha256,hash(JSON.stringify(sorted(s))));
  assert.equal(e.list_url,s.url);assert.equal(e.university_id,s.university_id);
  assert.ok(e.dated_count>0&&e.item_count===e.dated_count);
  assert.equal(e.chain.at(-1).status,200);
  assert.ok(e.original_chain.every(x=>x.status===200));
  assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
  normalizeRound6B5Identity(s,new URL(e.original_url));
  if(s.adapter==='json')assert.equal(e.original.render_data_status,200);
 }
 const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
 for(const name of ['review.csv','board-review.csv']){
  const rows=parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
  assert.equal(rows.length,7);assert.equal(new Set(rows.map(r=>r['학교명'])).size,7);
  for(const r of rows){assert.deepEqual(Object.keys(r),headers);assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));}
 }
 const blocked=read('chsu-checks.json').slice(0,6);assert.equal(blocked.length,6);
 assert.ok(blocked.every(x=>x.status===200&&x.dated_rows===0));
 const originals=read('chsu-checks.json').filter(x=>x.kind==='representative_original');
 assert.equal(originals.length,6);assert.ok(originals.every(x=>x.status===200&&!x.title_matches&&!x.date_matches));
});
for(const s of sources)test(s.id+' synthetic parse, dedup, date and route rejection',()=>{
 const body=fixture(s),result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);assert.equal(result.items.length,2);
 assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 for(const i of result.items){
  assert.deepEqual(i.channel_ids,[s.id]);const u=new URL(i.original_url);
  normalizeRound6B5Identity(s,u);assert.equal(i.canonical_key,hash(u.href));
  const bad=new URL(i.original_url);bad.hostname='invalid.example';assert.throws(()=>normalizeRound6B5Identity(s,bad),SourceError);
  const extra=new URL(i.original_url);extra.searchParams.set('evil','1');assert.throws(()=>normalizeRound6B5Identity(s,extra),SourceError);
 }
 assert.throws(()=>parseBatchPage(s,body.replace('2026-12-14','2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
 if(s.adapter==='json'){
  const data=JSON.parse(body);data.data.list.push(data.data.list[0]);
  assert.equal(parseBatchPage(s,JSON.stringify(data)).items.length,2);
  data.data.list[0].SECRET_YN='Y';assert.throws(()=>parseBatchPage(s,JSON.stringify(data)),SourceError);
  assert.equal(isRound6B5JsonSource(s),true);assert.equal(isRound6B5JsonSource({...s,url:s.url+'&evil=1'}),false);
 }else{
  const inner=body.match(/<body>([\s\S]*)<\/body>/)[1];
  assert.equal(parseBatchPage(s,body.replace('</body>',inner+'</body>')).items.length,2);
  assert.throws(()=>parseBatchPage(s,body.replace('합성 공지 목록','Access denied')),SourceError);
  assert.deepEqual(parseBatchPage(s,body.replace('</head>','<meta name="robots" content="noindex"></head>')),result);
  assert.throws(()=>parseBatchPage(s,body.replace('</head>','<meta name="UnivNoti" content="noindex"></head>')),SourceError);
  assert.equal(isRound6B5JsonSource(s),false);
 }
});
