import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { validateCatalog,readInventory } from '../src/catalog.js';
import { parseBatchPage,normalizeRound5College1Identity,college1Routes } from '../src/round5-college1-layouts.js';
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle=new URL('../../docs/round5-college1-review/',import.meta.url);
const read=(name)=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const sources=hasParentDocs ? read('candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(452,491);
const aliases=hasParentDocs ? read('aliases.json') : null;
const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.'+(s.adapter==='json'?'json':'html'),import.meta.url),'utf8');
const sortObject=x=>Array.isArray(x)?x.map(sortObject):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sortObject(x[k])])):x;

test('candidate catalog and exact school aliases',()=>{
 const inv=readInventory();
 if(hasParentDocs){
  for(const a of aliases){
    const school=inv.get(a.university_id);
    assert.equal(school.domain,a.from_domain);
    assert.equal(new URL(a.target_url).hostname,a.host);
    assert.ok(Number.isFinite(Date.parse(a.checked_at)));
    school.aliases=[...(school.aliases??[]),a.host];
  }
 }
 const merged=[...existing];
 const canonical=url=>{const u=new URL(url);u.searchParams.sort();return u.href};
 const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
 const other=hasParentDocs ? readdirSync(new URL('../../docs/',import.meta.url)).filter(n=>/^round5-.*-review$/.test(n)&&n!=='round5-college1-review').flatMap(n=>{
   try{return JSON.parse(readFileSync(new URL('../../docs/'+n+'/candidates.json',import.meta.url),'utf8'))}catch(e){if(e.code==='ENOENT')return [];throw e}
 }) : null;
 assert.equal(new Set(sources.map(s=>s.university_id)).size,15);
 assert.equal(new Set(sources.map(s=>s.id)).size,sources.length);
 assert.deepEqual(Object.keys(college1Routes).sort(),sources.map(s=>s.id).sort());
 for(const s of sources){
   const installed=merged.find(x=>x.id===s.id);
   if(installed)assert.deepEqual(installed,s);else merged.push(s);
   if(hasParentDocs)assert.ok(!other.some(x=>x.id===s.id||canonical(x.url)===canonical(s.url)||x.channels?.some(c=>c.id===s.id)),s.id);
   assert.equal(s.channels.length,1);
   assert.equal(s.channels[0].id,s.id);
   assert.ok(categories.has(s.channels[0].category));
 }
 assert.equal(validateCatalog(inv,merged).sources,merged.length);
});

for(const source of sources){
 test(source.id+' synthetic parse, date, channels, dedup, identity',()=>{
   const body=fixture(source);
   const {items,nextUrl}=parseBatchPage(source,body);
   assert.equal(nextUrl,null);
   assert.equal(items.length,2);
   assert.deepEqual(items.map(i=>i.title),['합성 공지 101','합성 공지 102']);
   for(const x of items){
     assert.deepEqual(x.channel_ids,[source.id]);assert.equal(x.published_at,'2026-12-01');
     const u=new URL(x.original_url);
     assert.ok(source.allowed_hosts.includes(u.hostname));
     normalizeRound5College1Identity(source,u);
     assert.equal(x.canonical_key,createHash('sha256').update(u.href).digest('hex'));
   }
   assert.notEqual(items[0].canonical_key,items[1].canonical_key);
 });
 test(source.id+' malformed structure and route rejected',()=>{
   const body=fixture(source);
   if(source.adapter==='json'){
     const malformed=JSON.parse(body);malformed.list.data[0].bbs_id='999999';
     assert.throws(()=>parseBatchPage(source,JSON.stringify(malformed)),/bad_json_item/);
     assert.throws(()=>parseBatchPage(source,'{"list":{}}'),/missing_items/);
   }else{
     assert.throws(()=>parseBatchPage(source,'<html><body>합성 오류</body></html>'),/missing_table/);
     const {document}=parseHTML(body);
     const a=document.querySelector('a[href]');
     a.setAttribute('href','https://example.com/invalid');
     assert.throws(()=>parseBatchPage(source,document.toString()),/untrusted_url/);
     assert.throws(()=>parseBatchPage(source,body.replaceAll('2026.12.01','2026.02.30')),/bad_date/);
   }
   assert.throws(()=>parseBatchPage({...source,url:'https://example.com/'},body),/unverified_list_route/);
 });
}
test('DIST exact external shortcut is excluded without requesting it',()=>{
 const s=sources.find(s=>s.id==='dist_main');
 const body=fixture(s);
 const row='<tr><td class="subject"><p class="stitle"><a href="https://kbgoodjob.kbstar.com/job/GW000010.kb">합성 외부 링크</a></p></td><td class="date">2026.12.01</td></tr>';
 assert.equal(parseBatchPage(s,body.replace('</tbody>',row+'</tbody>')).items.length,2);
});
test('PIA wrong encoded board and duplicate article identifiers are rejected',()=>{
 const s=sources.find(s=>s.id==='pia_main'), body=fixture(s);
 const {document}=parseHTML(body);const a=document.querySelector('a[href]');const u=new URL(a.getAttribute('href'));
 const d=new URLSearchParams(Buffer.from(u.searchParams.get('data').slice(0,-2),'base64').toString('utf8'));
 d.set('DBTable','bbs_other');u.searchParams.set('data',Buffer.from(d.toString()).toString('base64')+'||');
 a.setAttribute('href',u.href);assert.throws(()=>parseBatchPage(s,document.toString()),/bad_detail_url/);
 const {items}=parseBatchPage(s,body);const dup=new URL(items[0].original_url);dup.searchParams.append('data',dup.searchParams.get('data'));assert.throws(()=>normalizeRound5College1Identity(s,dup),/bad_detail_url/);
});
test('KIT privacy flags and malformed response are fail closed',()=>{
 const s=sources.find(s=>s.id==='kit_campus');const j=JSON.parse(fixture(s));
 for(const x of j.list.data)x.secret=true;
 assert.throws(()=>parseBatchPage(s,JSON.stringify(j)),/missing_items/);
 delete j.list.data[0].secret;assert.throws(()=>parseBatchPage(s,JSON.stringify(j)),/bad_json_item/);
});
test('live evidence matches every descriptor hash and representative HTTP 200',{skip: !hasParentDocs}, ()=>{
 const checks=read('list-checks.json');
 assert.equal(checks.length,sources.length);
 for(const s of sources){
  const c=checks.find(c=>c.source_id===s.id);assert.ok(c);
  assert.equal(c.descriptor_sha256,createHash('sha256').update(JSON.stringify(sortObject(s))).digest('hex'));
  assert.ok(c.item_count>0&&c.dated_count===c.item_count);
  assert.equal(c.original.status,200);assert.ok(c.original.title_matches&&c.original.date_matches&&c.original.verified);
  assert.ok(c.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(c.checked_at)));
 }
});
