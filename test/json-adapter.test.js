import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import sources from '../examples/embedded-sources.json' with { type: 'json' };
import { readInventory, validateCatalog, verifyFixtures } from '../src/catalog.js';
import { protectSchoolRequests, readSource } from '../src/fetch.js';

const jsonSources = sources.filter((source) => source.adapter === 'json');
const fixture = (source) => readFileSync(new URL('./fixtures/' + source.id + '.json', import.meta.url), 'utf8');
const wait = async () => {};

test('reviewed JSON descriptors require a browser board URL and have standalone fixtures', () => {
  const inventory = readInventory();
  assert.equal(validateCatalog(inventory, jsonSources).configured, 3);
  assert.deepEqual(verifyFixtures(jsonSources), { sources: 3, channels: 3, rows: 3 });
  for (const source of jsonSources) {
    const missing = { ...source };
    delete missing.board_url;
    assert.throws(() => validateCatalog(inventory, [missing]), /json_needs_html_board_url/);
    assert.throws(() => validateCatalog(inventory, [{ ...source, board_url: 'https://other.ac.kr/list' }]),
      /untrusted_url/);
  }
});

test('JSON transport accepts observed media types and uses the existing protected fetch path', async () => {
  for (const source of jsonSources) {
    const requests = [];
    const safe = protectSchoolRequests(async (url, options) => {
      requests.push(url);
      assert.equal(options.redirect, 'manual');
      if (new URL(url).pathname === '/robots.txt') return new Response(null, { status: 404 });
      assert.match(options.headers.Accept, /application\/json/);
      return new Response(fixture(source), {
        headers: { 'content-type': source.id === 'scu_academic' ? 'application/hal+json' : 'application/json; charset=utf-8' },
      });
    }, wait);
    assert.equal((await readSource(source, {}, safe, wait)).items.length, 1);
    assert.deepEqual(requests, [source.url]);
  }
});

test('JSON collection stops on robots exclusions, login HTML, files and redirects', async () => {
  const source = jsonSources.find((value) => value.id === 'scu_academic');
  const requested = [];
  const blocked = protectSchoolRequests(async (url) => {
    requested.push(url);
    return new Response('User-agent: *\nDisallow: /api/\n', { headers: { 'content-type': 'text/plain' } });
  }, wait, Infinity, { respectRobots: true });
  await assert.rejects(readSource(source, {}, blocked, wait), /robots_disallowed/);
  assert.deepEqual(requested, [new URL('/robots.txt', source.url).href]);
  for (const [response, reason] of [
    [new Response('<html>Sign in</html>', { headers: { 'content-type': 'text/html' } }), /unsupported_content_type/],
    [new Response(fixture(source), { headers: { 'content-type': 'text/plain' } }), /unsupported_content_type/],
    [new Response(fixture(source), { headers: { 'content-type': 'application/json', 'content-disposition': 'attachment' } }), /unsupported_content_type/],
    [new Response(null, { status: 302, headers: { location: 'https://other.ac.kr/' } }), /http_302/],
  ]) {
    let count = 0;
    await assert.rejects(readSource(source, {}, async () => { count++; return response; }, wait), reason);
    assert.equal(count, 1);
  }
});
