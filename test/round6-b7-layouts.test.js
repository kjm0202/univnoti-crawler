import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {readInventory,validateCatalog} from '../src/catalog.js';
import {SourceError} from '../src/parser.js';
import {reviewDescriptors,parseBatchPage,normalizeRound6B7Identity} from '../src/round6-b7-layouts.js';

const dir=new URL('../../docs/round6-b7-review/',import.meta.url);
const json=n=>JSON.parse(readFileSync(new URL(n,dir),'utf8'));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const candidates=hasParentDocs?json('candidates.json'):reviewDescriptors;
const stable=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]))):x;
const hash=x=>createHash('sha256').update(x).digest('hex');
const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
const schools=['인천가톨릭대학교','광신대학교','국립목포해양대학교','한국전통문화대학교','전주기전대학','대구공업대학교'];

test('verified descriptors, collisions, evidence and review coverage',()=>{
  assert.deepEqual(reviewDescriptors,candidates);
  assert.equal(candidates.length,11);
  assert.equal(new Set(candidates.map(s=>s.university_id)).size,4);
  const checks=hasParentDocs?json('list-checks.json'):null;
  if(hasParentDocs){
    assert.equal(checks.length,11);
    assert.equal(checks.reduce((n,e)=>n+e.dated_count,0),184);
  }
  const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
  const merged=[...existing];
  for(const s of candidates){
    const duplicate=existing.find(x=>x.id===s.id);
    if(duplicate)assert.deepEqual(duplicate,s);else merged.push(s);
    if(hasParentDocs){
      const e=checks.find(x=>x.source_id===s.id);
      assert.equal(e.descriptor_sha256,hash(JSON.stringify(stable(s))));
      assert.equal(e.list_url,s.url);
      assert.equal(e.list_status,200);
      assert.ok(e.item_count>=e.dated_count&&e.dated_count>0);
      assert.equal(e.original.status,200);
      for(const flag of ['title_matches','date_matches','host_allowed','policy_allowed','verified'])assert.equal(e.original[flag],true);
      normalizeRound6B7Identity(s,new URL(e.original_url));
      assert.equal(e.original_url,e.original.url);
      assert.ok(e.checked_at.endsWith('Z')&&e.original.checked_at.endsWith('Z'));
    }
  }
  validateCatalog(readInventory(),merged);
  if(hasParentDocs){
    for(const file of ['review.csv','board-review.csv']){
      const rows=parse(readFileSync(new URL(file,dir),'utf8'),{columns:true,skip_empty_lines:true});
      assert.deepEqual(rows.map(r=>r['학교명']),schools);
      for(const r of rows){
        assert.deepEqual(Object.keys(r),headers);
        assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));
      }
    }
  }
});
for(const s of candidates)test(s.id+' synthetic fixture, route, dates, dedup and access failures',()=>{
  const fixture=readFileSync(new URL('fixtures/'+s.id+'.html',import.meta.url),'utf8');
  const parsed=parseBatchPage(s,fixture);
  assert.equal(parsed.nextUrl,null);
  assert.deepEqual(parsed.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
  assert.deepEqual(parsed.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
  assert.notEqual(parsed.items[0].canonical_key,parsed.items[1].canonical_key);
  for(const i of parsed.items){
    assert.deepEqual(i.channel_ids,[s.id]);
    const u=new URL(i.original_url);
    normalizeRound6B7Identity(s,u);u.searchParams.sort();
    assert.equal(i.canonical_key,hash(u.href));
    const bad=new URL(i.original_url);bad.hostname='evil.example';
    assert.throws(()=>normalizeRound6B7Identity(s,bad),SourceError);
    const changed=new URL(i.original_url);changed.searchParams.set('action','delete');
    assert.throws(()=>normalizeRound6B7Identity(s,changed),SourceError);
  }
  const row=fixture.split('\n')[1];assert.ok(row.includes('합성 게시글 첫째'));
  assert.equal(parseBatchPage(s,fixture.replace(row,row+'\n'+row)).items.length,2);
  assert.throws(()=>parseBatchPage(s,fixture.replace('2026-12-14','2026-99-99')),SourceError);
  assert.throws(()=>parseBatchPage(s,fixture.replace('합성 공지 목록','Access denied')),SourceError);
  assert.throws(()=>parseBatchPage(s,'<html><body>로그인이 필요합니다<input type="password"></body></html>'),SourceError);
  assert.throws(()=>parseBatchPage({...s,label:'변조 목록'},fixture),SourceError);
  assert.throws(()=>parseBatchPage(s,fixture,s.url+'#wrong'),SourceError);
  assert.deepEqual(parseBatchPage(s,fixture.replace('<head>','<head><meta name="robots" content="noindex,nofollow">')),parsed);
});
