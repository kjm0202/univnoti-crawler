import assert from 'node:assert/strict';
import { round5Univ2bCandidates } from '../src/round5-univ2b-layouts.js';

// Historical snapshots cover the retired HTML boards. Check the only two
// allowed migrations byte-for-byte, then replay the original hashes and HTML.
export function beforeCheongjuMigration(raw) {
  let text = raw.toString();
  const serialized = entry => JSON.stringify(entry, null, 2).replaceAll('\n', '\n  ');
  for (const [id, board, menu] of [['cju_main', 440, 2736], ['cju_jobs', 589, 2868]]) {
    const old = round5Univ2bCandidates().find(s => s.id === id);
    const current = serialized({
      ...old, url: 'https://www.cju.ac.kr/bbs/www/' + board + '/artclList.do',
      adapter: 'json', board_url: 'https://www.cju.ac.kr/www/' + menu + '/subview.do',
    });
    assert.equal(text.split(current).length, 2, 'unexpected catalog change for ' + id);
    text = text.replace(current, serialized(old));
  }
  return Buffer.from(text);
}
