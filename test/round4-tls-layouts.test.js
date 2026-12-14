import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { parse } from 'csv-parse/sync';
import { readInventory, validateCatalog } from '../src/catalog.js';
import { parseBatchPage, round4TlsDrafts } from '../src/round4-tls-layouts.js';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const candidates = hasParentDocs ? json('../../docs/round4-tls-review/candidates.json') : round4TlsDrafts;
const checks = hasParentDocs ? json('../../docs/round4-tls-review/list-checks.json') : null;
const existing = json('../sources.json');
const fixture = s => readFileSync(new URL('./fixtures/' + s.id + '.html', import.meta.url), 'utf8');
const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
const mutate = (body, fn) => {
  const { document } = parseHTML(body);
  fn(document);
  return document.toString();
};
const source = id => candidates.find(s => s.id === id);

test('all TLS candidates validate together with the existing catalog and have complete live evidence', () => {
  assert.ok(candidates.length > 0);
  if (hasParentDocs) assert.equal(checks.length, candidates.length);
  assert.deepEqual(round4TlsDrafts, candidates);
  const newIds = new Set(candidates.map(s => s.id));
  for (const s of existing.filter(s => newIds.has(s.id))) assert.deepEqual(s, source(s.id));
  validateCatalog(readInventory(), [...existing.filter(s => !newIds.has(s.id)), ...candidates]);
  const rows = hasParentDocs ? parse(readFileSync(new URL('../../docs/round4-tls-review/board-review.csv', import.meta.url))) : null;
  if (hasParentDocs) assert.deepEqual(rows[0], ['학교명','메뉴명','목록 링크','검토 상태·보류 사유','확인일','확인시각(UTC)','원문 열람','추가 목록 링크']);
  for (const s of candidates) {
    assert.deepEqual(s, round4TlsDrafts.find(d => d.id === s.id));
    if (hasParentDocs) {
      const check = checks.find(c => c.source_id === s.id);
      assert.equal(check.descriptor_sha256, createHash('sha256').update(JSON.stringify(stable(s))).digest('hex'));
      assert.ok(check.item_count >= 1 && check.dated_count === check.item_count);
      assert.equal(check.original.status, 200);
      assert.equal(check.original.title_matches, true);
      assert.equal(check.original.date_matches || (!check.original_date_present && check.list_date_authoritative), true);
      assert.equal(check.original.policy_allowed, true);
      assert.equal(check.original.blocked, false);
      assert.ok(check.original_urls.includes(check.original.url));
      assert.ok(s.allowed_hosts.includes(new URL(check.original.url).hostname));
      const row = rows.find(r => r[2] === s.url);
      assert.ok(row[3].startsWith('검증 완료'));
      assert.equal(row[4], new Date(Date.parse(row[5]) + 9 * 3600000).toISOString().slice(0, 10));
      assert.equal(row[5], check.checked_at);
      assert.ok(row[5].endsWith('Z'));
    }
  }
});

for (const s of candidates) {
  const body = fixture(s);
  test(s.id + ': synthetic rows, dates, channels and canonical keys', () => {
    const result = parseBatchPage(s, body);
    assert.equal(result.nextUrl, null);
    assert.equal(result.items.length, Math.max(2, s.channels.length));
    assert.deepEqual(new Set(result.items.flatMap(i => i.channel_ids)), new Set(s.channels.map(c => c.id)));
    for (const [index, i] of result.items.entries()) {
      assert.equal(i.title, '합성 테스트 공지 ' + (index + 1));
      assert.equal(i.published_at, '2026-12-14');
      assert.match(i.canonical_key, /^[a-f0-9]{64}$/);
      assert.equal(new URL(i.original_url).origin, new URL(s.url).origin);
      assert.deepEqual(Object.keys(i).sort(), ['canonical_key','channel_ids','original_url','published_at','title']);
    }
    assert.equal(new Set(result.items.map(i => i.canonical_key)).size, result.items.length);
    const repeated = mutate(body, d => {
      const row = d.querySelector('[data-synthetic-row]');
      row.parentElement.append(row.cloneNode(true));
    });
    assert.deepEqual(parseBatchPage(s, repeated).items, result.items);
  });

  test(s.id + ': malformed structure, invalid date, unsafe route and mismatched descriptor reject', () => {
    assert.throws(() => parseBatchPage(s, '<html><body>합성 빈 목록</body></html>'), /table_changed|unverified_detail_route/);
    assert.throws(() => parseBatchPage(s, body.replaceAll('2026-12-14', '2026-13-14').replaceAll('26-12-14', '26-13-14')), /bad_date/);
    assert.throws(() => parseBatchPage(s, mutate(body, d => {
      d.querySelector('[data-synthetic-row] a').setAttribute('href', 'https://outside.invalid/article/1001');
    })), /untrusted_url|bad_detail_url/);
    assert.throws(() => parseBatchPage({...s,url:s.url+'#changed'}, body), /unverified_list_route/);
    assert.throws(() => parseBatchPage(s, mutate(body, d => {
      d.querySelector('[data-synthetic-row] a').remove();
    })), /missing_link/);
    assert.deepEqual(parseBatchPage(s, '<meta name="robots" content="noindex">' + body), parseBatchPage(s, body));
  });
}

test('KMU page context, DUH start offset and CH encoded list context do not split keys', () => {
  for (const [id, edit] of [
    ['kmu_academic', a => a.setAttribute('href', a.getAttribute('href').replace('pageRef=0','pageRef=99'))],
    ['duh_news', a => a.setAttribute('href', a.getAttribute('href').replace('start=0','start=20'))],
    ['ch_main', a => {
      const url = new URL(a.getAttribute('href'), source('ch_main').url);
      const fields = Buffer.from(url.searchParams.get('data').slice(0,-2), 'base64').toString();
      url.searchParams.set('data', Buffer.from(fields.replace('pagecnt=0','pagecnt=1').replace('letter_no=1001','letter_no=9000')).toString('base64')+'||');
      a.setAttribute('href',url.href);
    }],
  ]) {
    const s=source(id), body=fixture(s), old=parseBatchPage(s,body).items[0];
    const changed=mutate(body,d=>edit(d.querySelector('[data-synthetic-row] a')));
    const next=parseBatchPage(s,changed).items[0];
    assert.equal(next.canonical_key, old.canonical_key);
    assert.notEqual(next.original_url, old.original_url);
  }
});

test('YSC aggregate does not duplicate the separately routed academic and scholarship boards', () => {
  const s=source('ysc_main'),body=fixture(s);
  const items=parseBatchPage(s,body).items;
  assert.ok(!items.some(i=>i.channel_ids.includes('ysc_academic')||i.channel_ids.includes('ysc_scholarship')));
  const changed=mutate(body,d=>{
    const row=d.querySelector('[data-synthetic-row]');
    const copy=row.cloneNode(true);
    copy.querySelector('.cate').textContent='[학사]';
    row.parentElement.append(copy);
  });
  assert.deepEqual(parseBatchPage(s,changed).items,items);
});

test('Hanshin original link strips only the reviewed layout=unknown parameter', () => {
  const s=source('hs_academic'),body=fixture(s);
  const first=parseBatchPage(s,body).items[0];
  assert.equal(new URL(first.original_url).search,'');
  assert.equal(parseBatchPage(s,body.replaceAll('?layout=unknown','')).items[0].canonical_key,first.canonical_key);
  assert.throws(()=>parseBatchPage(s,body.replaceAll('layout=unknown','layout=private')),/bad_detail_url/);
});
