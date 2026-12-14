import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewedDate } from '../src/reviewed-dates.js';
import { publicationDate, SourceError } from '../src/parser.js';

const source = { id: 'yuhan_main', university_id: '유한대학교', url: 'https://www.yuhan.ac.kr/bbs/data/list.do' };
const requireValue = (condition, code) => { if (!condition) throw new SourceError(code); };
const now = Date.parse('2026-12-14T00:00:00Z');
const date = (text, config = source, time = now) => publicationDate(reviewedDate(config, text, requireValue, time));

test('reviewed short years have one interpretation within the official institutional lifetime', () => {
  assert.equal(date('26.12.14'), '2026-12-14');
  assert.equal(date('99.12.31'), '1999-12-31');
  assert.equal(date('00.02.29'), '2000-02-29');
  assert.throws(() => date('76.12.14'), /ambiguous_short_date/);
  assert.throws(() => date('01.02.29'), /bad_date/);
});

test('unreviewed schools, month-day and time-only dates never inherit a century', () => {
  for (const config of [{ ...source, id: 'unknown' }, { ...source, university_id: '다른대학교' },
    { ...source, url: 'https://other.ac.kr/list' }]) {
    assert.throws(() => date('26.12.14', config), /bad_date/);
  }
  assert.equal(date('12.14'), null);
  assert.equal(date('12:14'), null);
  assert.equal(date('2026-12-14'), '2026-12-14');
});

test('calendar rollover uses Seoul time and century ambiguity fails rather than guessing', () => {
  assert.equal(date('28.01.01', source, Date.parse('2026-12-31T15:00:00Z')), '2028-01-01');
  assert.throws(() => date('28.01.01', source, Date.parse('2026-12-31T14:59:59Z')), /ambiguous_short_date/);
  assert.throws(() => date('26.12.14', source, Date.parse('2126-12-14T00:00:00Z')), /ambiguous_short_date/);
});

test('U1 full-year publication metadata supports only the reviewed board dates', () => {
  for (const [id, path] of [['u1_main', 'common.do'], ['u1_academic', 'academic.do']]) {
    const config = { id, university_id: '유원대학교', url: 'https://www.u1.ac.kr/u1/community/' + path };
    assert.equal(date('26.12.14', config), '2026-12-14');
    assert.equal(date('93.12.17', config), '1993-12-17');
    assert.throws(() => date('92.12.14', config), /ambiguous_short_date/);
    assert.throws(() => date('26.12.14', { ...config, url: config.url + '?board=other' }), /bad_date/);
    assert.throws(() => date('26.12.14', { ...config, url: config.url.replace(path, 'private.do') }), /bad_date/);
    assert.throws(() => date('26.12.14', config, Date.parse('2126-12-14T00:00:00Z')), /ambiguous_short_date/);
  }
});

test('Seongwoon institutional history applies only to the reviewed public board', () => {
  const config = { id: 'sw_main', university_id: '성운대학교', url: 'https://sw.ac.kr/sw/promotion/notice.do' };
  assert.equal(date('26.12.14', config), '2026-12-14');
  assert.equal(date('92.12.14', config), '1992-12-14');
  assert.throws(() => date('91.12.14', config), /ambiguous_short_date/);
  assert.throws(() => date('26.12.14', { ...config, url: 'https://sw.ac.kr/sw/other/notice.do' }), /bad_date/);
  assert.throws(() => date('26.12.14', { ...config, university_id: '다른대학교' }), /bad_date/);
});

test('Kangnam full-year original dates anchor the reviewed short-year list', () => {
  const config = { id: 'kangnam_main', university_id: '강남대학교',
    url: 'https://web.kangnam.ac.kr/menu/f19069e6134f8f8aa7f689a4a675e66f.do' };
  assert.equal(date('26.12.14', config), '2026-12-14');
  assert.equal(date('46.12.14', config), '1946-12-14');
  assert.throws(() => date('45.12.14', config), /ambiguous_short_date/);
  assert.throws(() => date('26.12.14', { ...config, url: config.url + '?menu=other' }), /bad_date/);
  assert.throws(() => date('26.12.14', { ...config, id: 'kangnam_other' }), /bad_date/);
});
