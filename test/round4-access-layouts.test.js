import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { validateCatalog, readInventory } from '../src/catalog.js';
import { parseBatchPage } from '../src/round4-access-layouts.js';
import { mergeNotices } from '../src/parser.js';

const readJson = url => JSON.parse(readFileSync(new URL(url, import.meta.url), 'utf8'));
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const baseline = readJson('../sources.json');
const candidates = hasParentDocs ? readJson('../../docs/round4-access-review/candidates.json') : baseline.slice(202, 235);
const checks = hasParentDocs ? readJson('../../docs/round4-access-review/list-checks.json') : null;
const fixture = s => readFileSync(new URL('./fixtures/' + s.id + '.html', import.meta.url), 'utf8');
const ordered = obj => Array.isArray(obj) ? obj.map(ordered) :
  obj && typeof obj === 'object' ? Object.fromEntries(Object.keys(obj).sort().map(k => [k, ordered(obj[k])])) : obj;
const hash = source => createHash('sha256').update(JSON.stringify(ordered(source))).digest('hex');
const lookup = id => candidates.find(s => s.id === id);
const validCategories = new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);

test('reviewed source descriptors, proof hashes, channel labels and catalog are valid', () => {
  const inventory = readInventory();
  assert.equal(new Set(candidates.map(s => s.id)).size, candidates.length);
  if (hasParentDocs) assert.equal(checks.length, candidates.length);
  const kumoh = inventory.get('국립금오공과대학교');
  // Exercise the production catalog's exact reverified-path exception without
  // changing the preserved inventory or relaxing its recorded denial.
  assert.match(kumoh.review, /차단|거부/);
  assert.equal(kumoh.reviewedUrl, lookup('kumoh_news').url);
  if (hasParentDocs) {
    const verifiedKumoh = checks.find(c => c.source_id === 'kumoh_news');
    assert.equal(verifiedKumoh.source_sha256, hash(lookup('kumoh_news')));
    assert.ok(verifiedKumoh.original_checks.every(o => o.status === 200 && o.title_matches && o.date_matches));
  }
  const prior = baseline.filter(s => !candidates.some(c => c.id === s.id));
  for (const s of candidates) {
    const proof = hasParentDocs ? checks.find(c => c.source_id === s.id) : null;
    if (hasParentDocs) {
      assert.equal(proof.source_sha256, hash(s), s.id);
      assert.ok(proof.item_count > 0 && proof.dated_count === proof.item_count, s.id);
      assert.ok(proof.checked_at.endsWith('Z') && Number.isFinite(Date.parse(proof.checked_at)));
      assert.deepEqual(proof.original_urls, proof.original_checks.map(o=>o.url));
      assert.ok(proof.original_checks.every(o=>o.status === 200 && o.policy_allowed && o.non_blocked && o.title_matches &&
        (o.date_matches || (o.original_date_present === false && o.list_date_authoritative === true))), s.id);
    }
    for (const channel of s.channels) {
      assert.ok(validCategories.has(channel.category), s.id);
      if (hasParentDocs) {
        assert.ok(proof.channel_counts[channel.id] > 0, channel.id);
        assert.ok(proof.original_checks.some(o=>o.channel_ids.includes(channel.id)), channel.id);
      }
    }
    const old = baseline.find(b => b.id === s.id);
    if (old) assert.deepEqual(old, s, 'integrated descriptor must match reviewed candidate');
  }
  const result = validateCatalog(inventory, [...prior, ...candidates]);
  assert.equal(result.sources, prior.length + candidates.length);
});

const selectors = s => {
  const k = s.id.split('_')[0];
  switch (k) {
    case 'kmou': return ['.notice .notibox .list_box li', '.notice .notibox .top_list a', '.notice .notibox .top_list dd.date'];
    case 'karts': return ['.notic_table > ul > li','.notic_table > ul > li > a','.ntc_date .mont'];
    case 'pknu': return ['table.brdList tbody tr','td.bdlTitle a','td.bdlDate'];
    case 'sehan': return ['table.board-table tbody tr','td.td-title a','td.td-date'];
    case 'kycu': return ['table.basic_table tbody tr','td.left a','td.date'];
    case 'wsu': return ['table.table-hover tbody tr','table.table-hover tbody tr a','td.date'];
    case 'kumoh': return ['table tbody tr','td.title a','td.date'];
    case 'paekche': return ['table#stop tbody tr','td.td_subject a','td.td_datetime_'];
    case 'kookje': return ['table.isDataList tbody tr','td.subject a','td.date'];
    default: assert.fail(k);
  }
};
const change = (body, fn) => {
  const doc = parseHTML(body).document;
  fn(doc);
  return doc.toString();
};

for (const s of candidates) {
  test(s.id + ': synthetic fixture, exact routing, full dates, malformed structure and deduplication', () => {
    const body = fixture(s);
    const [rowSel, linkSel, dateSel] = selectors(s);
    const result = parseBatchPage(s, body);
    assert.equal(result.items.length, s.id === 'kmou_home' ? s.channels.length * 2 : 2);
    assert.equal(result.nextUrl,null);
    assert.deepEqual(new Set(result.items.flatMap(i => i.channel_ids)), new Set(s.channels.map(c => c.id)));
    assert.equal(new Set(result.items.map(i=>i.canonical_key)).size,result.items.length);
    for(const item of result.items) {
      assert.match(item.title,/^합성 테스트 공지 [12]$/);
      assert.match(item.published_at,/^2026-12-0[12]$/);
      assert.match(item.canonical_key,/^[0-9a-f]{64}$/);
      assert.equal(new URL(item.original_url).hostname,s.allowed_hosts[0]);
      assert.ok(!/session|token|password/i.test(item.original_url));
      if(s.id.startsWith('karts_')) assert.ok(!new URL(item.original_url).searchParams.has('searchCateList'));
    }
    const duplicate = change(body,d=>{const row=d.querySelector(rowSel);row.parentElement.appendChild(row.cloneNode(true));});
    assert.deepEqual(parseBatchPage(s,duplicate).items,result.items);
    const badLink = change(body,d=>d.querySelector(linkSel).setAttribute('href','https://outside.invalid/notice/1'));
    assert.throws(()=>parseBatchPage(s,badLink),/untrusted_url/);
    const badDate = change(body,d=>{d.querySelector(dateSel).textContent='26-12-01';});
    assert.throws(()=>parseBatchPage(s,badDate),/missing_full_date|bad_date/);
    assert.throws(()=>parseBatchPage(s,'<html><body>합성 빈 목록</body></html>'),/missing_rows|layout_changed/);
    const url = new URL(s.url);url.searchParams.set('unexpected','1');
    assert.throws(()=>parseBatchPage({...s,url:url.href},body),/unverified_list_route/);
  });
}

const first = id => {
  const s=lookup(id);
  return parseBatchPage(s,fixture(s)).items[0];
};
test('PKNU whole list and verified category views share a stable article key', () => {
  const a=first('pknu_main'), b=first('pknu_academic'), c=first('pknu_scholarship');
  assert.equal(a.canonical_key,b.canonical_key);
  assert.equal(a.canonical_key,c.canonical_key);
  assert.notEqual(a.original_url,b.original_url);
  const merged=new Map();mergeNotices(merged,[a,b,c]);
  assert.equal(merged.size,1);
  assert.deepEqual(new Set([...merged.values()][0].channel_ids),new Set(['pknu_main','pknu_academic','pknu_scholarship']));
});

test('KYCU aggregate and categorized boards merge only identity, retaining actual original', () => {
  const a=first('kycu_all'),b=first('kycu_academic'),c=first('kycu_scholarship');
  assert.equal(a.canonical_key,b.canonical_key);
  assert.equal(a.canonical_key,c.canonical_key);
  assert.notEqual(a.original_url,b.original_url);
  const merged=new Map();mergeNotices(merged,[a,b,c]);
  assert.equal(merged.size,1);
  assert.deepEqual(new Set([...merged.values()][0].channel_ids),new Set(['kycu_all','kycu_academic','kycu_scholarship']));
  assert.notEqual(a.canonical_key,first('kycu_parttime').canonical_key);
  assert.notEqual(a.canonical_key,first('kycu_foundation').canonical_key);
});

test('KARTS common admissions collapse across overlapping filters but different boards do not', () => {
  const a=first('karts_special'),b=first('karts_graduate'),c=first('karts_undergraduate'),d=first('karts_performance');
  assert.equal(a.canonical_key,b.canonical_key);
  assert.equal(a.canonical_key,c.canonical_key);
  assert.notEqual(a.canonical_key,d.canonical_key);
  const merged=new Map();mergeNotices(merged,[a,b,c,d]);
  assert.equal(merged.size,2);
  assert.deepEqual(new Set([...merged.values()][0].channel_ids),new Set(['karts_special','karts_graduate','karts_undergraduate']));
});

test('WSU requested admission filter and whole admissions share article keys; distinct boards stay separate', () => {
  const a=first('wsu_admission'),b=first('wsu_admission_all'),c=first('wsu_transfer'),d=first('wsu_foreign');
  assert.equal(a.canonical_key,b.canonical_key);
  assert.notEqual(a.canonical_key,c.canonical_key);
  assert.notEqual(c.canonical_key,d.canonical_key);
});

test('KMOU feed rejects changed or cross-routed menu identity', () => {
  const s=lookup('kmou_home'),body=fixture(s);
  const changed=body.replace('mi=2032','mi=9999');
  assert.throws(()=>parseBatchPage(s,changed),/unknown_channel/);
  const wrong=body.replace('nttSn=990002&amp;mi=2032','nttSn=990002&amp;mi=2033');
  assert.throws(()=>parseBatchPage(s,wrong),/bad_detail_url/);
});

test('PKNU category filter must be selected in returned official list', () => {
  const s=lookup('pknu_academic'),body=fixture(s);
  assert.throws(()=>parseBatchPage(s,body.replace('selected value="10003"','selected value="10004"')),/unverified_category/);
});
