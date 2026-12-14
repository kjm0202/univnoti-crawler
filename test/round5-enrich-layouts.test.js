import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { parse as parseCsv } from 'csv-parse/sync';
import { parseHTML } from 'linkedom';
import { parseBatchPage, enrichRoutes, normalizeRound5EnrichIdentity } from '../src/round5-enrich-layouts.js';
import { mergeNotices, parsePage, SourceError } from '../src/parser.js';
import { readInventory, validateCatalog } from '../src/catalog.js';
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const candidates=hasParentDocs ? json('../../docs/round5-enrich-review/candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(560,632);
const checks=hasParentDocs ? json('../../docs/round5-enrich-review/list-checks.json') : null;
const existing=json('../sources.json');
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(sorted(v))).digest('hex');
const fixture=s=>readFileSync(new URL('./fixtures/'+s.id+'.'+(s.adapter==='json'?'json':'html'),import.meta.url),'utf8');
const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];

test('catalog: distinct URL, source and channel IDs, valid categories, exact evidence digest and original proof',()=>{
  assert.ok(candidates.length>0);if(hasParentDocs)assert.equal(candidates.length,checks.length);
  assert.equal(new Set(candidates.map(s=>s.id)).size,candidates.length);
  assert.equal(new Set(candidates.map(s=>canonical(s.url))).size,candidates.length);
  if(hasParentDocs)assert.equal(new Set(checks.map(c=>c.source_id)).size,candidates.length);
  assert.ok([...enrichRoutes.keys()].every(id=>candidates.some(s=>s.id===id)));
  const merged=[...existing];
  for(const s of candidates){
    const installed=merged.find(x=>x.id===s.id);
    if(installed)assert.deepEqual(installed,s);else merged.push(s);
    assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);assert.ok(categories.has(s.channels[0].category));
    if(hasParentDocs){
     const c=checks.find(x=>x.source_id===s.id);assert.ok(c,s.id);
     assert.equal(c.descriptor_sha256,hash(s));assert.equal(c.list_url,s.url);
     assert.ok(c.item_count>0);assert.equal(c.item_count,c.dated_count);
     assert.equal(c.original.status,200);assert.equal(c.original.title_matches,true);assert.equal(c.original.date_matches,true);
     assert.equal(c.original.verified,true);assert.equal(c.original.host_allowed,true);assert.equal(c.original.policy_allowed,true);
     assert.ok(c.original_urls.includes(c.original_url));assert.ok(s.allowed_hosts.includes(new URL(c.original_url).hostname));
     assert.ok(c.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(c.checked_at)));
    }
    assert.ok(!existing.some(x=>x.id!==s.id&&(canonical(x.url)===canonical(s.url)||x.channels.some(ch=>ch.id===s.id))));
  }
  validateCatalog(readInventory(),merged);
});
test('CU: list row/pagination context is excluded from identity, original reader URL stays intact',()=>{
  for(const s of candidates.filter(s=>enrichRoutes.get(s.id)?.family==='cu')){
    const body=fixture(s), first=parseBatchPage(s,body).items[0];
    const doc=parseHTML(body).document, anchor=doc.querySelector('tbody tr a');
    const url=new URL(anchor.getAttribute('href'));
    const raw=new URLSearchParams(Buffer.from(url.searchParams.get('mv_data').slice(0,-2),'base64').toString());
    raw.set('listNo','99');raw.set('startPage','30');
    url.searchParams.set('mv_data',Buffer.from(raw.toString()).toString('base64')+'||');
    anchor.setAttribute('href',url.href);
    const changed=parseBatchPage(s,doc.toString()).items[0];
    assert.equal(changed.canonical_key,first.canonical_key);
    assert.notEqual(changed.original_url,first.original_url);
    assert.equal(changed.original_url,url.href);
    const a=new URL(first.original_url),b=new URL(changed.original_url);
    normalizeRound5EnrichIdentity(s,a);normalizeRound5EnrichIdentity(s,b);
    assert.equal(a.href,b.href);
    raw.set('code','unreviewed_board');url.searchParams.set('mv_data',Buffer.from(raw.toString()).toString('base64')+'||');
    anchor.setAttribute('href',url.href);
    assert.throws(()=>parseBatchPage(s,doc.toString()),/bad_detail_url/);
  }
});
test('Hannam: pinned state and page context cannot create another canonical key',()=>{
  for(const s of candidates.filter(s=>enrichRoutes.get(s.id)?.family==='hannam')){
    const body=fixture(s), first=parseBatchPage(s,body).items[0];
    const doc=parseHTML(body).document,anchor=doc.querySelector('tbody tr a');
    const url=new URL(anchor.getAttribute('href'),s.url);
    url.searchParams.set('pPageNo','2');url.searchParams.set('pRowCount','30');url.searchParams.set('isGongjiPostList','Y');
    anchor.setAttribute('href',url.href);
    const changed=parseBatchPage(s,doc.toString()).items[0];
    assert.equal(changed.canonical_key,first.canonical_key);
    assert.equal(changed.original_url,url.href);
  }
});
test('review CSV: exact 8 columns, 30 schools, UTC/KST date agreement',{skip: !hasParentDocs}, ()=>{
  for(const name of ['review.csv','board-review.csv']){
    const records=parseCsv(readFileSync(new URL('../../docs/round5-enrich-review/'+name,import.meta.url),'utf8'));
    assert.deepEqual(records.shift(),headers);
    for(const row of records){assert.equal(row.length,8);assert.ok(row[5].endsWith('Z'));assert.equal(row[4],new Date(Date.parse(row[5])+9*3600000).toISOString().slice(0,10));}
    if(name==='review.csv'){assert.equal(records.length,30);assert.equal(new Set(records.map(r=>r[0])).size,30);}
  }
});
for(const s of candidates)test(s.id+': synthetic structure, date, reader URL, canonical identity and malformed input',()=>{
  const body=fixture(s), result=parseBatchPage(s,body);
  assert.equal(result.nextUrl,null);
  assert.equal(result.items.length,2);
  assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
  assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
  assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
  for(const item of result.items){
    assert.deepEqual(item.channel_ids,[s.id]);
    assert.match(item.canonical_key,/^[a-f0-9]{64}$/);
    assert.equal(new URL(item.original_url).protocol,'https:');
    assert.ok(s.allowed_hosts.includes(new URL(item.original_url).hostname));
    assert.notEqual(item.original_url,s.url);
    assert.deepEqual(Object.keys(item).sort(),['canonical_key','channel_ids','original_url','published_at','title']);
  }
  assert.throws(()=>parseBatchPage(s,s.adapter==='json'?'{}':'<html><body>합성 오류</body></html>'),SourceError);
  assert.throws(()=>parseBatchPage(s,body.replaceAll(/2026[-.]12[-.](?:13|14)/g,'2026-99-99')),SourceError);
  assert.throws(()=>parseBatchPage(s,body,s.url+(s.url.includes('?')?'&':'?')+'wrong=1'),/unverified_list_route/);
  if(s.adapter==='html'){
    assert.deepEqual(parseBatchPage(s,'<meta name="robots" content="noindex">'+body),result);
    assert.throws(()=>parseBatchPage(s,'<meta name="univnoti" content="noindex">'+body),SourceError);
    assert.throws(()=>parseBatchPage(s,'<html><title>403 - forbidden</title>'+body),SourceError);
  }
  const map=new Map();
  mergeNotices(map,result.items);mergeNotices(map,parseBatchPage(s,body).items);
  assert.equal(map.size,2);
  // Same article in another list row must collapse, even if the display text differs.
  let duplicate;
  if(s.adapter==='json'){
    const j=JSON.parse(body);j.brdList.push({...j.brdList[0],title:'합성 중복 제목'});duplicate=JSON.stringify(j);
  }else{
    const family=enrichRoutes.get(s.id)?.family;
    const doc=parseHTML(body).document;
    const row=doc.querySelector(family==='silla'?'ol.isDataList > li':family==='joongbu'?'#listView > ul':'tbody tr');
    assert.ok(row,s.id);
    row.parentElement.appendChild(row.cloneNode(true));
    duplicate=doc.toString();
  }
  assert.equal(parseBatchPage(s,duplicate).items.length,2);
  if(!enrichRoutes.has(s.id))assert.deepEqual(parsePage(s,body),result);
  else {
    assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
    const family=enrichRoutes.get(s.id).family;
    if(family==='bnue')assert.throws(()=>parseBatchPage(s,body.replace('BOARD_000000','BOARD_999999')),SourceError);
    if(family==='cje'){
      const j=JSON.parse(body);j.brdList[0].menu_id='other';assert.throws(()=>parseBatchPage(s,JSON.stringify(j)),SourceError);
      j.brdList[0].menu_id=enrichRoutes.get(s.id).menu;j.brdList[0].private_yn='Y';assert.equal(parseBatchPage(s,JSON.stringify(j)).items.length,1);
    }
  }
});
