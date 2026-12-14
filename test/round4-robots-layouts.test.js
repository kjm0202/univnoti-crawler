import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseBatchPage, round4RobotsSources } from '../src/round4-robots-layouts.js';
import { readInventory, validateCatalog } from '../src/catalog.js';

const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const sources = hasParentDocs ? JSON.parse(readFileSync(new URL('../../docs/round4-robots-review/candidates.json', import.meta.url))) : round4RobotsSources;
const checks = hasParentDocs ? JSON.parse(readFileSync(new URL('../../docs/round4-robots-review/list-checks.json', import.meta.url))) : null;
const existing = JSON.parse(readFileSync(new URL('../sources.json', import.meta.url)));
const categories = new Set(['일반','학사','장학','학생생활','기숙사','취업/인턴','비교과/행사','국제교류','기타']);
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v;
const digest = v => createHash('sha256').update(JSON.stringify(sort(v))).digest('hex');
const fixture = s => readFileSync(new URL('./fixtures/' + s.id + '.' + (s.adapter === 'rss' ? 'xml' : 'html'), import.meta.url), 'utf8');
const byId = id => sources.find(s => s.id === id);

test('verified descriptors match reviewed layouts, are unique, and validate with the current catalog', () => {
  const old = existing.filter(s => !sources.some(c => c.id === s.id));
  assert.equal(new Set(sources.map(s => s.id)).size, sources.length);
  assert.deepEqual(round4RobotsSources, sources);
  if (hasParentDocs) assert.equal(checks.length, sources.length);
  assert.doesNotThrow(() => validateCatalog(readInventory(), [...old, ...sources]));
  for (const s of sources) {
    assert.ok(s.channels.every(c => categories.has(c.category)));
    if (hasParentDocs) {
      const check = checks.find(c => c.source_id === s.id);
      assert.equal(check.descriptor_sha256, digest(s));
      assert.equal(check.status, 'verified');
      assert.ok(check.dated_count > 0 && check.item_count >= check.dated_count);
      assert.ok(check.original_urls.length > 0);
      assert.ok(check.original.status === 200 && check.original.title_matches);
      assert.ok(check.original.date_matches || (!check.original.original_date_present && check.original.list_date_authoritative));
    }
  }
});

for (const source of sources) {
  test(source.id + ': all synthetic rows parse, date and route to correct channels; repeated row deduplicates', () => {
    const body = fixture(source);
    const { items } = parseBatchPage(source, body);
    const count = Math.max(2, source.channels.length);
    assert.equal(items.length, count);
    assert.equal(new Set(items.map(i => i.canonical_key)).size, count);
    assert.deepEqual(new Set(items.flatMap(i => i.channel_ids)), new Set(source.channels.map(c => c.id)));
    for (const i of items) {
      assert.equal(i.published_at, '2026-12-14');
      assert.match(i.title, /^합성 테스트 공지 \d+$/);
      assert.ok(source.allowed_hosts.includes(new URL(i.original_url).hostname));
      assert.deepEqual(Object.keys(i).sort(), ['canonical_key','channel_ids','original_url','published_at','title']);
    }
    assert.throws(() => parseBatchPage(source, '<html><body><p>합성 구조 오류</p></body></html>'));
    if (source.adapter === 'html') {
      assert.throws(() => parseBatchPage(source, body.replaceAll('2026-12-14', '2026-13-14')));
      assert.throws(() => parseBatchPage({ ...source, url: new URL('/unreviewed', source.url).href }, body), /unverified_list_route/);
      assert.deepEqual(parseBatchPage(source, '<meta name="robots" content="noindex">' + body), parseBatchPage(source, body));
    }
  });
}

test('category channel is determined by the reviewed label; unknown category goes to 기타', () => {
  for (const s of sources.filter(s => s.group === 'category')) {
    const first = s.channels[0];
    const body = fixture(s);
    const { items } = parseBatchPage(s, body);
    assert.deepEqual(items[0].channel_ids, [first.id]);
    const changed = body.replaceAll('>' + first.label + '<', '>합성 미등록 분류<').replaceAll('>[' + first.label + ']<', '>[합성 미등록 분류]<');
    assert.deepEqual(parseBatchPage(s, changed).items[0].channel_ids, [s.channels.find(c => c.label === '기타').id]);
  }
});

test('reviewed navigation rejects nonnumeric and cross-board action links', () => {
  for (const [id, before, after] of [
    ['songho_main', 'viewBbs(101)', 'viewBbs(abc)'],
    ['hansei_main', 'show(101)', 'show(abc)'],
    ['hknu_hire', "jf_viewArtcl('kor', '101')", "jf_viewArtcl('kor', 'abc')"],
    ['grad_sgcp_main', 'wr_id=101', 'wr_id=abc'],
    ['grad_assist_main', 'idxno=101', 'idxno=abc'],
    ['dnue_main', 'mgr_seq=1', 'mgr_seq=999'],
    ['jeju_main', 'act=view', 'act=delete'],
  ]) {
    const source = byId(id);
    if (!source) continue;
    const body = fixture(source);
    assert.ok(body.includes(before));
    assert.throws(() => parseBatchPage(source, body.replaceAll(before, after)));
  }
});

test('reviewed paging decorations do not create a second canonical key', () => {
  for (const [id, before, after] of [
    ['grad_gufot_main', 'pageid=1', 'pageid=2'],
    ['grad_sgcp_main', 'page=1', 'page=2'],
    ['hknu_admission', 'nPage=1', 'nPage=2'],
    ['kw_main', 'tpage=1', 'tpage=2'],
  ]) {
    const source = byId(id);
    if (!source) continue;
    const body = fixture(source);
    assert.ok(body.includes(before));
    const beforeItems = parseBatchPage(source, body).items;
    const afterItems = parseBatchPage(source, body.replaceAll(before, after)).items;
    assert.deepEqual(beforeItems.map(i=>i.canonical_key), afterItems.map(i=>i.canonical_key));
  }
});
