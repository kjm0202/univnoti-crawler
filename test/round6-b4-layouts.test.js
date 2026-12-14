import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseHTML} from 'linkedom';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {reviewDescriptors,parseBatchPage,parseRound6B4Html,normalizeRound6B4Identity,matchOriginal} from '../src/round6-b4-layouts.js';

const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const candidates=hasParentDocs?read('../../docs/round6-b4-review/candidates.json'):reviewDescriptors;
const fixture=s=>readFileSync(new URL('./fixtures/'+s.id+'.html',import.meta.url),'utf8');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;

test('exact candidate registry, collision-free catalog and live evidence',()=>{
  assert.deepEqual(reviewDescriptors,candidates);
  validateCatalog(readInventory(),[...read('../sources.json').filter(s=>!candidates.some(c=>c.id===s.id)),...candidates]);
  assert.equal(candidates.length,18);
  assert.equal(new Set(candidates.map(s=>s.university_id)).size,5);
  if(hasParentDocs){
    const checks=read('../../docs/round6-b4-review/list-checks.json');
    for(const s of candidates){
      const r=checks.find(x=>x.source_id===s.id);
      assert.ok(r);
      assert.equal(r.descriptor_sha256,createHash('sha256').update(JSON.stringify(canonical(s))).digest('hex'));
      assert.equal(r.list_status,200);
      assert.ok(r.item_count>0);
      assert.equal(r.dated_count,r.item_count);
      assert.equal(r.original.status,200);
      assert.equal(r.original.title_matches,true);
      assert.equal(r.original.date_matches,true);
      assert.equal(r.original.verified,true);
      assert.equal(r.original.policy_allowed,true);
    }
  }
});
for(const s of candidates)test(s.id+' synthetic list, dates, URLs and identity',()=>{
  const result=parseBatchPage(s,fixture(s));
  assert.equal(result.nextUrl,null);
  assert.equal(result.items.length,2);
  assert.deepEqual(result.items.map(i=>i.title),['합성 공지 A','합성 공지 B']);
  assert.deepEqual(result.items.map(i=>i.published_at),['2026-01-02','2026-01-03']);
  assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
  for(const item of result.items){
    assert.deepEqual(item.channel_ids,[s.id]);
    assert.equal(new URL(item.original_url).origin,new URL(s.url).origin);
    const url=new URL(item.original_url);
    normalizeRound6B4Identity(s,url);
    url.searchParams.sort();
    assert.equal(item.canonical_key,createHash('sha256').update(url.href).digest('hex'));
    assert.doesNotMatch(item.original_url,/session|token|password/i);
  }
  const changed={...s,label:'변조'};
  assert.throws(()=>parseBatchPage(changed,fixture(s)),/unverified_list_route/);
  assert.throws(()=>parseBatchPage(s,fixture(s),s.url+'#other'),/unverified_list_route/);
  assert.throws(()=>parseBatchPage(s,fixture(s).replaceAll('2026-01-02','2026-02-31')),/bad_date/);
  assert.throws(()=>parseBatchPage(s,'<html><body><h1>Access denied</h1></body></html>'),/blocked/);
});
test('cross-school URLs and wrong board keys fail',()=>{
  const s=candidates.find(x=>x.id==='mtu_main');
  assert.throws(()=>parseBatchPage(s,fixture(s).replaceAll('view.do?','https://example.org/view.do?')),/untrusted_url/);
  assert.throws(()=>parseBatchPage(s,fixture(s).replaceAll('mId=156','mId=157')),/bad_detail_url/);
  assert.throws(()=>parseBatchPage(s,fixture(s).replaceAll('brdIdx=900001','brdIdx=900001&amp;token=secret')),/use_public_permanent_url/);
});
test('production hook recognizes only reviewed descriptor',()=>{
  const s=candidates.find(x=>x.id==='mtu_main');
  const document=parseHTML(fixture(s)).document;
  assert.equal(parseRound6B4Html({...s,id:'unreviewed'},document,{}),null);
});
test('original metadata check does not mistake login navigation for an access wall',()=>{
  const s=candidates.find(x=>x.id==='stu_lms');
  const body='<html><head><title>합성 게시판</title></head><body><a>로그인</a><form><input type="password"></form><div class="ubboard_view"><div class="subject"><h3>합성 공지 A</h3></div><div class="info"><div class="date">작성일 : 2026-01-02 12:00</div></div></div></body></html>';
  const item={title:'합성 공지 A',published_at:'2026-01-02'};
  const result=matchOriginal(s,body,item);
  assert.equal(result.title_matches,true);assert.equal(result.date_matches,true);
  assert.equal(matchOriginal(s,body,{...item,published_at:'2026-01-03'}).date_matches,false);
  assert.equal(matchOriginal(s,body,{...item,title:'다른 합성 공지'}).title_matches,false);
});

