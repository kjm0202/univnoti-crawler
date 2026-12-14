import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError } from '../src/parser.js';
import { parseBatchPage, round6B6Candidates, round6B6Routes, normalizeRound6B6Identity } from '../src/round6-b6-layouts.js';

const bundle=new URL('../../docs/round6-b6-review/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,bundle),'utf8'));
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const sources=hasParentDocs?read('candidates.json'):round6B6Candidates();
const fixture=s=>readFileSync(new URL('fixtures/'+s.id+'.'+(s.adapter==='json'?'json':'html'),import.meta.url),'utf8');
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=v=>createHash('sha256').update(v).digest('hex');
const canonical=s=>{const url=new URL(s.url);url.searchParams.sort();return JSON.stringify([url.href,s.request?.method??'GET',s.request?.fields?sorted(s.request.fields):null]);};
const categories=new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);

test('six schools and sixteen nonoverlapping reviewed descriptors',()=>{
  assert.equal(sources.length,16);assert.equal(new Set(sources.map(s=>s.university_id)).size,6);
  assert.deepEqual(sources,round6B6Candidates());if(hasParentDocs)assert.deepEqual(read('aliases.json'),[]);
  assert.equal(new Set(sources.map(s=>s.id)).size,16);assert.equal(new Set(sources.map(canonical)).size,16);
  const existing=JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')),merged=[...existing];
  for(const s of sources){
    const installed=existing.find(x=>x.id===s.id);
    if(installed)assert.deepEqual(installed,s);
    else{assert.ok(!existing.some(x=>canonical(x)===canonical(s)||x.channels.some(c=>c.id===s.id)),s.id);merged.push(s);}
    assert.equal(s.channels.length,1);assert.equal(s.channels[0].id,s.id);assert.ok(categories.has(s.channels[0].category));
  }
  const inv=readInventory();
  // The isolated worker does not edit the shared POST allowlist. Validate every
  // HTML candidate against the real catalog and enforce the exact JSON route
  // here; the merged catalog must also validate once the prime registers it.
  const gch=sources.find(s=>s.id==='gch_career');
  const installed=existing.some(s=>s.id===gch.id);
  validateCatalog(inv,installed?merged:merged.filter(s=>s.id!==gch.id));
  assert.equal(gch.url,'https://career.gch.ac.kr/board/selectboardList.json');
  assert.equal(gch.board_url,'https://career.gch.ac.kr/board/list.do?board_type=B&view=L&idx=161&subMenuId=82&menuId=80');
  assert.equal(gch.adapter,'json');assert.deepEqual(gch.allowed_hosts,['career.gch.ac.kr']);
  assert.equal(inv.get(gch.university_id).domain,'gch.ac.kr');
  assert.deepEqual(gch.request,{method:'POST',encoding:'form',fields:{idx:'161',page:'1',length:'10'}});
});

test('live evidence, descriptor hashes, review CSV dates and verified originals',{skip:!hasParentDocs},()=>{
  const evidence=read('list-checks.json');
  assert.equal(evidence.length,16);assert.equal(evidence.reduce((n,e)=>n+e.dated_count,0),205);
  for(const s of sources){
    const e=evidence.find(x=>x.source_id===s.id);assert.ok(e,s.id);
    assert.equal(e.descriptor_sha256,hash(JSON.stringify(sorted(s))));
    assert.equal(e.university_id,s.university_id);assert.equal(e.list_url,s.url);
    assert.equal(e.item_count,e.dated_count);assert.ok(e.dated_count>0);
    assert.equal(e.chain.at(-1).status,200);assert.equal(e.original.status,200);
    assert.equal(e.original.title_matches,true);assert.equal(e.original.date_matches,true);assert.equal(e.original.verified,true);
    assert.equal(e.original_chain.at(-1).status,200);
    normalizeRound6B6Identity(s,new URL(e.original_url));
    assert.ok(e.checked_at.endsWith('Z')&&Number.isFinite(Date.parse(e.checked_at)));
  }
  const headers=['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크'];
  for(const [name,count] of [['review.csv',6],['board-review.csv',16]]){
    const rows=parse(readFileSync(new URL(name,bundle),'utf8'),{columns:true,skip_empty_lines:true});
    assert.equal(rows.length,count);assert.equal(new Set(rows.map(r=>r['학교명'])).size,6);
    for(const r of rows){assert.deepEqual(Object.keys(r),headers);assert.ok(r['확인시각(UTC)'].endsWith('Z'));assert.equal(r['확인일'],new Date(Date.parse(r['확인시각(UTC)'])+9*3600000).toISOString().slice(0,10));}
  }
});

for(const s of sources)test(s.id+' synthetic parse, dedup, malformed input, route isolation',()=>{
  const body=fixture(s),result=parseBatchPage(s,body);
  assert.equal(result.nextUrl,null);assert.equal(result.items.length,2);
  assert.deepEqual(result.items.map(i=>i.title),['합성 게시글 첫째','합성 게시글 둘째']);
  assert.deepEqual(result.items.map(i=>i.published_at),['2026-12-14','2026-12-13']);
  assert.notEqual(result.items[0].canonical_key,result.items[1].canonical_key);
  for(const i of result.items){
    assert.deepEqual(i.channel_ids,[s.id]);const u=new URL(i.original_url);
    normalizeRound6B6Identity(s,u);assert.equal(i.canonical_key,hash(u.href));
    const foreign=new URL(i.original_url);foreign.hostname='invalid.example';assert.throws(()=>normalizeRound6B6Identity(s,foreign),SourceError);
    const changed=new URL(i.original_url);changed.searchParams.append('unexpected','1');assert.throws(()=>normalizeRound6B6Identity(s,changed),SourceError);
    const duplicate=new URL(i.original_url);const [k,v]=[...duplicate.searchParams][0];duplicate.searchParams.append(k,v);assert.throws(()=>normalizeRound6B6Identity(s,duplicate),SourceError);
  }
  if(s.adapter==='json'){
    const data=JSON.parse(body);assert.equal(parseBatchPage(s,JSON.stringify({...data,data:[...data.data,...data.data]})).items.length,2);
    assert.throws(()=>parseBatchPage(s,JSON.stringify({...data,data:[{...data.data[0],board_IDX:999}]})),SourceError);
    assert.throws(()=>parseBatchPage(s,JSON.stringify({...data,success:false})),SourceError);
    assert.throws(()=>parseBatchPage(s,'<html>오류</html>'),SourceError);
  }else{
    const inner=body.match(/<body>([\s\S]*)<\/body>/)[1];
    assert.equal(parseBatchPage(s,body.replace('</body>',inner+'</body>')).items.length,2);
    assert.throws(()=>parseBatchPage(s,'<html><body>합성 오류</body></html>'),SourceError);
    assert.throws(()=>parseBatchPage(s,body.replace('<title>합성 공지 목록</title>','<title>Access denied</title>')),SourceError);
    assert.deepEqual(parseBatchPage(s,body.replace('<head>','<head><meta name="robots" content="noindex">')),result);
    assert.throws(()=>parseBatchPage(s,body.replace('<head>','<head><meta name="univnoti" content="noindex">')),SourceError);
  }
  assert.throws(()=>parseBatchPage(s,body.replace(/2026[-./]12[-./]14/,'2026-99-99')),SourceError);
  assert.throws(()=>parseBatchPage({...s,university_id:'합성대학교'},body),SourceError);
  assert.throws(()=>parseBatchPage(s,body,s.url+'#different'),SourceError);
});

test('restricted JEIU rows are not converted to originals, KCC private branch rejected',()=>{
  const jeiu=sources.find(s=>s.id==='jeiu_general'),html=fixture(jeiu);
  const r=parseBatchPage(jeiu,html);assert.equal(r.items.length,2);
  assert.ok(r.items.every(i=>!i.original_url.includes('ShowAlertAndGoBack')));
  const gated=html.match(/<tr><td class="num">3[\s\S]*?<\/tr>/)[0];
  assert.throws(()=>parseBatchPage(jeiu,'<html><body><table>'+gated+'</table></body></html>'),SourceError);
  const kcc=sources.find(s=>s.id==='kcc_main'),khtml=fixture(kcc);
  assert.throws(()=>parseBatchPage(kcc,khtml.replace("'beforeview'","'privateview'")),SourceError);
});

test('category routes, page parameters and original identities remain distinct',()=>{
  const khcu=sources.find(s=>s.id==='khcu_campus'),item=parseBatchPage(khcu,fixture(khcu)).items[0];
  const a=new URL(item.original_url);a.searchParams.set('page','2');normalizeRound6B6Identity(khcu,a);assert.equal(hash(a.href),item.canonical_key);
  const b=new URL(item.original_url);b.searchParams.set('category','CAREER');assert.throws(()=>normalizeRound6B6Identity(khcu,b),SourceError);
  const jeiu=sources.find(s=>s.id==='jeiu_student'),ji=parseBatchPage(jeiu,fixture(jeiu)).items[0];
  const c=new URL(ji.original_url);c.searchParams.set('BoardID','00005');assert.throws(()=>normalizeRound6B6Identity(jeiu,c),SourceError);
  const puts=sources.find(s=>s.id==='puts_academic'),pi=parseBatchPage(puts,fixture(puts)).items[0];
  const d=new URL(pi.original_url);d.searchParams.set('page','3');normalizeRound6B6Identity(puts,d);assert.equal(hash(d.href),pi.canonical_key);
  const gch=sources.find(s=>s.id==='gch_career'),gi=parseBatchPage(gch,fixture(gch)).items[0];
  const e=new URL(gi.original_url);e.searchParams.set('idx','999');assert.throws(()=>normalizeRound6B6Identity(gch,e),SourceError);
});

