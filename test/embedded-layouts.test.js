import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import sources from '../examples/embedded-sources.json' with { type: 'json' };
import { parsePage, SourceError } from '../src/parser.js';

const byId = (id) => sources.find((source) => source.id === id);
const fixture = (source) => readFileSync(new URL(
  './fixtures/' + source.id + (source.adapter === 'json' ? '.json' : '.html'), import.meta.url), 'utf8');
const json = (id) => JSON.parse(fixture(byId(id)));
const item = (id, value) => id === 'ssc_main' ? value.data.list[0]
  : id === 'scu_academic' ? value.data.content[0] : value.content[0];

test('reviewed embedded lists use production parsing and retain only allowed notice metadata', () => {
  for (const source of sources) {
    const { items, nextUrl } = parsePage(source, fixture(source));
    assert.equal(items.length, 1, source.id);
    assert.equal(items[0].title, '모의 공지', source.id);
    assert.equal(items[0].published_at, '2026-12-11', source.id);
    assert.deepEqual(items[0].channel_ids, [source.id], source.id);
    assert.deepEqual(Object.keys(items[0]).sort(),
      ['canonical_key', 'title', 'original_url', 'published_at', 'channel_ids'].sort());
    assert.ok(source.allowed_hosts.includes(new URL(items[0].original_url).hostname));
    assert.equal(nextUrl, null);
  }
});

test('JSON lists discard article bodies, files, author fields and modification timestamps', () => {
  for (const source of sources.filter((value) => value.adapter === 'json')) {
    const body = json(source.id);
    Object.assign(item(source.id, body), {
      postContent: 'BODY_MUST_NOT_LEAVE 접근이 차단되었습니다', contentKo: 'BODY_MUST_NOT_LEAVE',
      contentEn: 'BODY_MUST_NOT_LEAVE', registrant: 'AUTHOR_MUST_NOT_LEAVE',
      regUserNm: 'AUTHOR_MUST_NOT_LEAVE', filePath: '/FILE_MUST_NOT_LEAVE.pdf',
      attachments: [{ url: 'https://unrelated.example/FILE_MUST_NOT_LEAVE.pdf' }],
      modifiedAt: '2026-12-14T12:00:00',
    });
    body.data && (body.data.attcList = [{ name: 'FILE_MUST_NOT_LEAVE' }]);
    const result = parsePage(source, JSON.stringify(body));
    assert.doesNotMatch(JSON.stringify(result), /MUST_NOT_LEAVE|2026-12-14/);
    assert.equal(result.items[0].published_at, '2026-12-11');
  }
});

test('JSON business errors, empty pages, invalid IDs and unknown schemas fail without a snapshot', () => {
  for (const source of sources.filter((value) => value.adapter === 'json')) {
    const body = json(source.id);
    const entry = item(source.id, body);
    entry[source.id === 'ssc_main' ? 'postNo' : 'id'] = '1/../../other';
    assert.throws(() => parsePage(source, JSON.stringify(body)), /missing_id/);
    assert.throws(() => parsePage(source, '{}'), /bad_json_schema/);
    assert.throws(() => parsePage(source, '{"error":"PRIVATE_RESPONSE"'), SourceError);
    const empty = json(source.id);
    if (source.id === 'ssc_main') empty.data.list = [];
    else if (source.id === 'scu_academic') empty.data.content = [];
    else empty.content = [];
    assert.throws(() => parsePage(source, JSON.stringify(empty)), /unexpected_count/);
  }
  for (const [id, field] of [['ssc_main', 'status'], ['scu_academic', 'success']]) {
    const body = json(id);
    body[field] = false;
    assert.throws(() => parsePage(byId(id), JSON.stringify(body)), /bad_json_schema/);
  }
  assert.throws(() => parsePage({ ...byId('ssc_main'), id: 'unreviewed_json' }, fixture(byId('ssc_main'))),
    /unsupported_json_source/);
});

test('JSON sources reject changed boards and endpoints and keep public detail routes stable', () => {
  for (const source of sources.filter((value) => value.adapter === 'json')) {
    assert.throws(() => parsePage({ ...source, url: source.url.replace('page=', 'changed_page=') }, fixture(source)),
      /json_source_mismatch/);
    assert.throws(() => parsePage({ ...source, board_url: source.board_url + '/other' }, fixture(source)),
      /json_source_mismatch/);
  }
  const [ssc] = parsePage(byId('ssc_main'), fixture(byId('ssc_main'))).items;
  const url = new URL(ssc.original_url);
  assert.equal(url.pathname, '/plaza/sub040701_view');
  const decoded = Buffer.from(url.searchParams.get('query'), 'base64').toString();
  assert.equal(decoded, 'page=1&pageSize=10&boardId=SSC_NOTICE&postNo=1&searchDiv=&searchWord=');
  const changed = json('ssc_main');
  changed.data.param = { page: 8, searchWord: 'irrelevant navigation' };
  assert.equal(parsePage(byId('ssc_main'), JSON.stringify(changed)).items[0].canonical_key, ssc.canonical_key);
  const taejae = json('taejae_main');
  taejae.content[0].titleKo = '';
  taejae.content[0].titleEn = 'Mock &amp; notice';
  assert.equal(parsePage(byId('taejae_main'), JSON.stringify(taejae)).items[0].title, 'Mock & notice');
});

test('reviewed HTML fragments reject links belonging to other boards', () => {
  assert.throws(() => parsePage(byId('dongyang_main'), fixture(byId('dongyang_main')).replace('/677/', '/678/')),
    /bad_detail_url/);
  assert.throws(() => parsePage(byId('gwangju_main'), fixture(byId('gwangju_main')).replace('gwangju_notice_no', 'other')),
    /bad_detail_url/);
});
