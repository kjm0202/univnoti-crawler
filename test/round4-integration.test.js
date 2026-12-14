import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { parsePage } from '../src/parser.js';
import { verifyFixtures } from '../src/catalog.js';

const raw = readFileSync(new URL('../sources.json', import.meta.url));
const sources = JSON.parse(raw);
const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = s => readFileSync(new URL(`./fixtures/${s.id}.${{ html: 'html', rss: 'xml', json: 'json' }[s.adapter]}`, import.meta.url), 'utf8');

test('Round 3 baseline retains every descriptor byte and fixture parse output', () => {
  const prefix = raw.subarray(0, 96235);
  assert.equal(raw[96235], 44); // New entries follow the original final object.
  assert.equal(digest(Buffer.concat([prefix, Buffer.from('\n]\n')])), '6a5e9a3d5f4a29ae833189de16158775d0ea56c5cceb7e6d398c036e4642f0fd');
  const baseline = sources.slice(0, 202);
  assert.equal(digest(JSON.stringify(baseline.map(s => [s.id, parsePage(s, fixture(s))]))), '0944aed258afdee06d9cf1408292452dafd029c3650d86bdf638569b4292ff39');
});

test('all seven reviewed batches match the production parser and catalog', async () => {
  const candidates = [];
  for (const name of ['access', 'enrich1', 'enrich2', 'rescue', 'robots', 'tls', 'unlocked']) {
    const layouts = await import(`../src/round4-${name}-layouts.js`);
    const { parseBatchPage } = layouts;
    const batch = hasParentDocs
      ? JSON.parse(readFileSync(new URL(`../../docs/round4-${name}-review/candidates.json`, import.meta.url)))
      : ({access: () => sources.slice(202, 235),
          enrich1: () => sources.filter(s => Object.hasOwn(layouts.enrich1Routes, s.id)),
          enrich2: () => layouts.reviewDescriptors, rescue: () => layouts.round4RescueSources,
          robots: () => layouts.round4RobotsSources, tls: () => layouts.round4TlsDrafts,
          unlocked: () => layouts.round4UnlockedSources})[name]();
    for (const source of batch) {
      const body = fixture(source);
      assert.deepEqual(parsePage(source, body), parseBatchPage(source, body), source.id);
    }
    candidates.push(...batch);
  }
  assert.equal(candidates.length, 250);
  assert.deepEqual(sources.slice(202, 452), candidates);
  const verified = verifyFixtures(sources.slice(0, 452));
  assert.deepEqual(verified, { sources: 452, channels: 547, rows: 865 });
});
