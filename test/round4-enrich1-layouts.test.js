import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { parseBatchPage, enrich1Routes, normalizeRound4Enrich1Identity } from '../src/round4-enrich1-layouts.js';
import { mergeNotices, SourceError } from '../src/parser.js';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const existing=json('../sources.json');
const candidates=hasParentDocs?json('../../docs/round4-enrich1-review/candidates.json'):existing.filter(s=>Object.hasOwn(enrich1Routes,s.id));
const checks=hasParentDocs?json('../../docs/round4-enrich1-review/list-checks.json'):null;
const fixture=id=>readFileSync(new URL(`./fixtures/${id}.html`,import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(sorted(v))).digest('hex');
const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
test('unique sources and channels, exact evidence digest, original proof and full catalog',()=>{
  assert.ok(candidates.length>0);if(hasParentDocs)assert.equal(candidates.length,checks.length);
  assert.equal(new Set(candidates.map(s=>s.id)).size,candidates.length);
  assert.equal(new Set(candidates.map(s=>canonical(s.url))).size,candidates.length);
  assert.deepEqual(Object.keys(enrich1Routes).sort(),candidates.map(s=>s.id).sort());
  const merged=[...existing];
  const other=hasParentDocs?readdirSync(new URL('../../docs/',import.meta.url)).filter(n=>/^round4-.*-review$/.test(n)&&n!=='round4-enrich1-review').flatMap(n=>{try{return json(`../../docs/${n}/candidates.json`)}catch{return []}}):existing.slice(202,452).filter(s=>!candidates.some(c=>c.id===s.id));
  for(const s of candidates){
    const installed=merged.find(x=>x.id===s.id);if(installed)assert.deepEqual(installed,s);else merged.push(s);
    assert.ok(!other.some(x=>x.id===s.id||canonical(x.url)===canonical(s.url)||x.channels?.some(c=>c.id===s.id)),s.id);
    assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);assert.ok(categories.has(s.channels[0].category));
    if (hasParentDocs) {
      const c=checks.find(x=>x.source_id===s.id);assert.ok(c,s.id);assert.equal(c.descriptor_sha256,hash(s));
      assert.equal(c.list_url,s.url);assert.ok(c.items>0);assert.equal(c.items,c.dated);assert.equal(c.original.status,200);assert.equal(c.original.title_matches,true);assert.equal(c.original.date_matches,true);assert.equal(c.original.verified,true);assert.equal(c.original.policy_allowed,true);assert.equal(c.original.host_allowed,true);assert.ok(c.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(c.checked_at)));
      assert.equal(new URL(c.original_url).hostname,s.allowed_hosts[0]);
    }
  }
  validateCatalog(readInventory(),merged);
});
for(const source of candidates)test(`${source.id}: synthetic list, exact dates, public links, channel routing and duplicate collapse`,()=>{
  const body=fixture(source.id);const {items,nextUrl}=parseBatchPage(source,body);assert.equal(nextUrl,null);assert.equal(items.length,2);assert.deepEqual(items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);assert.deepEqual(items.map(i=>i.published_at),['2026-12-14','2026-12-13']);assert.notEqual(items[0].canonical_key,items[1].canonical_key);
  for(const item of items){assert.deepEqual(item.channel_ids,[source.id]);assert.match(item.canonical_key,/^[a-f0-9]{64}$/);assert.equal(new URL(item.original_url).protocol,'https:');assert.equal(new URL(item.original_url).hostname,source.allowed_hosts[0]);assert.notEqual(item.original_url,source.url);assert.deepEqual(Object.keys(item).sort(),['canonical_key','channel_ids','original_url','published_at','title']);}
  assert.throws(()=>parseBatchPage(source,'<html><body>합성 오류</body></html>'),SourceError);
  assert.deepEqual(parseBatchPage(source, '<meta name="robots" content="noindex">' + body), parseBatchPage(source, body));
  assert.throws(()=>parseBatchPage({...source,university_id:'합성대학교'},body),/unverified_list_route/);
  assert.throws(()=>parseBatchPage({...source,url:source.url+(source.url.includes('?')?'&':'?')+'wrong=1'},body),/unverified_list_route/);
  assert.throws(()=>parseBatchPage(source,body.replace(/2026([.\-])\s*12\1\s*(?:13|14)/g,'2026-99-99')),SourceError);
  const family=enrich1Routes[source.id].family;
  if(family==='dongguk'||family==='dankook'||family==='korea')assert.throws(()=>parseBatchPage(source,body.replace('800001','bad-id')),SourceError);
  else if(family!=='table')assert.throws(()=>parseBatchPage(source,body.replace(source.allowed_hosts[0],'untrusted.example.org')),SourceError);
  else assert.throws(()=>parseBatchPage(source,body.replace(source.allowed_hosts[0],'untrusted.example.org')),SourceError);
});
test('SeoulTech duplicate nowpage values are context, original reader URL remains intact',()=>{
  for(const source of candidates.filter(s=>s.id.startsWith('seoultech_'))){
    const first=parseBatchPage(source,fixture(source.id)).items[0];const a=new URL(first.original_url),b=new URL(first.original_url);b.searchParams.set('nowpage','99');assert.ok(a.searchParams.has('nowpage'));normalizeRound4Enrich1Identity(source,a);normalizeRound4Enrich1Identity(source,b);assert.equal(a.href,b.href);assert.ok(new URL(first.original_url).searchParams.has('nowpage'));
  }
});
test('Korea Sejong common pinned article has same canonical key across sibling channels',()=>{
  const siblings=candidates.filter(s=>s.id.startsWith('korea_sejong_'));assert.ok(siblings.length>=2);const map=new Map();
  for(const s of siblings)mergeNotices(map,parseBatchPage(s,fixture(s.id)).items);
  const pinned=[...map.values()].find(i=>i.original_url.includes('/664/800001/'));assert.ok(pinned);assert.deepEqual(pinned.channel_ids.sort(),siblings.map(s=>s.id).sort());assert.equal(map.size,siblings.length+1);
});
test('Catholic category-filtered boards fail closed if server returns another category',()=>{
  for(const source of candidates.filter(s=>enrich1Routes[s.id].family==='catholic_category')){
    const body=fixture(source.id);const config=enrich1Routes[source.id];assert.throws(()=>parseBatchPage(source,body.replace(`<td>${config.category}</td>`,'<td>합성 다른 분류</td>')),/category_filter_not_exclusive/);
  }
});
