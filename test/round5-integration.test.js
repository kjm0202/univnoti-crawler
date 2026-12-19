import { beforeCheongjuMigration } from './cheongju-history.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { parsePage } from '../src/parser.js';
import { readInventory, validateCatalog, verifyFixtures } from '../src/catalog.js';
import { validateSources } from '../src/pipeline.js';
import { metadataContext, completeMetadata } from '../src/detail-metadata.js';
import { decodeBody } from '../src/fetch.js';
import { sourceRequestOptions } from '../src/source-request.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const raw = beforeCheongjuMigration(readFileSync(new URL('../sources.json', import.meta.url)));
const sources = JSON.parse(raw);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = s => readFileSync(new URL(`./fixtures/${s.id}.${{html:'html',rss:'xml',json:'json'}[s.adapter]}`,import.meta.url),'utf8');
const byId = id => sources.find(s => s.id === id);

test('Round 4 baseline retains all 452 descriptors byte-for-byte and identical production parse output', () => {
  const offset = 207736;
  assert.equal(raw[offset], 44);
  assert.equal(digest(Buffer.concat([raw.subarray(0, offset), Buffer.from('\n]\n')])), '4a280d612bf87c58f27fe7e3d18c9f5be52a513f84744396fcdb25fbf6bd02ef');
  assert.equal(digest(JSON.stringify(sources.slice(0,452).map(s=>[s.id,parsePage(s,fixture(s))]))),'85b85158e6d3155b61b10ba6b50495889778e6c7ec4644210f489a65289cae24');
});

test('all 13 Round 5 bundles match the production parser and every subscription channel has a fixture', async () => {
  const additions=[];
  for (const [name,start,end] of [
    ['college1',452,491],
    ['college2a',491,519],
    ['college2b',519,560],
    ['enrich',560,632],
    ['final1',632,644],
    ['final2',644,663],
    ['rescue1',663,681],
    ['rescue2',681,697],
    ['rescue3',697,712],
    ['univ1',712,757],
    ['univ2a1',757,784],
    ['univ2a2',784,796],
    ['univ2b',796,809],
  ]) {
    const batch=hasParentDocs ? JSON.parse(readFileSync(new URL(`../../docs/round5-${name}-review/candidates.json`,import.meta.url))) : sources.slice(start,end);
    const {parseBatchPage}=await import(`../src/round5-${name}-layouts.js`);
    for(const s of batch) assert.deepEqual(parsePage(s,fixture(s)),parseBatchPage(s,fixture(s)),s.id);
    additions.push(...batch);
  }
  assert.equal(additions.length,357);
  assert.deepEqual(sources.slice(452,809),additions);
  const reviewed=sources.slice(0,809), result=validateCatalog(readInventory(),reviewed);
  assert.equal(result.configured,327);
  assert.equal(result.missing.length,76);
  assert.deepEqual(verifyFixtures(reviewed),{sources:809,channels:911,rows:1585});
});

test('the YIT POST and Namseoul host exceptions are limited to reviewed institutions and routes',()=>{
  const yit=byId('yit_main');
  assert.equal(sourceRequestOptions(yit).method,'POST');
  assert.throws(()=>validateSources([{...yit,university_id:'모의대학교'}]),/bad_source_request/);
  assert.throws(()=>validateSources([{...yit,url:yit.url.replace('R01.do','R02.do')}]),/bad_source_request/);
  const nsu=byId('nsu_main');
  assert.equal(validateSources([nsu]).sources,1);
  assert.throws(()=>validateSources([{...nsu,university_id:'모의대학교'}]),/bad_source/);
  assert.throws(()=>validateSources([{...nsu,allowed_hosts:['other.namseoul.net']}]),/bad_source/);
});

test('Suwon Catholic metadata has a scoped 20-request budget and validates real list month/day before storing the date',async()=>{
  for(const id of ['suwoncatholic_main','suwoncatholic_academic']){
    const source=byId(id),page={...parsePage(source,fixture(source)),bytes:0},context=metadataContext(source);
    assert.equal(context.remaining,20);
    assert.equal(metadataContext(byId('gachon_job')).remaining,8);
    const initial=structuredClone(page.items),calls=[];
    const fetcher=async url=>{
      calls.push(url);const item=initial.find(i=>i.original_url===url);
      assert.ok(item);
      return new Response(`<html><head><title>합성 상세</title></head><body><h2 id="bo_v_title"><span class="bo_v_tit">${item.title}</span></h2><div id="bo_v_info"><strong class="if_date"><span class="sound_only">작성일</span>26-${item.list_month_day} 09:00</strong></div></body></html>`,{headers:{'content-type':'text/html'}});
    };
    await completeMetadata(source,page,fetcher,{decodeBody,userAgent:'test',context});
    assert.equal(calls.length,2);assert.equal(context.remaining,18);
    assert.deepEqual(page.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
    assert.ok(page.items.every(i=>!('list_month_day' in i)));
    const again={items:structuredClone(initial),bytes:0};
    await completeMetadata(source,again,fetcher,{decodeBody,userAgent:'test',context});
    assert.equal(calls.length,2);assert.deepEqual(again.items,page.items);
    const changed={items:structuredClone(initial),bytes:0};changed.items[0].list_month_day='11-14';
    await assert.rejects(completeMetadata(source,changed,fetcher,{decodeBody,userAgent:'test',context}),/metadata_date_mismatch/);
  }
});
