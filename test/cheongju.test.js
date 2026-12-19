import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import catalog from '../sources.json' with { type: 'json' };
import { readSource } from '../src/fetch.js';
import { parsePage } from '../src/parser.js';
import { validateSources, collect } from '../src/pipeline.js';

const main = catalog.find(s => s.id === 'cju_main');
const jobs = catalog.find(s => s.id === 'cju_jobs');
const fixture = source => JSON.parse(readFileSync(new URL('./fixtures/' + source.id + '.json', import.meta.url)));
const parse = (source, body, url) => parsePage(source, JSON.stringify(body), url).items;

test('Cheongju articles discard contact details, deduplicate pinned posts and refuse unpublished records', () => {
  const data = fixture(main);
  const row = data.artclList[1];
  const flags = ['clsdrYn','secretYn','trshYn','pstgYn','pstgSttus','blindYn','aprvYn'];
  data.artclList.push(...flags.map((flag, i) => ({ ...row, artclSeq: 800 + i, [flag]: flag === 'aprvYn' ? 'N' : 'Y' })));
  data.artclList.push({ ...row, artclSeq: 999, secretYn: undefined });
  Object.assign(row, { userNm: 'private', cn: 'private', userId: 'private' });
  const items = parse(main, data);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '합성 공지 1 & 안내');
  assert.equal(items[1].published_at, '2026-12-17');
  assert.equal(items[1].original_url, 'https://www.cju.ac.kr/bbs/www/440/900002/artclView.do');
  assert.deepEqual(items[1].channel_ids, ['cju_main']);
  assert.ok(!JSON.stringify(items).includes('private'));
});

test('Cheongju rejects changes to the reviewed metadata, article id, tab and date', () => {
  for (const change of [{ url: jobs.url }, { board_url: jobs.board_url }, { allowed_hosts: ['www.cju.ac.kr', 'cju.ac.kr'] },
    { university_id: '합성대학교' }, { channels: jobs.channels }]) {
    assert.throws(() => validateSources([{ ...main, ...change }]), /unverified_list_route/);
  }
  for (const [key, value] of [['siteId','untrusted'], ['setupSeq',589], ['artclSeq','10/../20'], ['artclSeq',0],
    ['regDt','2026-02-29T11:59:59'], ['sj','<b>unsafe</b>']]) {
    const data = fixture(main);
    data.artclList[0][key] = value;
    assert.throws(() => parse(main, data), /bad_detail_url|bad_date|bad_title/);
  }
  assert.throws(() => parse(jobs, fixture(jobs), main.url), /bad_page_url/);
  assert.throws(() => parse(jobs, fixture(main)), /bad_detail_url/);
});

test('Cheongju hiring reads and merges all three public tabs or fails together', async () => {
  const seen = [];
  const fetcher = async (url, options) => {
    const id = Number(new URL(url).pathname.split('/')[3]);
    seen.push(id);
    assert.equal(url, 'https://www.cju.ac.kr/bbs/www/' + id + '/artclList.do');
    assert.equal(options.headers.Referer, 'https://www.cju.ac.kr/www/' + (id + 2279) + '/subview.do');
    assert.equal(options.headers['X-K2-Handlebars'], 'json');
    assert.equal(options.headers['If-None-Match'], undefined);
    assert.equal(options.redirect, 'manual');
    assert.equal(options.method ?? 'GET', 'GET');
    const data = fixture(jobs);
    for (const row of data.artclList) row.setupSeq = id;
    return Response.json(data);
  };
  const result = await readSource(jobs, {etag: 'old'}, fetcher);
  assert.deepEqual(seen, [589,590,591]);
  assert.equal(result.items.length, 6);
  assert.equal(new Set(result.items.map(row => row.canonical_key)).size, 6);
  assert.ok(result.items.every(row => row.channel_ids.join() === 'cju_jobs'));
  assert.equal(result.etag, null);
  await assert.rejects(readSource(jobs, {}, async (url, opts) =>
    url.includes('/590/') ? new Response('', {status: 404}) : fetcher(url, opts)), /http_404/);
});

test('Cheongju requires the human-readable board URL to match the operator-approved one', async () => {
  const rows = [];
  const db = { from() { return this; }, select() { return this; }, eq() { return this; }, order() { return this; },
    range() { return {data: [{...jobs, board_url: main.board_url}]}; } };
  await collect({ sources: [jobs], db, log: row => rows.push(row), fetcher: () => assert.fail('unapproved URL') });
  assert.deepEqual(rows, [{ id: 'cju_jobs', reason: 'source_mismatch' }]);
});
