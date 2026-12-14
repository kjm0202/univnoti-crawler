import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {parseBatchPage,normalizeRound6B2Identity,draftDescriptors,pendingGjcuDescriptors} from '../src/round6-b2-layouts.js';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const hasParentDocs=fs.existsSync(new URL('../../docs/',import.meta.url));
const sources=hasParentDocs?read('../../docs/round6-b2-review/candidates.json'):read('../sources.json').filter(s=>draftDescriptors.some(d=>d.id===s.id));
const stable=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]))):x;
test('every candidate passes combined catalog, live hash and original verification',()=>{
  validateCatalog(readInventory(),[...read('../sources.json').filter(s=>!sources.some(x=>x.id===s.id)),...sources]);
  assert.equal(new Set(sources.map(s=>s.id)).size,sources.length);
  if(hasParentDocs){
    const checks=read('../../docs/round6-b2-review/list-checks.json');
    assert.equal(checks.length,sources.length);
    for(const s of sources){
      const c=checks.find(c=>c.source_id===s.id);
      assert.ok(c);
      assert.equal(c.descriptor_sha256,createHash('sha256').update(JSON.stringify(stable(s))).digest('hex'));
      assert.equal(c.list_status,200);
      assert.ok(c.item_count>0);
      assert.equal(c.item_count,c.dated_count);
      assert.equal(c.original.status,200);
      assert.equal(c.original.title_matches,true);
      assert.equal(c.original.date_matches,true);
      assert.equal(c.original.verified,true);
    }
  }
});
for(const s of sources){
  const body=fs.readFileSync(new URL('./fixtures/'+s.id+'.html',import.meta.url),'utf8');
  test(s.id+' parses two synthetic dated notices and stable distinct IDs',()=>{
    const {items,nextUrl}=parseBatchPage(s,body);
    assert.equal(nextUrl,null);
    assert.equal(items.length,2);
    assert.deepEqual(items.map(i=>i.published_at),['2026-12-01','2026-12-02']);
    assert.deepEqual(items[0].channel_ids,[s.channels[0].id]);
    assert.notEqual(items[0].canonical_key,items[1].canonical_key);
    assert.equal(new URL(items[0].original_url).origin,new URL(s.url).origin);
    const u=new URL(items[0].original_url);
    normalizeRound6B2Identity(s,u);
    u.searchParams.sort();
    assert.equal(items[0].canonical_key,createHash('sha256').update(u.href).digest('hex'));
  });
  test(s.id+' refuses modified descriptor, missing date, foreign routes and blocked pages',()=>{
    assert.throws(()=>parseBatchPage({...s,label:'altered'},body),/unverified_list_route/);
    assert.throws(()=>parseBatchPage(s,body,s.url+'&page=2'),/unverified_list_route/);
    assert.throws(()=>parseBatchPage(s,body.replace(/2026[.-]12[.-]01/,'날짜 없음')),/bad_date/);
    assert.throws(()=>normalizeRound6B2Identity(s,new URL('https://invalid.example/notice')),/untrusted_url/);
    assert.throws(()=>parseBatchPage(s,'<html><body>접근이 차단되었습니다</body></html>'),/blocked/);
  });
}
test('DJU cannot rewrite article board membership or use arbitrary onclick links',()=>{
  const s=sources.find(s=>s.id==='dju_main');
  const body=fs.readFileSync(new URL('./fixtures/dju_main.html',import.meta.url),'utf8');
  const url=new URL(parseBatchPage(s,body).items[0].original_url);
  url.searchParams.set('bbsId','999');
  assert.throws(()=>normalizeRound6B2Identity(s,url),/bad_detail_url/);
  assert.throws(()=>parseBatchPage(s,body.replace('data-id="1001"','data-id="bad"')),/bad_detail_url/);
});
test('KCU only accepts its exact public notice detail action',()=>{
  const s=sources.find(s=>s.id==='kcu_admission');
  const body=fs.readFileSync(new URL('./fixtures/kcu_admission.html',import.meta.url),'utf8');
  assert.throws(()=>parseBatchPage(s,body.replace("moveNoticeDetail('notice', 1001)","moveNoticeDetail('mass', 1001)")),/bad_detail_url/);
});
const pending=hasParentDocs?read('../../docs/round6-b2-review/pending-gjcu-descriptors.json'):pendingGjcuDescriptors;
for(const s of pending){
  const body=fs.readFileSync(new URL('./fixtures/'+s.id+'.json',import.meta.url),'utf8');
  test(s.id+' pending JSON POST layout parses synthetic data without body or author fields',()=>{
    const {items}=parseBatchPage(s,body);
    assert.equal(items.length,2);
    assert.deepEqual(items.map(i=>i.published_at),['2026-12-01','2026-12-02']);
    assert.equal(new URL(items[0].original_url).searchParams.get('code'),s.request.fields.code);
    assert.notEqual(items[0].canonical_key,items[1].canonical_key);
    const data=JSON.parse(body);
    data.boardList[0].code='OTHER';
    assert.throws(()=>parseBatchPage(s,JSON.stringify(data)),/bad_json_item/);
    data.boardList[0].code=s.request.fields.code;data.boardList[0].date='26.12.03';
    assert.throws(()=>parseBatchPage(s,JSON.stringify(data)),/bad_date/);
  });
}
