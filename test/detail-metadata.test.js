import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSource, protectSchoolRequests } from '../src/fetch.js';
import { collect } from '../src/pipeline.js';

const source = { id:'dyu_main', university_id:'동양대학교', label:'공지안내', adapter:'html',
  url:'https://www.dyu.ac.kr/plaza/news/news-inform/', allowed_hosts:['www.dyu.ac.kr'],
  channels:[{id:'dyu_main',label:'공지안내',category:'일반'}] };
const fixture = readFileSync(new URL('./fixtures/dyu_main.html',import.meta.url),'utf8');
const list = fixture.replace('2026.12.14','09:10');
const detail = (title='합성 공지 하나',date='2026-12-14 09:10') =>
  `<div class="kboard-title"><h1>${title}</h1></div><div class="kboard-detail"><div class="detail-date"><div class="detail-name">작성일</div><div class="detail-value">${date}</div></div></div>`;
const html = body => new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}});
const wait = async()=>{};

test('time-only KBoard list dates come from matching public originals with school request protection',async()=>{
  const requests=[];
  const safe=protectSchoolRequests(async(url,options)=>{
    requests.push(url);
    assert.equal(new Headers(options.headers).get('cookie'),null);
    assert.equal(options.redirect,'manual');
    if(new URL(url).pathname==='/robots.txt')return new Response('User-agent: *\nAllow: /\n');
    if(url===source.url)return html(list);
    assert.equal(new URL(url).searchParams.get('uid'),'90001');
    assert.equal(options.method,'GET');
    return html(detail());
  },wait);
  const result=await readSource(source,{},safe,wait);
  assert.deepEqual(result.items.map(item=>item.published_at),['2026-12-14','2026-12-13']);
  assert.equal(requests.length,2);
  assert.ok(requests.every(url=>new URL(url).pathname!=='/robots.txt'));
  assert.ok(result.bytes>Buffer.byteLength(list));
});

test('restricted original paths are never requested to complete list metadata',async()=>{
  const requests=[];
  const safe=protectSchoolRequests(async(url)=>{
    requests.push(url);
    return new URL(url).pathname==='/robots.txt'
      ? new Response('User-agent: *\nDisallow: /*?uid=\n') : html(list);
  },wait,Infinity,{respectRobots:true});
  await assert.rejects(readSource(source,{},safe,wait),/robots_disallowed/);
  assert.deepEqual(requests,['https://www.dyu.ac.kr/robots.txt',source.url]);
});

test('mismatched, restricted, invalid-date and redirected originals fail the whole collection',async()=>{
  for(const response of [html(detail('다른 합성 공지')),html(detail('합성 공지 하나','2026-02-30')),
      html('contrary to the Web firewall'+detail()),
      new Response('',{status:302,headers:{location:'https://www.dyu.ac.kr/login'}}),
      new Response('',{status:401}), new Response('',{status:403}), new Response('',{status:451})]) {
    await assert.rejects(readSource(source,{},async(url)=>url===source.url?html(list):response,wait),
      /metadata_mismatch|bad_date|blocked|metadata_unavailable/);
  }
});

test('unchanged and already dated lists do not trigger original requests',async()=>{
  let requests=0;
  const complete=await readSource(source,{},async()=>{requests++;return html(fixture);},wait);
  assert.equal(complete.items.length,2);assert.equal(requests,1);
  const cached=await readSource(source,{etag:'"unchanged"'},async()=>{requests++;return new Response(null,{status:304});},wait);
  assert.equal(cached.unchanged,true);assert.equal(requests,2);
});

test('the graduate ASP layout verifies its direct title text and labeled full date',async()=>{
  const graduate={...source,id:'grad_igse_main',university_id:'국제언어대학원대학교',
    url:'https://www.igse.ac.kr/igsesquare/news/',allowed_hosts:['www.igse.ac.kr'],
    channels:[{id:'grad_igse_main',label:'공지사항',category:'일반'}]};
  const listing='<table><thead><tr><th>번호</th><th>제목</th><th>등록일</th><th>조회수</th></tr></thead><tbody><tr><td>1</td><td><a href="index.asp?no=1&mode=view&IDX=90001&p=1">합성 공지 하나</a></td><td>09:10</td><td>1</td></tr></tbody></table>';
  const original='<div class="boardType1View"><div class="btvHead">합성 공지 하나<p class="name">2026.12.14<span>조회수 50</span></p></div></div>';
  const result=await readSource(graduate,{},async(url)=>html(url===graduate.url?listing:original),wait);
  assert.equal(result.items[0].published_at,'2026-12-14');
  await assert.rejects(readSource(graduate,{},async(url)=>html(url===graduate.url?listing:original.replace('합성 공지 하나','다른 합성 공지')),wait),/metadata_mismatch/);
});

test('metadata work is bounded before requesting originals',async()=>{
  const rows=Array.from({length:9},(_,i)=>`<tr><td class="kboard-list-title"><a href="?uid=${91000+i}&mod=document&pageid=1">합성 공지 ${i}</a></td><td class="kboard-list-date">09:10</td></tr>`).join('');
  const body='<table><tbody>'+rows+'</tbody></table>';
  let requests=0;
  await assert.rejects(readSource(source,{},async()=>{requests++;return html(body);},wait),/metadata_limit/);
  assert.equal(requests,1);
});

test('partial metadata failures preserve the DB baseline and a later complete retry ingests once',async()=>{
  const approval={id:source.id,url:source.url,allowed_hosts:source.allowed_hosts,last_success_at:'2026-12-13T00:00:00Z'};
  const calls=[];let fail=true;
  const db={from(){return{select(){return this;},eq(){return this;},order(){return this;},async range(){return{data:[approval]};}};},
    async rpc(name,args){calls.push({name,args});return{data:name==='ingest_source'?1:null};}};
  const fetcher=async(url)=>{
    if(new URL(url).pathname==='/robots.txt')return new Response('',{status:404});
    if(url===source.url)return html(list.replace('2026.12.13','09:11'));
    const first=new URL(url).searchParams.get('uid')==='90001';
    return !first&&fail?new Response('',{status:503}):html(detail(first?'합성 공지 하나':'합성 공지 둘'));
  };
  const failed=await collect({sources:[source],db,fetcher,wait,log(){}});
  assert.deepEqual(failed,{failed:1,checked:0,queued:0});
  assert.deepEqual(calls.map(c=>c.name),['report_source_failure']);
  assert.equal(approval.last_success_at,'2026-12-13T00:00:00Z');
  fail=false;calls.length=0;
  const recovered=await collect({sources:[source],db,fetcher,wait,log(){}});
  assert.deepEqual(recovered,{failed:0,checked:1,queued:1});
  assert.deepEqual(calls.map(c=>c.name),['ingest_source']);
  assert.equal(calls[0].args.p_items.length,2);
  assert.ok(calls[0].args.p_items.every(item=>item.published_at==='2026-12-14'));
});

test('default list and original metadata ignore indexing directives without requesting robots', async()=>{
  for(const directive of ['noindex','nofollow','none']){
    const requests=[];
    const safe=protectSchoolRequests(async url=>{
      requests.push(url);
      const body=url===source.url?list:detail();
      return new Response('<meta name="robots" content="'+directive+'">'+body,
        {headers:{'content-type':'text/html','x-robots-tag':directive}});
    },wait);
    const result=await readSource(source,{},safe,wait);
    assert.deepEqual(result.items.map(item=>item.published_at),['2026-12-14','2026-12-13']);
    assert.equal(requests.length,2);
    assert.ok(requests.every(url=>new URL(url).pathname!=='/robots.txt'));
  }
});
