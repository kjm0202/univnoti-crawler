import { beforeCheongjuMigration } from './cheongju-history.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {parsePage,schoolURL} from '../src/parser.js';
import {readInventory,validateCatalog,verifyFixtures} from '../src/catalog.js';
import {validateSources} from '../src/pipeline.js';
import {sourceRequestOptions} from '../src/source-request.js';
import {readSource} from '../src/fetch.js';
const raw=beforeCheongjuMigration(readFileSync(new URL('../sources.json',import.meta.url)));
const sources=JSON.parse(raw);
const byId=id=>sources.find(s=>s.id===id);
const fixture=s=>readFileSync(new URL(`./fixtures/${s.id}.${{html:'html',rss:'xml',json:'json'}[s.adapter]}`,import.meta.url),'utf8');
const read=name=>JSON.parse(readFileSync(new URL('../../docs/'+name,import.meta.url)));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;

test('Round 6 retains all 809 baseline descriptor bytes and production fixture outputs',()=>{
  const offset=364751;
  assert.equal(raw[offset],44);
  assert.equal(digest(Buffer.concat([raw.subarray(0,offset),Buffer.from('\n]\n')])),'d49d1a726cb1782255e086eaed8dccf162da5056bbcc9a9a2e563c5496dec8d6');
  assert.equal(digest(JSON.stringify(sources.slice(0,809).map(s=>[s.id,parsePage(s,fixture(s))]))),'e9a8e33926ad75219635ef7c5fbaf6970d9d4fbd1408ccf51809be2c738d65d0');
  if(hasParentDocs){
    const lines=readFileSync(new URL('../../docs/list-checks.csv',import.meta.url),'utf8').split('\n');
    assert.equal(digest(lines.slice(0,810).join('\n')+'\n'),'ace9f358a115887f02373a5c5d3e9216efaea0f15173344a98442cc8e4e0ed4d');
    assert.equal(digest(readFileSync(new URL('../../docs/university-inventory-2026.csv',import.meta.url))),'ffc16883b870aa007ef7a248757fb078abdcba19bf4c54826de3ecf276520113');
  }
});

test('all Round 6 bundles, including GJCU, match the production parser and reviewed descriptor hashes',async()=>{
  const added=[];
  for(let n=1;n<=8;n++){
    const dir=`round6-b${n}-review/`;
    const layouts=await import(`../src/round6-b${n}-layouts.js`);
    const {parseBatchPage}=layouts;
    const batch=hasParentDocs?read(dir+'candidates.json'):n===2?sources.filter(s=>layouts.draftDescriptors.some(d=>d.id===s.id)):layouts[`round6B${n}Candidates`]?.()??layouts.reviewDescriptors;
    const checks=hasParentDocs?read(dir+'list-checks.json'):null;
    if(n===2){
      batch.push(...(hasParentDocs?read(dir+'pending-gjcu-descriptors.json'):layouts.pendingGjcuDescriptors));
      if(hasParentDocs)checks.push(...read(dir+'pending-gjcu-checks.json'));
    }
    for(const s of batch){
      assert.deepEqual(parsePage(s,fixture(s)),parseBatchPage(s,fixture(s)),s.id);
      if(hasParentDocs)assert.equal(digest(JSON.stringify(sorted(s))),checks.find(c=>c.source_id===s.id).descriptor_sha256,s.id);
    }
    added.push(...batch);
  }
  assert.deepEqual(sources.slice(809,918),added);
  const reviewed=sources.slice(0,918);
  assert.equal(validateCatalog(readInventory(),reviewed).configured,365);
  assert.deepEqual(verifyFixtures(reviewed),{sources:918,channels:1020,rows:1803});
});

test('GJCU and GCH production requests use exact routes, types and board fields',async()=>{
  for(const id of ['gjcu_main','gjcu_news','gch_career']){
    const s=byId(id), opts=sourceRequestOptions(s), gjcu=id.startsWith('gjcu');
    assert.equal(opts.method,'POST');
    assert.equal(opts.headers['Content-Type'],gjcu?'application/json':'application/x-www-form-urlencoded; charset=UTF-8');
    assert.deepEqual(gjcu?JSON.parse(opts.body):Object.fromEntries(new URLSearchParams(opts.body)),gjcu?{code:s.request.fields.code,pageNumber:1,rowsPerPage:14}:s.request.fields);
    for(const changed of [{...s,request:undefined},{...s,id:'fake'},{...s,university_id:'모의대학교'},{...s,url:s.url+'?extra=1'}, {...s,board_url:s.board_url+'&extra=1'}, {...s,request:{...s.request,encoding:gjcu?'form':'json'}}, {...s,request:{...s.request,fields:{...s.request.fields,extra:'1'}}}]) assert.throws(()=>validateSources([changed]),/bad_source_request/);
    let calls=0;
    const page=await readSource(s,{},async(url,options)=>{
      calls++;assert.equal(url,s.url);assert.equal(options.body,opts.body);assert.equal(options.headers['Content-Type'],opts.headers['Content-Type']);
      return new Response(fixture(s),{headers:{'content-type':'application/json'}});
    });
    assert.equal(calls,1);assert.deepEqual(page.items,parsePage(s,fixture(s)).items);
  }
});

test('Induk reviewed JSON MIME negotiation works through the production fetcher',async()=>{
  const s=sources.slice(809).find(s=>s.university_id==='인덕대학교');
  const page=await readSource(s,{},async(url,options)=>{
    assert.equal(url,s.url);assert.equal(options.headers.Accept,'application/json, text/javascript, */*; q=0.01');
    return new Response(fixture(s),{headers:{'content-type':'text/html'}});
  });
  assert.deepEqual(page.items,parsePage(s,fixture(s)).items);
});

test('CCN public menu codes do not authorize arbitrary sid/session keys',()=>{
  const ccn=sources.slice(809).filter(s=>s.university_id==='기독간호대학교');
  assert.equal(ccn.length,4);
  for(const s of ccn){
    assert.equal(schoolURL(s,s.url).href,s.url);
    for(const bad of [s.url.replace('sID=','sid='),s.url+'&sID=02',s.url+'&extra=1',s.url.replace(/sID=\d+/,'sID=9999')]) assert.throws(()=>schoolURL(s,bad),/use_public_permanent_url/);
  }
});
