import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { SourceError } from '../src/parser.js';
import { parseBatchPage, normalizeRound5College2aIdentity, reviewDescriptors } from '../src/round5-college2a-layouts.js';

const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const bundle = new URL('../../docs/round5-college2a-review/', import.meta.url);
const read = path => readFileSync(new URL(path, bundle), 'utf8');
const candidates = hasParentDocs ? JSON.parse(read('candidates.json')) : JSON.parse(readFileSync(new URL('../sources.json',import.meta.url),'utf8')).slice(491,519);
const checks = hasParentDocs ? JSON.parse(read('list-checks.json')) : null;
const current = JSON.parse(readFileSync(new URL('../sources.json', import.meta.url), 'utf8'));
const fixture = s => readFileSync(new URL('./fixtures/'+s.id+'.'+s.adapter, import.meta.url), 'utf8');
const sorted = value => Array.isArray(value) ? value.map(sorted) :
  value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])])) : value;
const digest = source => createHash('sha256').update(JSON.stringify(sorted(source)), 'utf8').digest('hex');
const schoolNames = ['안산대학교','여주대학교','연암대학교','전북과학대학교',
  '한국폴리텍 I 대학','한국폴리텍 II 대학','한국폴리텍 III 대학','한국폴리텍 IV 대학',
  '한국폴리텍 V 대학','한국폴리텍 VI 대학','한국폴리텍 VII 대학','한국폴리텍 특성화대학'];

test('all 12 assigned institutions are represented; descriptor and channel identities are collision-free', () => {
  assert.deepEqual(new Set(candidates.map(s=>s.university_id)),new Set(schoolNames));
  assert.equal(candidates.length,28);
  assert.equal(new Set(candidates.map(s=>s.id)).size,candidates.length);
  const campus=candidates.filter(s=>s.id.startsWith('kopo'));
  assert.equal(new Set(campus.map(s=>s.university_id)).size,8);
  assert.equal(new Set(campus.map(s=>s.url)).size,campus.length);
  assert.equal(new Set(campus.flatMap(s=>s.channels.map(c=>c.id))).size,campus.length);
  for(const s of candidates){
    assert.deepEqual(s,reviewDescriptors.find(x=>x.id===s.id));
    assert.equal(s.channels.length,1);
    assert.equal(s.channels[0].id,s.id);
    assert.ok(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타'].includes(s.channels[0].category));
  }
  const existing=new Map(current.map(s=>[s.id,s]));
  // A subsequent integrated catalog may already contain the exact candidates.
  for(const s of candidates)if(existing.has(s.id))assert.deepEqual(existing.get(s.id),s);
  const additions=candidates.filter(s=>!existing.has(s.id));
  const merged=[...current,...additions];
  assert.equal(validateCatalog(readInventory(),merged).sources,merged.length);
});
test('every accepted descriptor has a matching dated live check and representative public original', {skip: !hasParentDocs}, () => {
  assert.equal(checks.length,candidates.length);
  for(const s of candidates){
    const check=checks.find(c=>c.source_id===s.id);
    assert.ok(check);
    assert.equal(check.source_sha256,digest(s));
    assert.equal(check.descriptor_sha256,digest(s));
    assert.ok(check.item_count>0&&check.dated_count===check.item_count);
    assert.ok(Number.isFinite(Date.parse(check.checked_at))&&check.checked_at.endsWith('Z'));
    assert.equal(check.original.status,200);
    assert.equal(check.original.verified,true);
    assert.equal(check.original.title_matches,true);
    assert.equal(check.original.date_matches,true);
    assert.equal(check.original.policy_allowed,true);
    assert.equal(new URL(check.original_url).hostname,new URL(s.url).hostname);
    assert.deepEqual(check.original_urls,[check.original_url]);
    normalizeRound5College2aIdentity(s,new URL(check.original_url));
    if(s.adapter==='json') {
      assert.equal(check.original.detail_metadata_status,200);
      assert.equal(new URL(s.board_url).origin,new URL(s.url).origin);
      assert.ok(new URL(s.board_url).pathname.endsWith('.do'));
    }
  }
});
test('review CSV has one row per school and eight columns, with KST dates from UTC', {skip: !hasParentDocs}, () => {
  for(const name of ['review.csv','board-review.csv']){
    const rows=parse(read(name));
    assert.deepEqual(rows[0],['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크']);
    for(const row of rows.slice(1)){
      assert.equal(row.length,8);
      assert.equal(row[4],new Date(Date.parse(row[5])+9*3600000).toISOString().slice(0,10));
    }
    if(name==='review.csv'){
      assert.equal(rows.length,13);
      assert.deepEqual(new Set(rows.slice(1).map(r=>r[0])),new Set(schoolNames));
    }
  }
});
for(const s of candidates){
  test(s.id+' synthetic fixture: 2 notices, date, public detail and dedup',()=>{
    const body=fixture(s);
    const {items,nextUrl}=parseBatchPage(s,body);
    assert.equal(nextUrl,null);
    assert.equal(items.length,2);
    assert.equal(new Set(items.map(i=>i.canonical_key)).size,2);
    for(const item of items){
      assert.match(item.title,/^합성 공지 테스트 [AB]$/);
      assert.equal(item.published_at,'2025-11-10');
      assert.deepEqual(item.channel_ids,[s.id]);
      assert.match(item.canonical_key,/^[a-f0-9]{64}$/);
      assert.equal(new URL(item.original_url).hostname,new URL(s.url).hostname);
      normalizeRound5College2aIdentity(s,new URL(item.original_url));
    }
    assert.throws(()=>parseBatchPage({...s, university_id:'다른 대학'},body),SourceError);
    assert.throws(()=>parseBatchPage(s,body,'https://example.ac.kr/'),SourceError);
  });
  test(s.id+' rejects malformed or wrong-board records',()=>{
    const body=fixture(s);
    if(s.adapter==='json'){
      const data=JSON.parse(body);
      assert.throws(()=>parseBatchPage(s,JSON.stringify({...data,list:{}})),SourceError);
      const secret=s.id.startsWith('yit_')?'SECRET_AT':'secretYn';
      assert.throws(()=>parseBatchPage(s,JSON.stringify({...data,list:[{...data.list[0],[secret]:'unknown'}]})),SourceError);
      const date=s.id.startsWith('yit_')?'REG_DT':'createDt';
      assert.throws(()=>parseBatchPage(s,JSON.stringify({...data,list:[{...data.list[0],[date]:'20250230'}]})),SourceError);
      if(s.id.startsWith('jbsc_'))assert.throws(()=>parseBatchPage(s,JSON.stringify({...data,list:[{...data.list[0],boardId:'BBS00000000000000999'}]})),SourceError);
    }else{
      assert.throws(()=>parseBatchPage(s,'<html><body>합성 무관 페이지</body></html>'),SourceError);
      assert.throws(()=>parseBatchPage(s,body.replaceAll('2025.11.10','2025.02.30')),SourceError);
      if(s.id.startsWith('ansan_'))assert.throws(()=>parseBatchPage(s,body.replace(/\/www\/boardview\/\d+\//g,'/www/boardview/999999/')),SourceError);
      if(s.id.startsWith('yonam_'))assert.throws(()=>parseBatchPage(s,body.replace(/boardId=\d+/g,'boardId=999999')),SourceError);
      if(s.id.startsWith('kopo'))assert.throws(()=>parseBatchPage(s,body.replaceAll('fn_board_detail','fn_delete')),SourceError);
    }
  });
}
test('KOPO detail identity does not cross campus, menu or post mode',()=>{
  const s=candidates.find(s=>s.id==='kopo1_main'), u=new URL(parseBatchPage(s,fixture(s)).items[0].original_url);
  const other=new URL(u);
  other.pathname='/incheon/board.do';
  assert.throws(()=>normalizeRound5College2aIdentity(s,other),SourceError);
  other.pathname=u.pathname;other.searchParams.set('menu','6900');
  assert.throws(()=>normalizeRound5College2aIdentity(s,other),SourceError);
  other.searchParams.set('menu',u.searchParams.get('menu'));other.searchParams.set('mode','delete');
  assert.throws(()=>normalizeRound5College2aIdentity(s,other),SourceError);
});
test('YIT sort rank and Yonam list page do not fragment canonical notice keys',()=>{
  for(const id of ['yit_main','yonam_main']){
    const s=candidates.find(s=>s.id===id),body=fixture(s);
    const [a]=parseBatchPage(s,body).items;
    const changed=id==='yit_main'?body.replaceAll('"SRT": "1000"','"SRT": "9999"'):body.replaceAll('page=1','page=9');
    const [b]=parseBatchPage(s,changed).items;
    assert.equal(a.canonical_key,b.canonical_key);
    assert.notEqual(a.original_url,b.original_url);
  }
});
