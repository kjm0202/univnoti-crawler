import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {schoolURL} from '../src/parser.js';
import {reviewDescriptors,parseBatchPage,parseRound6B3Html,normalizeRound6B3Identity,isRound6B3ReviewedMenuKey} from '../src/round6-b3-layouts.js';

const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const candidates=hasParentDocs?read('../../docs/round6-b3-review/candidates.json'):reviewDescriptors;
const fixture=s=>readFileSync(new URL('./fixtures/'+s.id+'.html',import.meta.url),'utf8');
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const sha=x=>createHash('sha256').update(x).digest('hex');

test('registry, evidence, catalog collisions, seven school reviews',()=>{
 assert.deepEqual(reviewDescriptors,candidates);
 assert.equal(candidates.length,17);
 assert.equal(new Set(candidates.map(s=>s.university_id)).size,7);
 const current=read('../sources.json');
 // Accept an already-integrated exact candidate, but never an existing conflicting descriptor.
 const pending=candidates.filter(s=>{const prior=current.find(c=>c.id===s.id);if(prior)assert.deepEqual(prior,s);return !prior;});
 const merged=[...current,...pending];
 for(const values of [merged.map(s=>s.id),merged.flatMap(s=>s.channels.map(c=>c.id)),merged.map(s=>{const u=new URL(s.url);u.searchParams.sort();return u.href+JSON.stringify(stable(s.request??null));})])assert.equal(new Set(values).size,values.length);
 // The existing shared parser does not recognize the four reviewed public sID keys until prime integrates the hook.
 const ccn=candidates.filter(s=>s.id.startsWith('ccn_'));
 const integrated=ccn.every(s=>{try{return schoolURL(s,s.url).href===s.url;}catch{return false;}});
 validateCatalog(readInventory(),integrated?merged:merged.filter(s=>!ccn.some(c=>c.id===s.id)));
 for(const s of ccn)assert.equal(isRound6B3ReviewedMenuKey(s,new URL(s.url),'sID'),true);
 if(hasParentDocs){
  const checks=read('../../docs/round6-b3-review/list-checks.json');
  for(const s of candidates){const r=checks.find(x=>x.source_id===s.id);assert.ok(r);assert.equal(r.descriptor_sha256,sha(JSON.stringify(stable(s))));assert.equal(r.list_url,s.url);assert.equal(r.list_status,200);assert.ok(r.dated_count>0&&r.dated_count<=r.item_count);assert.match(r.checked_at,/Z$/);assert.ok(Number.isFinite(Date.parse(r.checked_at)));assert.equal(r.original.status,200);assert.equal(r.original.title_matches,true);assert.equal(r.original.date_matches,true);assert.equal(r.original.verified,true);assert.equal(new URL(r.original.url).origin,new URL(s.url).origin);}
  for(const name of ['review.csv','board-review.csv']){const records=parse(readFileSync(new URL('../../docs/round6-b3-review/'+name,import.meta.url),'utf8'),{columns:true});assert.equal(records.length,7);assert.equal(new Set(records.map(r=>r['학교명'])).size,7);for(const r of records)assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));}
 }
});

for(const s of candidates)test(s.id+' synthetic list, dates, original and deduplication',()=>{
 const html=fixture(s),r=parseBatchPage(s,html);
 assert.equal(r.nextUrl,null);
 assert.equal(r.items.length,2);
 assert.deepEqual(r.items.map(i=>i.title),['합성 공지 A','합성 공지 B']);
 assert.deepEqual(r.items.map(i=>i.published_at),['2026-01-02','2026-01-03']);
 assert.notEqual(r.items[0].canonical_key,r.items[1].canonical_key);
 for(const item of r.items){assert.deepEqual(item.channel_ids,[s.id]);assert.equal(new URL(item.original_url).origin,new URL(s.url).origin);const url=new URL(item.original_url);normalizeRound6B3Identity(s,url);url.searchParams.sort();assert.equal(item.canonical_key,sha(url.href));assert.doesNotMatch(item.original_url,/token|session|password/i);}
 assert.throws(()=>parseBatchPage({...s,label:'변조'},html),/bad_source/);
 assert.throws(()=>parseBatchPage(s,html,s.url+'#other'),/unverified_list_route/);
 assert.throws(()=>parseBatchPage(s,html.replace('2026-01-02','2026-02-31')),/bad_date/);
 assert.throws(()=>parseBatchPage(s,'<html><body><h1>Access denied</h1></body></html>'),/blocked/);
 assert.throws(()=>parseBatchPage(s,html.replace('</body>','<script>NetFunnel_Action({});</script></body>')),/blocked/);
 const doc=parseHTML(html).document;
 assert.equal(parseRound6B3Html({...s,id:'unreviewed'},doc,{}),null);
 const first=doc.querySelector('tbody tr,.li_board > ul,ul.brd-lstp1 > li,ul.posts-list > li,ul.list-row > li');first.parentElement.append(first.cloneNode(true));assert.equal(parseBatchPage(s,doc.toString()).items.length,2);
});
test('CCN exact public menu exception rejects other values, duplicates and query keys',()=>{
 const s=candidates.find(x=>x.id==='ccn_admission'),url=new URL(s.url),item=parseBatchPage(s,fixture(s)).items[0];
 assert.equal(isRound6B3ReviewedMenuKey(s,new URL(item.original_url),'sID'),true);
 for(const v of [s.url.replace('02','03'),s.url+'&sID=02',s.url+'&token=x',s.url.replace('sID','sid'),s.url.replace('www.ccn.ac.kr','evil.example'),item.original_url.replace('Ipsi_Notice','Other')])assert.equal(isRound6B3ReviewedMenuKey(s,new URL(v),'sID'),false);
 assert.equal(isRound6B3ReviewedMenuKey({...s,label:'변조'},url,'sID'),false);
 assert.equal(isRound6B3ReviewedMenuKey(s,url,'sid'),false);
});
test('CMU time-only date remains unknown; restricted rows are excluded',()=>{
 const s=candidates.find(x=>x.id==='cmu_main'),html=fixture(s);
 assert.equal(parseBatchPage(s,html.replace('2026-01-02','12:30')).items[0].published_at,null);
 assert.equal(parseBatchPage(s,html.replace("'900001','N'","'900001','Y'")).items.length,1);
});
test('external and wrong board URLs rejected; passive login link is not a wall',()=>{
 const s=candidates.find(x=>x.id==='ggu_main'),html=fixture(s);
 assert.throws(()=>parseBatchPage(s,html.replace('href="/','href="https://evil.example/')),/bad_detail_url/);
 assert.throws(()=>parseBatchPage(s,html.replace('/sub01080105/view/','/sub01080101/view/')),/bad_detail_url/);
 assert.equal(parseBatchPage(s,html.replace('<body>','<body><nav><a href="/login">로그인</a></nav>')).items.length,2);
});
