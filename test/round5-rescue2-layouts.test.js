import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError } from '../src/parser.js';
import { round5Rescue2Candidates, parseBatchPage, normalizeRound5Rescue2Identity } from '../src/round5-rescue2-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-rescue2-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(681,697), aliases=hasParentDocs ? read('aliases.json') : null, evidence=hasParentDocs ? read('list-checks.json') : null;
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const sha=v=>createHash('sha256').update(v).digest('hex');
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href;};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
const readCsv=name=>parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
const kst=t=>new Date(Date.parse(t)+9*3600000).toISOString().slice(0,10);

test('five schools, sixteen exact descriptors, in-memory verified alias and collision-free catalog',()=>{
 assert.deepEqual(sources,round5Rescue2Candidates());
 assert.equal(sources.length,16);
 assert.equal(new Set(sources.map(s=>s.university_id)).size,5);
 assert.equal(new Set(sources.map(s=>s.id)).size,16);
 assert.equal(new Set(sources.map(s=>canonical(s.url))).size,16);
 const ids=sources.flatMap(s=>s.channels.map(c=>c.id));
 assert.equal(ids.length,23);assert.equal(new Set(ids).size,23);
 const inv=readInventory();
 if(hasParentDocs){
  assert.equal(aliases.length,1);
  const a=aliases[0];
  assert.deepEqual(Object.keys(a).sort(),['checked_at','from_domain','host','source_url','target_url','university_id']);
  assert.equal(a.university_id,'국립경국대학교');
  assert.equal(a.from_domain,'andong.ac.kr');assert.equal(a.host,'www.gknu.ac.kr');
  assert.equal(new URL(a.source_url).hostname.replace(/^www\./,''),a.from_domain);
  assert.equal(new URL(a.target_url).hostname,a.host);
  assert.equal(inv.get(a.university_id).domain,a.from_domain);
  assert.ok(a.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(a.checked_at)));
  inv.get(a.university_id).aliases=[...new Set([...(inv.get(a.university_id).aliases??[]),a.host])];
 }
 const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')),merged=[...existing];
 for(const s of sources){
   assert.ok(s.channels.every(c=>categories.has(c.category)&&c.campus===null));
   const installed=existing.find(x=>x.id===s.id);
   if(installed)assert.deepEqual(installed,s);
   else{
     assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>s.channels.some(n=>n.id===c.id))),s.id);
     merged.push(s);
   }
 }
 validateCatalog(inv,merged);
});

test('all live records match descriptor SHA-256, dated counts, and original field proof',{skip: !hasParentDocs}, ()=>{
 assert.equal(evidence.length,sources.length);
 for(const s of sources){
   const e=evidence.find(x=>x.source_id===s.id);
   assert.ok(e,s.id);
   assert.equal(e.descriptor_sha256,sha(JSON.stringify(stable(s))));
   assert.equal(e.list_url,s.url);
   assert.ok(e.item_count>=e.dated_count&&e.dated_count>0,s.id);
   assert.ok(e.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(e.checked_at)));
   assert.equal(e.original.status,200);
   assert.equal(e.original.verified,true);
   assert.equal(e.original.title_matches,true);
   assert.equal(e.original.date_matches,true);
   assert.equal(e.original_date_present,true);
   assert.equal(e.original.list_date_authoritative,true);
   assert.equal(new URL(e.original_url).hostname,s.allowed_hosts[0]);
   if(s.id.startsWith('dgau_')){
     assert.equal(e.original.date_selector,'li.bo_v_idate');
     assert.equal(e.original.date_match_kind,'original_yy_mm_dd_matches_full_list_date');
   }
 }
 const schools=readCsv('review.csv'),boards=readCsv('board-review.csv');
 assert.equal(schools.length,5);assert.equal(new Set(schools.map(r=>r['학교명'])).size,5);
 assert.equal(boards.length,sources.length);
 for(const row of [...schools,...boards]){
   assert.deepEqual(Object.keys(row),headers);
   assert.equal(row['확인일'],kst(row['확인시각(UTC)']));
   const e=evidence.find(e=>e.list_url===row['목록 링크']);
   assert.ok(e);assert.equal(row['원문 열람'],e.original_url);
 }
 for(const row of schools)assert.equal(row['확인시각(UTC)'],evidence.filter(e=>e.university_id===row['학교명']).map(e=>e.checked_at).sort().at(-1));
 for(const row of boards)assert.equal(row['확인시각(UTC)'],evidence.find(e=>e.list_url===row['목록 링크']).checked_at);
});

for(const s of sources)test(s.id+' synthetic parse, identity and fail-closed structure',()=>{
 const body=fixture(s),result=parseBatchPage(s,body);
 assert.equal(result.nextUrl,null);
 assert.deepEqual(result.items.slice(0,2).map(x=>x.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.deepEqual(result.items.slice(0,2).map(x=>x.published_at),['2026-12-14','2026-12-13']);
 assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
 assert.deepEqual(result.items.slice(0,2).map(x=>x.channel_ids),s.id==='gknu_main'?[['gknu_school'],['gknu_academic']]:[[s.id],[s.id]]);
 for(const i of result.items){
   const u=new URL(i.original_url);
   assert.equal(u.hostname,s.allowed_hosts[0]);
   normalizeRound5Rescue2Identity(s,u);
   assert.equal(i.canonical_key,sha(u.href));
 }
 const isGJUE=s.id.startsWith('gjue_')&&s.id!=='gjue_lms';
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(isGJUE?'<p class="subject">제목</p>':'<th>제목</th>','<p>잘못된 열</p>')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(/2026[-.]12[-.]14/,'2026-99-99')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
 assert.throws(()=>parseBatchPage(s,'<meta name="univnoti" content="noindex">'+body),SourceError);
 assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body),result);
 const u=new URL(result.items[0].original_url);u.hostname='untrusted.example.org';
 assert.throws(()=>normalizeRound5Rescue2Identity(s,u),SourceError);
});

test('gknu category routing, duplicate merge, unknown category fallback and fixed JS grammar',()=>{
 const s=sources.find(s=>s.id==='gknu_main'),body=fixture(s);
 assert.deepEqual(new Set(parseBatchPage(s,body).items.flatMap(x=>x.channel_ids)),new Set(s.channels.map(c=>c.id)));
 const unknown=parseBatchPage(s,body.replace('학교소식','합성분류'));
 assert.deepEqual(unknown.items[0].channel_ids,['gknu_other']);
 const dup=parseBatchPage(s,body.replaceAll('880002','880001'));
 assert.equal(dup.items.length,7);
 assert.deepEqual(dup.items[0].channel_ids,['gknu_school','gknu_academic']);
 assert.throws(()=>parseBatchPage(s,body.replaceAll('viewBoard(880001);','viewBoard(880001);alert(1);')),SourceError);
});

test('daegu pinned href and regular click share article identity; different board paths fail',()=>{
 const s=sources.find(s=>s.id==='daegu_academic'),body=fixture(s);
 const dup=parseBatchPage(s,body.replaceAll('880002','880001'));
 assert.equal(dup.items.length,1);
 assert.throws(()=>parseBatchPage(s,body.replace('/article/DG159/detail/','/article/DG163/detail/')),SourceError);
 const item=parseBatchPage(s,body).items[0],u=new URL(item.original_url);
 u.searchParams.set('pageIndex','2');normalizeRound5Rescue2Identity(s,u);
 assert.equal(sha(u.href),item.canonical_key);
});

test('LMS query variants dedup; inconsistent identifiers and unsafe detail routes fail',()=>{
 const s=sources.find(s=>s.id==='gjue_lms'),body=fixture(s),item=parseBatchPage(s,body).items[0];
 const u=new URL(item.original_url);u.searchParams.set('display','30');u.searchParams.set('start','21');
 normalizeRound5Rescue2Identity(s,u);assert.equal(sha(u.href),item.canonical_key);
 assert.throws(()=>parseBatchPage(s,body.replace('ARTL_NUM=880001','ARTL_NUM=880001&amp;ARTL_NUM=880099')),SourceError);
 const g=sources.find(s=>s.id==='gnue_cec'),gbody=fixture(g);
 assert.throws(()=>parseBatchPage(g,gbody.replace('nttId=880001','nttId=880001&amp;nttId=880099')),SourceError);
 const d=sources.find(s=>s.id==='dgau_academic');
 assert.throws(()=>parseBatchPage(d,fixture(d).replace('/notice_aff/','/notice_job/')),SourceError);
});
