import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {readSource, protectSchoolRequests} from '../src/fetch.js';
import {collect, validateSources} from '../src/pipeline.js';

const catalog=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8'));
const approved=catalog.find(source=>source.id==='ukp_main');
assert.ok(approved,'the reviewed KBoard descriptor must exist in the merged catalog');
const wait=async()=>{};
const priorSuccess='2026-12-13T00:00:00Z';
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const post=(id,title='합성 공지 '+id)=>({id,title});
const date='2026-12-14';

function forbidNetwork(t){
  const previous=globalThis.fetch;
  globalThis.fetch=()=>assert.fail('only the injected mock may serve this test');
  t.after(()=>{globalThis.fetch=previous;});
}

function harness(pages,{failOriginal=null}={}){
  // Pagination is a synthetic contract test. No production descriptor or
  // fixture is changed and no live board is claimed to expose this pager.
  const source={...structuredClone(approved),pagination:{container:'nav.pagination',next:'a.next',
    parameter:'pageIndex',first:1,step:1}};
  assert.deepEqual(validateSources([source]),{sources:1,channels:1});
  const requests=[];
  const originals=new Map();
  for(const rows of pages)for(const row of rows)if(!originals.has(row.id))originals.set(row.id,row);
  const list=(rows,index)=>'<table><tbody>'+rows.map(row=>
    '<tr><td class="kboard-list-title"><a href="?uid='+row.id+'&amp;mod=document&amp;pageid='+index+'">'+
    escape(row.title)+'</a></td><td class="kboard-list-date">09:10</td></tr>').join('')+
    '</tbody></table><nav class="pagination">'+(index<pages.length?'<a class="next" href="?pageIndex='+(index+1)+'">다음</a>':'')+'</nav>';
  const original=row=>'<div class="kboard-title"><h1>'+escape(row.title)+'</h1></div>'+
    '<div class="kboard-detail"><div class="detail-date"><span class="detail-name">작성일</span>'+
    '<span class="detail-value">'+date+' 09:10</span></div></div>';
  const fetcher=async(url,options={})=>{
    const target=new URL(url),base=new URL(source.url),headers=new Headers(options.headers);
    assert.equal(target.origin,base.origin);
    assert.equal(headers.get('cookie'),null);
    if(target.pathname==='/robots.txt')return new Response(null,{status:404});
    assert.equal(decodeURIComponent(target.pathname),decodeURIComponent(base.pathname),'unknown paths must not be requested');
    assert.equal(options.redirect,'manual');
    if(target.searchParams.has('uid')){
      const id=Number(target.searchParams.get('uid'));
      assert.ok(originals.has(id));assert.equal(target.searchParams.get('mod'),'document');
      assert.equal(options.method,'GET');
      requests.push({kind:'original',id,url});
      if(id===failOriginal)return new Response('',{status:503});
      return new Response(original(originals.get(id)),{headers:{'content-type':'text/html; charset=utf-8'}});
    }
    const index=Number(target.searchParams.get('pageIndex')??1);
    assert.ok(Number.isInteger(index)&&index>=1&&index<=pages.length);
    // A previous first-page validator cannot stand in for the other pages.
    assert.equal(headers.get('if-none-match'),null);
    assert.equal(headers.get('if-modified-since'),null);
    requests.push({kind:'list',page:index,url});
    return new Response(list(pages[index-1],index),{headers:{'content-type':'text/html; charset=utf-8',etag:'"page-'+index+'"'}});
  };
  return {source,requests,fetcher,safe:protectSchoolRequests(fetcher,wait)};
}

test('a second-page original failure prevents every ingest and preserves the successful baseline and validator',async t=>{
  forbidNetwork(t);
  const env=harness([[post(11001),post(11002)],[post(11001),post(11003)]],{failOriginal:11003});
  const state={id:env.source.id,url:env.source.url,allowed_hosts:structuredClone(env.source.allowed_hosts),
    request_config:null,last_success_at:priorSuccess,etag:'"previous-success"',last_modified:'Sun, 13 Dec 2026 00:00:00 GMT'};
  const calls=[];
  const db={
    from(table){assert.equal(table,'crawl_sources');return{select(){return this;},eq(){return this;},order(){return this;},range(){return{data:[state]};}};},
    async rpc(name,args){
      calls.push({name,args});
      if(name==='ingest_source')Object.assign(state,{last_success_at:'2026-12-14T00:00:00Z',etag:args.p_etag,last_modified:args.p_last_modified});
      else {assert.equal(name,'report_source_failure');state.last_error=args.p_reason;}
      return{data:name==='ingest_source'?1:null};
    },
  };
  const result=await collect({sources:[env.source],db,fetcher:env.fetcher,wait,log(){}});
  assert.deepEqual(result,{failed:1,checked:0,queued:0});
  assert.deepEqual(calls.map(call=>call.name),['report_source_failure']);
  assert.equal(calls[0].args.p_reason,'metadata_unavailable');
  assert.equal(state.last_success_at,priorSuccess);
  assert.equal(state.etag,'"previous-success"');
  assert.equal(state.last_modified,'Sun, 13 Dec 2026 00:00:00 GMT');
  assert.deepEqual(env.requests.filter(r=>r.kind==='list').map(r=>r.page),[1,2]);
  assert.deepEqual(env.requests.filter(r=>r.kind==='original').map(r=>r.id),[11001,11002,11003]);
});

test('repeated pinned originals are fetched once across pages and a changed title invalidates the shared cache',async t=>{
  forbidNetwork(t);
  const pages=[[post(12001,'합성 고정 공지'),post(12002)],[post(12001,'합성 고정 공지'),post(12003)]];
  const env=harness(pages);
  const result=await readSource(env.source,{last_success_at:priorSuccess,etag:'"previous-success"'},env.safe,wait);
  assert.equal(result.items.length,3);
  assert.deepEqual(new Set(result.items.map(item=>new URL(item.original_url).searchParams.get('uid'))),new Set(['12001','12002','12003']));
  assert.ok(result.items.every(item=>item.published_at===date));
  assert.equal(result.etag,null);
  assert.deepEqual(env.requests.filter(r=>r.kind==='list').map(r=>r.page),[1,2]);
  assert.deepEqual(env.requests.filter(r=>r.kind==='original').map(r=>r.id),[12001,12002,12003]);
  assert.equal(env.requests.filter(r=>r.kind==='original'&&r.id===12001).length,1);
  assert.equal(new URL(result.items.find(item=>new URL(item.original_url).searchParams.get('uid')==='12003').original_url).searchParams.get('pageid'),'2');

  const changed=harness([pages[0],[post(12001,'변경된 합성 고정 제목'),post(12003)]]);
  await assert.rejects(readSource(changed.source,{last_success_at:priorSuccess},changed.safe,wait),/metadata_mismatch/);
  assert.equal(changed.requests.filter(r=>r.kind==='original'&&r.id===12001).length,1,'a conflicting repeated title must not trigger another original request');
});

test('the ninth unique missing date across two pages is rejected before requesting that original',async t=>{
  forbidNetwork(t);
  const first=Array.from({length:8},(_,index)=>post(13001+index));
  const env=harness([first,[first[0],post(13009)]]);
  await assert.rejects(readSource(env.source,{last_success_at:priorSuccess},env.safe,wait),/metadata_limit/);
  assert.deepEqual(env.requests.filter(r=>r.kind==='list').map(r=>r.page),[1,2]);
  const originals=env.requests.filter(r=>r.kind==='original');
  assert.equal(originals.length,8,'the budget belongs to the whole readSource invocation');
  assert.deepEqual(originals.map(r=>r.id),first.map(row=>row.id));
  assert.ok(!originals.some(r=>r.id===13009));
  assert.equal(originals.filter(r=>r.id===13001).length,1,'the repeated pinned article consumes no second request');
});
