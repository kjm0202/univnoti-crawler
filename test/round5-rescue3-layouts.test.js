import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError } from '../src/parser.js';
import { parseBatchPage, round5Rescue3Candidates, round5Rescue3Routes, normalizeRound5Rescue3Identity } from '../src/round5-rescue3-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-rescue3-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(697,712),aliases=hasParentDocs ? read('aliases.json') : null,evidence=hasParentDocs ? read('list-checks.json') : null;
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=s=>createHash('sha256').update(s).digest('hex');
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
test('five schools and fifteen exact collision-free sources',()=>{
  assert.equal(sources.length,15);
  assert.equal(new Set(sources.map(s=>s.university_id)).size,5);
  assert.deepEqual(sources,round5Rescue3Candidates());
  assert.equal(new Set(sources.map(s=>s.id)).size,15);
  assert.equal(new Set(sources.map(s=>canonical(s.url))).size,15);
  const inv=readInventory();
  if(hasParentDocs){
   assert.equal(aliases.length,1);
   const alias=aliases[0],school=inv.get(alias.university_id);
   assert.equal(alias.university_id,'남서울대학교');
   assert.equal(school.domain,alias.from_domain);
   assert.equal(alias.source_url,'https://nsu.ac.kr/');
   assert.equal(alias.host,'www.namseoul.net');
   assert.equal(alias.target_url,'https://www.namseoul.net/mainIntro/intro.do');
   assert.ok(alias.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(alias.checked_at)));
   school.aliases=[...new Set([...(school.aliases??[]),alias.host])];
  }
  const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
  const merged=[...existing];
  for(const s of sources){
    const installed=existing.find(x=>x.id===s.id);
    if(installed)assert.deepEqual(installed,s);
    else {
      assert.ok(!existing.some(x=>canonical(x.url)===canonical(s.url)||x.channels.some(c=>c.id===s.id)),s.id);
      merged.push(s);
    }
    assert.equal(s.channels.length,1);
    assert.equal(s.channels[0].id,s.id);
    assert.ok(categories.has(s.channels[0].category));
  }
  validateCatalog(inv,merged);
});
test('descriptor hash and dated original evidence for every board; exact five-school CSV',{skip: !hasParentDocs}, ()=>{
  assert.equal(evidence.length,sources.length);
  for(const s of sources){
    const e=evidence.find(x=>x.source_id===s.id);
    assert.ok(e,s.id);
    assert.equal(e.university_id,s.university_id);
    assert.equal(e.descriptor_sha256,hash(JSON.stringify(sorted(s))));
    assert.ok(e.item_count>=e.dated_count&&e.dated_count>0,s.id);
    assert.ok(e.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(e.checked_at)));
    assert.deepEqual(e.original,{status:200,title_matches:true,date_matches:true,verified:true});
    assert.equal(new URL(e.original_url).hostname,s.allowed_hosts[0]);
    normalizeRound5Rescue3Identity(s,new URL(e.original_url));
  }
  const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
  const rows=parse(readFileSync(new URL('review.csv',bundle),'utf8'),{columns:true,skip_empty_lines:true});
  assert.equal(rows.length,5);assert.equal(new Set(rows.map(r=>r['학교명'])).size,5);
  const boardRows=parse(readFileSync(new URL('board-review.csv',bundle),'utf8'),{columns:true,skip_empty_lines:true});
  assert.equal(boardRows.length,15);
  for(const r of rows){
    assert.deepEqual(Object.keys(r),headers);
    assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
    assert.equal(r['확인시각(UTC)'],evidence.filter(e=>e.university_id===r['학교명']).map(e=>e.checked_at).sort().at(-1));
  }
  for(const r of boardRows){
    const s=sources.find(s=>s.url===r['목록 링크']);
    const e=evidence.find(e=>e.source_id===s?.id);
    assert.ok(e);
    assert.equal(r['확인시각(UTC)'],e.checked_at);
    assert.equal(r['확인일'],new Date(Date.parse(e.checked_at)+9*3600000).toISOString().slice(0,10));
  }
});
for(const s of sources)test(s.id+' synthetic parsing, duplicate identity, route validation and malformed structure rejection',()=>{
  const body=fixture(s),r=round5Rescue3Routes[s.id];
  const result=parseBatchPage(s,body);
  assert.equal(result.nextUrl,null);
  assert.equal(result.items.length,2);
  assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
  assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
  assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
  for(const item of result.items){
    assert.deepEqual(item.channel_ids,[s.id]);
    assert.equal(new URL(item.original_url).hostname,s.allowed_hosts[0]);
    const u=new URL(item.original_url);
    normalizeRound5Rescue3Identity(s,u);
    assert.equal(item.canonical_key,hash(u.href));
    const malicious=new URL(item.original_url);malicious.hostname='invalid.example';
    assert.throws(()=>normalizeRound5Rescue3Identity(s,malicious),SourceError);
  }
  assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
  const malformed=r.family==='nsu_main'?body.replace('action="/detail.do"','action="/other.do"'):body.replace(/<th>(제목|Title)<\/th>/,'<th>잘못된 열</th>');
  assert.throws(()=>parseBatchPage(s,malformed),SourceError);
  assert.throws(()=>parseBatchPage(s,body.replace('2026-12-14','2026-99-99')),SourceError);
  assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
  assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
  assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body),result);
});
test('KIU decoded board identity is checked before constructing canonical key',()=>{
  const s=sources.find(x=>x.id==='kiu_main');
  const item=parseBatchPage(s,fixture(s)).items[0],url=new URL(item.original_url);
  const raw=url.searchParams.get('mv_data').split('|')[0];
  const fields=new URLSearchParams(Buffer.from(raw,'base64').toString());
  fields.set('nav_code','kiu1540189656');
  url.searchParams.set('mv_data',Buffer.from(fields.toString()).toString('base64')+'||');
  assert.throws(()=>normalizeRound5Rescue3Identity(s,url),/bad_detail_url/);
});
test('NSU public GET forms skip private rows and reject unknown action',()=>{
  const s=sources.find(x=>x.id==='nsu_main'),body=fixture(s);
  const hidden=body.replace(/'910001','N'/g,"'910001','Y'");
  assert.equal(parseBatchPage(s,hidden).items.length,1);
  assert.throws(()=>parseBatchPage(s,body.replace('pop_pass_open','unknown_open')),/bad_detail_url/);
});
test('DGIST rejects malformed handler and DSU rejects wrong board and duplicate identity query',()=>{
  const dg=sources.find(x=>x.id==='dgist_main');
  assert.throws(()=>parseBatchPage(dg,fixture(dg).replace('return false;','alert(1);')),/missing_link/);
  const s=sources.find(x=>x.id==='dsu_career'),body=fixture(s);
  assert.throws(()=>parseBatchPage(s,body.replace('pCode=je_notice','pCode=board')),/bad_detail_url/);
  assert.throws(()=>parseBatchPage(s,body.replace('idx=910001','idx=910001&amp;idx=910002')),/bad_detail_url/);
});

