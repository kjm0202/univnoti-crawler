import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError, mergeNotices } from '../src/parser.js';
import { parseBatchPage, normalizeRound5Univ2a2Identity, round5Univ2a2Candidates, needsRound5Univ2a2Dates, completeRound5Univ2a2Date, verifyRound5Univ2a2Original } from '../src/round5-univ2a2-layouts.js';
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-univ2a2-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const candidates=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(784,796), evidence=hasParentDocs ? read('list-checks.json') : null;
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href;};
const csv=name=>parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
const hash=s=>createHash('sha256').update(s).digest('hex');
test('12 descriptors, five inventory schools, exact channels and collision-free catalog',()=>{
 assert.equal(candidates.length,12);
 assert.deepEqual(candidates,round5Univ2a2Candidates());
 assert.equal(new Set(candidates.map(s=>s.university_id)).size,5);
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
  const u=new URL(e.original_url);normalizeRound5Univ2a2Identity(s,u);
  if(needsRound5Univ2a2Dates(s))assert.equal(e.detail_metadata_count,e.item_count);
 }
 const rows=csv('review.csv'),board=csv('board-review.csv');
 assert.equal(rows.length,5);assert.equal(new Set(rows.map(r=>r['학교명'])).size,5);
 for(const r of [...rows,...board]){
  assert.deepEqual(Object.keys(r),headers);
  assert.ok(r['확인시각(UTC)'].endsWith('Z'));
  assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
 }
 for(const r of rows)assert.equal(r['확인시각(UTC)'],board.filter(e=>e['학교명']===r['학교명']).map(e=>e['확인시각(UTC)']).sort().at(-1));
 for(const e of evidence)assert.ok(board.some(r=>r['목록 링크']===e.list_url&&r['원문 열람']===e.original_url));
});
for(const s of candidates)test(s.id+' synthetic list, strict route, dedup and structure rejection',()=>{
 const body=fixture(s),r=parseBatchPage(s,body);
 assert.equal(r.items.length,2);assert.equal(r.nextUrl,null);
 assert.deepEqual(r.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
 assert.notEqual(r.items[0].canonical_key,r.items[1].canonical_key);
 for(const [i,item] of r.items.entries()){
  assert.deepEqual(item.channel_ids,[s.id]);
  const u=new URL(item.original_url);normalizeRound5Univ2a2Identity(s,u);assert.equal(item.canonical_key,hash(u.href));
  if(needsRound5Univ2a2Dates(s)){
   assert.equal(item.published_at,null);assert.equal(item.list_month_day,'12-'+(14-i));
   const detail='<html><head><title>합성 상세</title></head><body><h2 id="bo_v_title"><span class="bo_v_tit">'+item.title+'</span></h2><div id="bo_v_info"><strong class="if_date"><span class="sound_only">작성일</span>26-12-'+(14-i)+' 09:00</strong></div></body></html>';
   assert.throws(()=>completeRound5Univ2a2Date(s,{...item},detail.replace('26-12-','26-11-')),/metadata_date_mismatch/);
   assert.throws(()=>completeRound5Univ2a2Date(s,{...item},detail.replace(item.title,'다른 합성 제목')),/metadata_title_mismatch/);
   completeRound5Univ2a2Date(s,item,detail);assert.equal(item.published_at,'2026-12-'+(14-i));assert.ok(!('list_month_day' in item));
  }else assert.equal(item.published_at,'2026-12-'+(14-i));
 }
 const m=new Map();mergeNotices(m,r.items);mergeNotices(m,r.items);assert.equal(m.size,2);
 const repeated=body.replace(/<\/tbody>/,body.match(/<tbody>\s*(<tr>[\s\S]*?<\/tr>)/)[1]+'</tbody>');
 assert.equal(parseBatchPage(s,repeated).items.length,2);
 assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('<th>제목</th>','<th>잘못된 열</th>')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(needsRound5Univ2a2Dates(s)?'>12-14<':'>2026-12-14<','>2026-99-99<')),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace(/href="[^"]+"/,'href="https://untrusted.example.org/notice"')),SourceError);
 assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
 assert.throws(()=>parseBatchPage(s,body.replace('합성 공지 목록','Access denied')),SourceError);
 assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body).items,parseBatchPage(s,body).items);
});
test('detail IDs cannot cross known boards; pagination aliases share identity',()=>{
 const sh=candidates.find(s=>s.id==='shyu_main');const body=fixture(sh);
 assert.throws(()=>parseBatchPage(sh,body.replace('bbsid=notice','bbsid=job')),/bad_detail_url/);
 const a=parseBatchPage(sh,body).items[0],b=parseBatchPage(sh,body.replace('pageno=1','pageno=2')).items[0];assert.equal(a.canonical_key,b.canonical_key);
 const sw=candidates.find(s=>s.id==='songwon_admission');assert.throws(()=>parseBatchPage(sw,fixture(sw).replace('boardID=NEWS','boardID=NOTICE')),/bad_detail_url/);
 const sc=candidates.find(s=>s.id==='scau_main');assert.throws(()=>parseBatchPage(sc,fixture(sc).replace("'N'","'Y'")),/bad_detail_url/);
 const wd=candidates.find(s=>s.id==='wdu_main');assert.throws(()=>parseBatchPage(wd,fixture(wd).replace('BOARDSEQ=2038','BOARDSEQ=9999')),/bad_detail_url/);
});
