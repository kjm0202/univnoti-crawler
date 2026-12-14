import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { validateCatalog, readInventory } from '../src/catalog.js';
import { parseBatchPage, normalizeRound4Enrich2Identity, reviewDescriptors } from '../src/round4-enrich2-layouts.js';
import { SourceError, parsePage, paginationKey } from '../src/parser.js';

const readJson = url => JSON.parse(readFileSync(new URL(url, import.meta.url), 'utf8'));
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const candidates = hasParentDocs ? readJson('../../docs/round4-enrich2-review/candidates.json') : reviewDescriptors;
const checks = hasParentDocs ? readJson('../../docs/round4-enrich2-review/list-checks.json') : null;
const existing = readJson('../sources.json');
const fixture = id => readFileSync(new URL('./fixtures/' + id + '.html', import.meta.url), 'utf8');
const sort = x => Array.isArray(x) ? x.map(sort) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sort(x[k])])) : x;
const digest = x => createHash('sha256').update(JSON.stringify(sort(x)), 'utf8').digest('hex');
const urlKey = raw => { const u = new URL(raw); u.searchParams.sort(); return u.href; };

test('reviewed sibling descriptors, evidence digests and independent catalog validation', () => {
  assert.equal(candidates.length, 25);
  assert.equal(new Set(candidates.map(s => s.university_id)).size, 9);
  assert.deepEqual(candidates, reviewDescriptors);
  if (hasParentDocs) assert.equal(checks.length, candidates.length);
  assert.equal(new Set(candidates.map(s => s.id)).size, candidates.length);
  assert.equal(new Set(candidates.map(s => urlKey(s.url))).size, candidates.length);
  const merged = [...existing];
  const docs = new URL('../../docs/', import.meta.url);
  const other = hasParentDocs ? readdirSync(docs).filter(d => /^round4-.*-review$/.test(d) && d !== 'round4-enrich2-review')
    .flatMap(d => {
      try { return readJson('../../docs/' + d + '/candidates.json'); }
      catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    }) : existing.slice(202, 452).filter(s => !candidates.some(c => c.id === s.id));
  for (const source of candidates) {
    const installed = merged.find(s => s.id === source.id);
    if (installed) assert.deepEqual(installed, source);
    else merged.push(source);
    for (const s of other) {
      assert.notEqual(source.id, s.id);
      assert.notEqual(urlKey(source.url), urlKey(s.url));
      assert.ok(!s.channels.some(c => c.id === source.channels[0].id));
    }
    if (hasParentDocs) {
      const check = checks.find(c => c.source_id === source.id);
      assert.ok(check);
      assert.equal(check.descriptor_sha256, digest(source));
      assert.equal(check.item_count, check.dated_count);
      assert.ok(check.item_count > 0);
      assert.equal(check.original.status, 200);
      assert.equal(check.original.title_matches, true);
      assert.equal(check.original.date_matches, true);
      assert.equal(check.original.policy_allowed, true);
      assert.equal(check.original.host_allowed, true);
      assert.equal(check.original.verified, true);
      assert.equal(check.list_url, source.url);
      assert.ok(check.original_urls.length > 0);
      assert.ok(check.checked_at.endsWith('Z') && Number.isFinite(Date.parse(check.checked_at)));
      assert.equal(new URL(check.original_url).hostname, source.allowed_hosts[0]);
    }
    assert.doesNotThrow(() => normalizeRound4Enrich2Identity(source, new URL(source.url)));
  }
  if (hasParentDocs) assert.equal(checks.reduce((sum, c) => sum + c.item_count, 0), 330);
  assert.doesNotThrow(() => validateCatalog(readInventory(), merged));
});

for (const source of candidates) {
  test(source.id + ': synthetic original route, exact title and date, duplicate collapse and fail-closed input', () => {
    const body = fixture(source.id);
    const result = parseBatchPage(source, body);
    assert.equal(result.nextUrl, null);
    assert.equal(result.items.length, 2);
    assert.deepEqual(result.items.map(i => i.title), ['합성 게시글 첫째', '합성 게시글 둘째']);
    assert.deepEqual(result.items.map(i => i.published_at), ['2026-12-14', '2026-12-13']);
    assert.notEqual(result.items[0].canonical_key, result.items[1].canonical_key);
    for (const item of result.items) {
      assert.deepEqual(item.channel_ids, [source.channels[0].id]);
      assert.equal(new URL(item.original_url).hostname, source.allowed_hosts[0]);
      assert.notEqual(item.original_url, source.url);
      assert.deepEqual(Object.keys(item).sort(), ['canonical_key','channel_ids','original_url','published_at','title']);
      const canonical = new URL(item.original_url);
      normalizeRound4Enrich2Identity(source, canonical);
      for (const k of [...canonical.searchParams.keys()]) {
        if (paginationKey.test(k) || /^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(k)) canonical.searchParams.delete(k);
      }
      canonical.searchParams.sort();
      assert.equal(item.canonical_key, createHash('sha256').update(canonical.href).digest('hex'));
    }
    assert.throws(() => parseBatchPage(source, '<html><body>합성 잘못된 구조</body></html>'), SourceError);
    assert.deepEqual(parseBatchPage(source, '<meta name="robots" content="nofollow">' + body), parseBatchPage(source, body));
    assert.throws(() => parseBatchPage(source, body, source.url + '#wrong'), /unverified_list_route/);
    assert.throws(() => parseBatchPage({...source, university_id:'합성대학교'}, body), /unverified_list_route/);
    assert.throws(() => parseBatchPage({...source, channels:[{...source.channels[0],category:'기타'}]}, body), /unverified_list_route/);
    const badDate = body.replaceAll('2026-12-14', '2026-02-30');
    assert.notEqual(badDate, body);
    assert.throws(() => parseBatchPage(source, badDate), SourceError);
    const badId = body.replaceAll('800001', 'not-a-number');
    assert.notEqual(badId, body);
    assert.throws(() => parseBatchPage(source, badId), SourceError);
    const wrong = new URL(result.items[0].original_url);
    wrong.hostname = 'example.invalid';
    assert.throws(() => normalizeRound4Enrich2Identity(source, wrong), SourceError);
    const ambiguous = new URL(result.items[0].original_url);
    ambiguous.searchParams.append('action', 'delete');
    assert.throws(() => normalizeRound4Enrich2Identity(source, ambiguous), SourceError);
  });
}

test('synthetic sibling boards do not alias same-numbered notices across channels', () => {
  const keys = new Set();
  for (const source of candidates) {
    for (const item of parseBatchPage(source, fixture(source.id)).items) {
      assert.ok(!keys.has(item.canonical_key), source.id);
      keys.add(item.canonical_key);
    }
  }
  assert.equal(keys.size, candidates.length * 2);
});

test('normalization is sibling-only and the existing generic parser still handles existing sources', () => {
  const source = existing.find(s => s.id === 'gnu_main');
  assert.deepEqual(parseBatchPage(source, fixture(source.id)), parsePage(source, fixture(source.id)));
  const original = new URL(source.url);
  normalizeRound4Enrich2Identity(source, original);
  assert.equal(original.href, source.url);
  const sch = candidates.find(s => s.id === 'sch_academic');
  const item = parseBatchPage(sch, fixture(sch.id)).items[0];
  const first = new URL(item.original_url), second = new URL(item.original_url);
  second.searchParams.set('pager.offset', '30');
  normalizeRound4Enrich2Identity(sch, first);
  normalizeRound4Enrich2Identity(sch, second);
  assert.equal(first.href, second.href);
});
