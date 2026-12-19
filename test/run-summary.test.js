import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeRunSummary } from '../src/run-summary.js';

test('separate school failures from accepted requests in the public Actions summary', t => {
  const dir = mkdtempSync(join(tmpdir(), 'univnoti-summary-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const file = join(dir, 'summary');
  const stats = {collected:885, sourceErrors:4, queued:33, topics:0, topicRetries:0, accepted:368, rejected:0};
  writeRunSummary({...stats, title: 'secret'}, file);
  const text = readFileSync(file, 'utf8');
  assert.match(text, /학교 공지 수집 \| 885 \| 4/);
  assert.match(text, /FCM 접수 및 DB 기록 \| 368 \| 0/);
  assert.doesNotMatch(text, /secret/);
  writeRunSummary({...stats, accepted:'secret'}, file);
  assert.equal(readFileSync(file, 'utf8'), text);
  writeRunSummary('skipped', file);
  writeRunSummary('interrupted', file);
  assert.match(readFileSync(file, 'utf8'), /건너뛰었습니다[\s\S]+중단되어/);
});
