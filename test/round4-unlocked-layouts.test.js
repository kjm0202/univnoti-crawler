import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { parseBatchPage, normalizeRound4UnlockedIdentity, reviewedDatesRound4Unlocked, round4UnlockedSources } from '../src/round4-unlocked-layouts.js';
import { SourceError } from '../src/parser.js';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const candidates = hasParentDocs ? json('../../docs/round4-unlocked-review/candidates.json') : round4UnlockedSources;
const existing = json('../sources.json');
const checks = hasParentDocs ? json('../../docs/round4-unlocked-review/list-checks.json') : null;
const fixture = id => readFileSync(new URL('./fixtures/' + id + '.html', import.meta.url), 'utf8');
const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])])) : value;
const hash = value => createHash('sha256').update(JSON.stringify(sorted(value)), 'utf8').digest('hex');

test('every live descriptor is unique, domain-approved, and has its exact evidence digest', () => {
  assert.ok(candidates.length > 0);
  assert.equal(new Set(candidates.map(s => s.id)).size, candidates.length);
  if (hasParentDocs) assert.equal(checks.length, candidates.length);
  const merged = [...existing];
  for (const source of candidates) {
    const installed = merged.find(s => s.id === source.id);
    if (installed) assert.deepEqual(installed, source);
    else merged.push(source);
    if (hasParentDocs) {
      const check = checks.find(c => c.source_id === source.id);
      assert.ok(check);
      assert.equal(check.descriptor_sha256, hash(source));
      assert.ok(check.item_count > 0 && check.dated_count > 0);
      assert.equal(check.original.status, 200);
      assert.equal(check.original.title_matches, true);
      assert.ok(check.original.date_matches || (!check.original_date_present && check.list_date_authoritative));
      assert.ok(check.original_urls.length > 0);
      assert.ok(check.checked_at.endsWith('Z') && Number.isFinite(Date.parse(check.checked_at)));
    }
  }
  validateCatalog(readInventory(), merged);
});

for (const source of candidates) {
  test(source.id + ': synthetic dated originals, duplicate key collapse and fail-closed structure', () => {
    const body = fixture(source.id);
    const { items, nextUrl } = parseBatchPage(source, body);
    assert.equal(nextUrl, null);
    assert.equal(items.length, 2);
    assert.equal(items[0].title, '합성 게시글 첫째');
    assert.equal(items[1].title, '합성 게시글 둘째');
    assert.deepEqual(items.map(i => i.published_at), ['2026-12-14', '2026-12-13']);
    assert.notEqual(items[0].canonical_key, items[1].canonical_key);
    for (const item of items) {
      assert.deepEqual(item.channel_ids, [source.channels[0].id]);
      assert.match(item.canonical_key, /^[a-f0-9]{64}$/);
      assert.equal(new URL(item.original_url).hostname, source.allowed_hosts[0]);
      assert.equal(new URL(item.original_url).protocol, 'https:');
      assert.ok(item.original_url !== source.url);
      assert.deepEqual(Object.keys(item).sort(), ['canonical_key','channel_ids','original_url','published_at','title']);
    }
    assert.throws(() => parseBatchPage(source, '<html><body>합성 잘못된 구조</body></html>'), SourceError);
    assert.deepEqual(parseBatchPage(source, '<meta name="robots" content="noindex">' + body), parseBatchPage(source, body));
    assert.throws(() => parseBatchPage({ ...source, university_id: '합성대학교' }, body), /unverified_list_route/);
    assert.throws(() => parseBatchPage({ ...source, url: source.url + (source.url.includes('?') ? '&' : '?') + 'wrong=1' }, body), /unverified_list_route/);
    assert.throws(() => parseBatchPage(source, body.replace(/(?:2026|26)([.-])12\1(?:14|13)/g, (m) => m.replace('12', '99'))), SourceError);
    const wrong = body.replace(/(articleNo=|nttNo=|post_seq=|boardSeq=|wr_id=|data-seq="|\/read\/)800001/g, '$1bad')
      .replace(/B000000800001Ab1cD2e/g, 'bad');
    assert.notEqual(wrong, body);
    assert.throws(() => parseBatchPage(source, wrong), SourceError);
    // Verify the actual canonical identity survives only reviewed context changes.
    const a = new URL(items[0].original_url), b = new URL(items[0].original_url);
    if (a.searchParams.has('articleNo')) b.searchParams.set('article.offset', '99');
    if (a.searchParams.has('boardSeq')) b.searchParams.set('spage', '99');
    if (a.searchParams.has('post_seq')) b.searchParams.set('prefix_id', '999');
    if (a.searchParams.has('wr_id')) b.searchParams.set('sca', 'synthetic');
    if (a.searchParams.has('nttId')) b.searchParams.set('cmsNoStr', '999');
    normalizeRound4UnlockedIdentity(source, a);
    normalizeRound4UnlockedIdentity(source, b);
    for (const url of [a,b]) { url.searchParams.delete('article.offset'); url.searchParams.sort(); }
    assert.equal(a.href, b.href);
  });
}
test('Hongik general channel excludes confirmed undergrad academic and scholarship category overlap', () => {
  const main = candidates.find(s => s.id === 'hongik_main');
  if (!main) return;
  const body = fixture(main.id);
  assert.ok(body.includes('noCat=500') && body.includes('noCat=501'));
  const keys = parseBatchPage(main, body).items.map(i => i.canonical_key);
  for (const [id, overlap] of [['hongik_undergrad_academic','800003'],['hongik_undergrad_scholarship','800004']]) {
    const source = candidates.find(s => s.id === id);
    assert.ok(source);
    const filtered = parseBatchPage(source, fixture(id).replaceAll('800001', overlap)).items;
    assert.equal(filtered.length, 2);
    assert.ok(filtered.every(i => !keys.includes(i.canonical_key)));
  }
});

test('YY date policies are institution/host/path-specific and reject malformed dates', () => {
  for (const source of candidates.filter(s => reviewedDatesRound4Unlocked.has(s.id))) {
    const policy = reviewedDatesRound4Unlocked.get(source.id);
    const u = new URL(source.url);
    assert.equal(policy.school, source.university_id);
    assert.equal(policy.host, u.hostname);
    assert.equal(policy.path, u.pathname);
    assert.ok([1939,1948,1976,1980].includes(policy.from));
    const body = fixture(source.id);
    assert.throws(() => parseBatchPage(source, body.replace(/26([.-])12\1(?:13|14)/g, '26-02-30')), /bad_date/);
  }
});
