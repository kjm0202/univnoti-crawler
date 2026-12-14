import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { makeDraft, readInventory } from '../src/catalog.js';

test('a verified official domain move is scoped to one school and exact destination host', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'univnoti-domains-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const inventoryPath = join(directory, 'schools.csv'), aliasPath = join(directory, 'aliases.json');
  writeFileSync(inventoryPath, '학교명,대학구분,지역,홈페이지 후보,목록 확인 결과,게시판 URL\n예시대학교,대학,서울,www.old.ac.kr,미조사,\n');
  const alias = { university_id: '예시대학교', from_domain: 'old.ac.kr', host: 'www.new.ac.kr',
    source_url: 'https://www.old.ac.kr/', target_url: 'https://www.new.ac.kr/main/index.do',
    checked_at: '2026-12-14T03:00:00Z' };
  writeFileSync(aliasPath, JSON.stringify([alias]));
  const inventory = readInventory(inventoryPath, aliasPath);
  assert.equal(makeDraft(inventory, '예시대학교', 'new_main', 'https://www.new.ac.kr/notices').id, 'new_main');
  for (const host of ['new.ac.kr', 'other.new.ac.kr', 'www.new.ac.kr.evil.ac.kr']) {
    assert.throws(() => makeDraft(inventory, '예시대학교', 'bad', 'https://' + host + '/notices'), /review_school_domain/);
  }
  for (const bad of [
    { ...alias, from_domain: 'unrelated.ac.kr' },
    { ...alias, source_url: 'https://unrelated.ac.kr/' },
    { ...alias, host: 'another.ac.kr' },
    { ...alias, target_url: 'https://login:secret@www.new.ac.kr/' },
    { ...alias, university_id: '다른대학교' },
  ]) {
    writeFileSync(aliasPath, JSON.stringify([bad]));
    assert.throws(() => readInventory(inventoryPath, aliasPath), /invalid_domain_alias/);
  }
});
