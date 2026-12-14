import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readInventory,
  validateCatalog,
  makeDraft,
  checkFixture,
  addSource,
  mergeSources,
  verifyFixtures,
  inventoryStages,
  regionalSummary,
} from '../src/catalog.js';
import sources from '../sources.json' with { type: 'json' };
import direct from '../examples/additional-sources.json' with { type: 'json' };
import forms from '../examples/form-sources.json' with { type: 'json' };

const inventory = readInventory();
const html = new URL('./fixtures/categories.html', import.meta.url);
const rss = new URL('./fixtures/rss.xml', import.meta.url);
const university = '한림대학교';

test('all crawler IDs are in the official directory, coverage excludes unconfigured schools', () => {
  const stats = validateCatalog(inventory, sources);
  assert.equal(stats.total, 403);
  assert.equal([...inventory.values()].filter(school => school.type === '대학').length, 222);
  assert.equal([...inventory.values()].filter(school => school.type === '전문대학').length, 137);
  assert.equal([...inventory.values()].filter(school => school.type === '대학원대학').length, 44);
  assert.equal(stats.total, stats.configured + stats.missing.length);
  assert.ok(stats.configured > 0 && stats.configured < stats.total);
  assert.ok(!stats.missing.includes('가천대학교'));
  assert.ok(!stats.missing.includes('경희대학교'));
  const coverage = verifyFixtures(sources);
  assert.equal(coverage.sources, stats.sources);
  assert.equal(coverage.channels, stats.channels);
});

test('a rejected list cannot be reintroduced by changing query parameters', () => {
  const blockedInventory = new Map(inventory);
  blockedInventory.set(university, {
    ...inventory.get(university),
    review: '접근 거부',
    reviewedUrl: 'https://www.hallym.ac.kr/list?page=1',
  });
  assert.throws(
    () => makeDraft(blockedInventory, university, 'hallym_main', 'https://www.hallym.ac.kr/list?page=2'),
    /blocked_list_path/
  );
});

test('only the exact reverified Kumoh public list is exempt from the denied path guard', () => {
  const school = '국립금오공과대학교';
  const url = 'https://www.kumoh.ac.kr/ko/sub06_01_01_03.do';
  const blocked = new Map(inventory);
  blocked.set(school, { ...inventory.get(school), review: '차단 안내', reviewedUrl: url });
  assert.doesNotThrow(() => makeDraft(blocked, school, 'kumoh_reverified', url));
  assert.throws(() => makeDraft(blocked, school, 'kumoh_reverified', url + '?page=2'), /blocked_list_path/);
  const other = 'https://www.kumoh.ac.kr/ko/sub06_01_01_04.do';
  blocked.set(school, { ...blocked.get(school), reviewedUrl: other });
  assert.throws(() => makeDraft(blocked, school, 'kumoh_reverified', other), /blocked_list_path/);
  blocked.set(university, { ...inventory.get(university), domain: 'kumoh.ac.kr', review: '차단 안내', reviewedUrl: url });
  assert.throws(() => makeDraft(blocked, university, 'kumoh_reverified', url), /blocked_list_path/);
});

test('regional readiness accounts for every school once and highlights shared, missing, and blocked sites', () => {
  const stages = inventoryStages(inventory, sources);
  const rows = regionalSummary(stages);
  assert.equal(rows.length, 17);
  assert.equal(
    rows.reduce((total, row) => total + row.total, 0),
    inventory.size
  );
  for (const row of rows) {
    assert.equal(row.total, row.configured + row.review + row.shared + row.unknown + row.denied);
  }
  const demo = new Map([
    ['A', { domain: 'shared.ac.kr' }],
    ['B', { domain: 'shared.ac.kr' }],
    ['C', { domain: null }],
    ['D', { domain: 'restricted.ac.kr', review: '차단 안내' }],
    ['E', { domain: 'campus.ac.kr' }],
  ]);
  assert.deepEqual(
    inventoryStages(demo, []).map((v) => v.stage),
    ['shared', 'shared', 'unknown', 'denied', 'review']
  );
});

test('only registered universities, official domains, unique endpoints and metadata are accepted', () => {
  const source = makeDraft(inventory, university, 'hallym_main', 'https://www.hallym.ac.kr/example/list');
  assert.throws(() => makeDraft(inventory, 'Not a school', 'test', source.url), /unknown_university/);
  assert.throws(() => makeDraft(inventory, university, 'a bad id', source.url), /bad_source/);
  assert.throws(
    () => makeDraft(inventory, university, 'test', 'https://hallym.ac.kr.evil.ac.kr/list'),
    /review_school_domain/
  );
  assert.throws(
    () => makeDraft(inventory, university, 'test', source.url + '?token=demo'),
    /use_public_permanent_url/
  );
  assert.throws(
    () => makeDraft(inventory, university, 'test', source.url, 'rss'),
    /rss_needs_html_board_url/
  );
  assert.throws(() => validateCatalog(inventory, [{ ...source, body: 'private' }]), /unknown_field/);
  assert.throws(
    () => validateCatalog(inventory, [source, makeDraft(inventory, university, 'other', source.url)]),
    /duplicate_source_url/
  );
  assert.deepEqual(checkFixture(sources[0], rss), { count: 2, matched: ['gachon_academic'], untested: [] });
});

test('offline append is atomic, rejects malformed fixtures, and never copies fixture content', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'univnoti-catalog-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const path = join(tmp, 'sources.json');
  writeFileSync(path, '[]');
  const source = makeDraft(inventory, university, 'hallym_main', 'https://www.hallym.ac.kr/example/list');
  assert.throws(() => addSource(path, inventory, source, rss), /missing_table/);
  const multi = {
    ...source,
    group: 'category',
    channels: [
      { id: 'fallback', label: '기타', category: '기타' },
      { id: 'unseen', label: '국제교류', category: '국제교류' },
    ],
  };
  assert.throws(() => addSource(path, inventory, multi, html), /fixture_missing_channel/);
  assert.equal(readFileSync(path, 'utf-8'), '[]');
  const result = addSource(path, inventory, source, html);
  assert.equal(result.count, 3);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf-8')), [JSON.parse(JSON.stringify(source))]);
  assert.throws(() => addSource(path, inventory, source, html), /bad_source/);
});

test('command can list regional backlog and check an existing list offline', () => {
  const script = fileURLToPath(new URL('../src/catalog.js', import.meta.url));
  const invoke = (...args) =>
    execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: 'pipe' });
  assert.match(invoke('summary'), /403곳/);
  assert.match(invoke('test', 'ajou_main', fileURLToPath(html)), /ajou_job/);
  const backlog = invoke('missing', '제주').trim().split('\n').slice(1);
  assert.ok(backlog.every((row) => row.split('\t')[1] === '제주'));
});

test('bundles cover all regions, verify without writes, merge atomically, and cannot overwrite an ID', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'univnoti-bundle-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const path = join(tmp, 'sources.json');
  const proposals = [...direct, ...forms];
  const base = sources.filter((s) => !proposals.some((p) => p.id === s.id));
  const before = JSON.stringify(base);
  writeFileSync(path, before);
  const coverage = mergeSources(path, inventory, proposals);
  assert.equal(coverage.added, 4);
  assert.equal(coverage.regions, 17);
  assert.equal(readFileSync(path, 'utf8'), before);
  const missingFixture = { ...forms[0], id: 'untested' };
  assert.throws(() => mergeSources(path, inventory, [...direct, missingFixture], { write: true }), /ENOENT/);
  assert.equal(readFileSync(path, 'utf8'), before);
  assert.deepEqual(mergeSources(path, inventory, proposals, { write: true }), coverage);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), [...base, ...proposals]);
  assert.equal(mergeSources(path, inventory, proposals, { write: true }).added, 0);
  assert.throws(
    () => mergeSources(path, inventory, [{ ...direct[0], label: '변경' }], { write: true }),
    /source_id_conflict/
  );
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), [...base, ...proposals]);
});

test('the command line defaults to offline checks and cannot preview through a remote or absent proxy', () => {
  const main = fileURLToPath(new URL('../src/main.js', import.meta.url));
  const invoke = (args, env = {}) =>
    execFileSync(process.execPath, [main, ...args], { encoding: 'utf8', stdio: 'pipe', env });
  assert.match(invoke([]), /Offline configuration check/);
  assert.throws(() => invoke(['--preview', 'ajou_main']), /preview_requires_source_and_proxy/);
  assert.throws(
    () => invoke(['--preview', 'ajou_main'], { SCHOOL_PROXY_URL: 'http://remote.invalid:1234' }),
    /invalid_local_proxy/
  );
  assert.throws(() => invoke(['--run']), /missing_SUPABASE_URL/);
});
