import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseBatchPage, round6B1Candidates, normalizeRound6B1Identity} from '../src/round6-b1-layouts.js';

const sources=round6B1Candidates();
const hasParentDocs=existsSync(new URL('../../docs/',import.meta.url));
const load=s=>readFileSync(new URL('./fixtures/'+s.id+'.html',import.meta.url),'utf8');
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
for (const source of sources) {
  test(source.id+' synthetic fixture returns dated notices with school-owned original identities',()=>{
    const result=parseBatchPage(source,load(source));
    assert.deepEqual(result.items.map(x=>[x.title,x.published_at]),[['합성 공지 A','2026-01-02'],['합성 공지 B','2026-01-03']]);
    assert.equal(result.nextUrl,null);
    assert.equal(new Set(result.items.map(i=>i.canonical_key)).size,2);
    for(const item of result.items){
      assert.deepEqual(item.channel_ids,[source.id]);
      const url=new URL(item.original_url);
      assert.equal(url.hostname,source.allowed_hosts[0]);
      normalizeRound6B1Identity(source,url);
      assert.equal(item.canonical_key,createHash('sha256').update(url.href).digest('hex'));
      assert.match(url.href,/90000[12]/);
    }
  });
}
test('all reviewed descriptors match live check digest, counts, and originals',{skip:!hasParentDocs},()=>{
  const candidate=JSON.parse(readFileSync(new URL('../../docs/round6-b1-review/candidates.json',import.meta.url)));
  const checks=JSON.parse(readFileSync(new URL('../../docs/round6-b1-review/list-checks.json',import.meta.url)));
  assert.deepEqual(candidate,sources);
  assert.equal(checks.length,sources.length);
  for(const s of sources){
    const c=checks.find(x=>x.source_id===s.id);
    assert.equal(c.descriptor_sha256,createHash('sha256').update(JSON.stringify(stable(s))).digest('hex'));
    assert.equal(c.item_count,c.dated_count);
    assert.equal(c.list_status,200);
    assert.ok(c.original_checks.length&&c.original_checks.every(x=>x.status===200&&x.title_matches&&x.date_matches&&x.verified));
    assert.match(c.checked_at,/Z$/);
  }
});
test('CUP ignores explicitly private and external video rows, rejects unknown external URL and cross-board route',()=>{
  const s=sources.find(x=>x.id==='cup_events'),h=load(s);
  assert.equal(parseBatchPage(s,h).items.length,2);
  assert.throws(()=>parseBatchPage(s,h.replace('https://youtu.be/SyntheticID?si=synthetic','https://example.com/notice')),/bad_detail_url/);
  assert.throws(()=>parseBatchPage(s,h.replace("fn_View('295'","fn_View('294'")),/bad_detail_url/);
});
test('cross-origin, password gates, CAPTCHA, WAF, incorrect dates, and unknown lists fail closed',()=>{
  const s=sources.find(x=>x.id==='kku_admission'),h=load(s);
  assert.throws(()=>parseBatchPage(s,h.replace('view.php?bn=900001','https://example.com/notice/view.php?bn=900001')),/untrusted_url/);
  assert.throws(()=>parseBatchPage(s,h.replace('2026.01.02','2026.02.30')),/bad_date/);
  assert.throws(()=>parseBatchPage(s,'<html><head><title>로그인</title></head><body><input type="password"></body></html>'),/login_wall/);
  assert.throws(()=>parseBatchPage(s,'<html><body><div id="cf-challenge-running"></div></body></html>'),/blocked/);
  assert.throws(()=>parseBatchPage(s,'<html><body>Access denied</body></html>'),/blocked/);
  assert.throws(()=>parseBatchPage(s,h,s.url+'?page=2'),/unverified_list_route/);
});
test('only observed CHU UI label prefix is removed; detail board identity is enforced',()=>{
  const s=sources.find(x=>x.id==='chu_academic'),h=load(s);
  assert.throws(()=>parseBatchPage(s,h.replace('bWFpbl9oYWtzYQ==','bWFpbl9hZG0=')),/bad_detail_url/);
  assert.equal(parseBatchPage(s,h.replace('[일반][공지] 합성 공지 A','[합성] 합성 공지 A')).items[0].title,'[합성] 합성 공지 A');
});
test('identity removes UI navigation fields but cannot accept unreviewed query fields',()=>{
  const s=sources.find(x=>x.id==='kku_admission'),h=load(s);
  const a=parseBatchPage(s,h).items[0],b=parseBatchPage(s,h.replace('nPage=1','nPage=2')).items[0];
  assert.equal(a.canonical_key,b.canonical_key);
  assert.throws(()=>parseBatchPage(s,h.replace('nPage=1','token=synthetic')),/use_public_permanent_url|bad_detail_url/);
});
