import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { reviewDescriptors, parseBatchPage, normalizeRound5College2bIdentity } from '../src/round5-college2b-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const readJSON=url=>JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8'));
const candidates=hasParentDocs ? readJSON('../../docs/round5-college2b-review/candidates.json') : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(519,560);
const sources=readJSON('../sources.json');
const fixture=source=>readFileSync(new URL(`fixtures/${source.id}.html`,import.meta.url),'utf8');
const stable=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]))):x;
const rowSelector=source=>source.id.startsWith('ca_')?'.board_list_body > .body_row':source.id.startsWith('yju_')?'ul.notice-wrap > li':source.id.startsWith('hosan_')?'.board_list > ul > li':'tbody tr';
const serialize=doc=>doc.toString();

test('catalog matches implementation, all eleven schools, unique sources and channels',()=>{
  assert.deepEqual(candidates,reviewDescriptors);
  const merged=[...sources];
  for(const candidate of candidates){
    const installed=merged.find(s=>s.id===candidate.id);
    if(installed)assert.deepEqual(installed,candidate);else merged.push(candidate);
  }
  const result=validateCatalog(readInventory(),merged);
  assert.equal(result.sources,merged.length);
  assert.equal(new Set(candidates.map(s=>s.university_id)).size,11);
  assert.equal(new Set(candidates.map(s=>s.id)).size,candidates.length);
});
for(const source of candidates){
  test(`${source.id}: dated fixture, canonical identity, dedup, and strict rejection`,()=>{
    const html=fixture(source);const {items,nextUrl}=parseBatchPage(source,html);
    assert.equal(nextUrl,null);assert.equal(items.length,2);
    assert.deepEqual(items.map(i=>i.title),['합성 공지 A','합성 공지 B']);
    assert.deepEqual(items.map(i=>i.published_at),['2026-01-01','2026-01-02']);
    assert.notEqual(items[0].canonical_key,items[1].canonical_key);
    for(const item of items){
      assert.deepEqual(item.channel_ids,[source.id]);
      assert.equal(new URL(item.original_url).hostname,new URL(source.url).hostname);
      const u=new URL(item.original_url);normalizeRound5College2bIdentity(source,u);u.searchParams.sort();
      assert.equal(item.canonical_key,createHash('sha256').update(u.href).digest('hex'));
    }
    const duplicate=parseHTML(html).document;const row=duplicate.querySelector(rowSelector(source));
    const clone=row.cloneNode(true);const a=clone.querySelector('a[href]');
    if(a){const u=new URL(a.getAttribute('href'),source.url);u.searchParams.set('page','17');a.setAttribute('href',u.href);}
    row.parentElement.appendChild(clone);
    assert.equal(parseBatchPage(source,serialize(duplicate)).items.length,2);
    const badDate=parseHTML(html).document;
    const stamp=badDate.querySelector('.date,.bo_date,.td_datetime');stamp.textContent='2026.02.31';
    assert.throws(()=>parseBatchPage(source,serialize(badDate)),/bad_date/);
    const badRoute=parseHTML(html).document;const first=badRoute.querySelector(rowSelector(source));
    const anchor=first.querySelector('a[href]');
    if(anchor)anchor.setAttribute('href','https://example.invalid/notice?id=900001');
    else first.querySelector('.td_subject').setAttribute('onclick',"javascript:fn_egov_inqire_notice('BBSMSTR_000000000001', '900001');");
    assert.throws(()=>parseBatchPage(source,serialize(badRoute)),/untrusted_url|bad_detail_url/);
    const wrongBoard=parseHTML(html).document;const wrong=wrongBoard.querySelector(rowSelector(source));const wrongLink=wrong.querySelector('a[href]');
    if(wrongLink){const u=new URL(wrongLink.getAttribute('href'),source.url);const boardKey=['mCode','mgr_seq','boardId','menukey','bbsid','boardUid','bbsId','bo_table'].find(k=>u.searchParams.has(k));if(boardKey)u.searchParams.set(boardKey,'invalid');else u.pathname=u.pathname.replace(/\/\d+\/(\d+)\/artclView\.do$/,'/0/$1/artclView.do');wrongLink.setAttribute('href',u.href);}else wrong.querySelector('.td_subject').setAttribute('onclick',"javascript:fn_egov_inqire_notice('BBSMSTR_000000000001', '900001');");
    assert.throws(()=>parseBatchPage(source,serialize(wrongBoard)),/bad_detail_url/);
    assert.throws(()=>parseBatchPage(source,'<html><body><div>unexpected list</div></body></html>'),/missing_table|missing_list/);
    assert.throws(()=>parseBatchPage(source,html,source.url+'&page=99'),/unverified_list_route/);
    assert.throws(()=>parseBatchPage(source,html.replace('<title>합성 게시판</title>','<title>Access denied</title>')),/blocked/);
    assert.throws(()=>parseBatchPage({...source,label:'변조'},html),/unverified_list_route/);
  });
}

test('live evidence covers every exact descriptor and original is verified',{skip: !hasParentDocs}, ()=>{
  const checks=readJSON('../../docs/round5-college2b-review/list-checks.json');
  assert.equal(checks.length,candidates.length);
  for(const source of candidates){
    const c=checks.find(x=>x.source_id===source.id);assert.ok(c,source.id);
    assert.equal(c.descriptor_sha256,createHash('sha256').update(JSON.stringify(stable(source))).digest('hex'));
    assert.ok(c.item_count>=1&&c.dated_count>=1,source.id);
    assert.equal(c.original.status,200);assert.equal(c.original.title_matches,true);assert.equal(c.original.date_matches,true);assert.equal(c.original.verified,true);assert.equal(c.original.host_allowed,true);assert.equal(c.original.policy_allowed,true);
    assert.ok(Number.isFinite(Date.parse(c.checked_at))&&c.checked_at.endsWith('Z'));
    const u=new URL(c.original_url);normalizeRound5College2bIdentity(source,u);
  }
});
