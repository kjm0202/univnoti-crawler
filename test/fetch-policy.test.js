import assert from 'node:assert/strict';
import test from 'node:test';
import { protectSchoolRequests as protectRequests, readSource, waitAtLeast } from '../src/fetch.js';

const protectSchoolRequests = (fetcher, wait) => protectRequests(fetcher, wait, Infinity, { respectRobots: true });

const origin = 'https://policy.ac.kr';
const userAgent = 'User-agent: *\r\n';
const wait = async () => {};

test('a recognized plaintext robots policy may have the school server HTML media type', async () => {
  const requests = [];
  const safe = protectSchoolRequests(async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, 'manual');
    return new URL(url).pathname === '/robots.txt'
      ? new Response(userAgent + 'Allow: /\r\n', {
        headers: { 'content-type': 'text/html;charset=ISO-8859-1' },
      })
      : new Response('public list');
  }, wait);
  assert.equal(await (await safe(origin + '/public/list', {})).text(), 'public list');
  assert.deepEqual(requests, [origin + '/robots.txt', origin + '/public/list']);
});

test('HTML-labeled plaintext still enforces exclusions, request intervals and one policy read', async () => {
  const requests = [], intervals = [];
  const safe = protectSchoolRequests(async (url) => {
    requests.push(url);
    return new URL(url).pathname === '/robots.txt'
      ? new Response('# Public board policy\nUser-agent: *\nDisallow: /private\nAllow: /public\nCrawl-delay: 2\n', {
        headers: { 'content-type': 'text/html' },
      })
      : new Response('public list');
  }, async (ms) => intervals.push(ms));
  await assert.rejects(safe(origin + '/private/list', {}), /robots_disallowed/);
  assert.equal(await (await safe(origin + '/public/list', {})).text(), 'public list');
  assert.deepEqual(requests, [origin + '/robots.txt', origin + '/public/list']);
  assert.ok(intervals[0] > 1000 && intervals[0] <= 2000);
});

test('HTML pages and ambiguous HTML-labeled bodies never authorize a list request', async () => {
  for (const body of [
    '',
    '# no policy directives',
    'User-agent: *',
    userAgent + 'Sitemap: https://policy.ac.kr/sitemap.xml',
    '<html><body><pre>' + userAgent + 'Allow: /</pre></body></html>',
    userAgent + 'Allow: /\nAn error occurred',
    userAgent + 'Allow: /\nUnexpected: directive',
    userAgent + 'Allow: /\naccess denied',
    userAgent + 'Allow: /\nCrawl-delay: 61',
  ]) {
    const requests = [];
    const safe = protectSchoolRequests(async (url) => {
      requests.push(url);
      return new Response(body, { headers: { 'content-type': 'text/html' } });
    }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), /robots_unavailable/);
    assert.deepEqual(requests, [origin + '/robots.txt']);
  }
});

test('the MIME compatibility path does not bypass status, rate-limit or attachment checks', async () => {
  for (const [options, expected] of [
    [{ headers: { 'content-type': 'application/json' } }, /robots_unavailable/],
    [{ headers: { 'content-type': 'text/html', 'content-disposition': 'attachment' } }, /robots_unavailable/],
    [{ status: 302, headers: { location: origin + '/other-policy' } }, /robots_unavailable/],
    [{ status: 403 }, /robots_unavailable/],
    [{ headers: { 'content-type': 'text/html', 'retry-after': '120' } }, /rate_limited/],
  ]) {
    const requests = [];
    const safe = protectSchoolRequests(async (url) => {
      requests.push(url);
      return new Response(userAgent + 'Allow: /', options);
    }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), expected);
    assert.deepEqual(requests, [origin + '/robots.txt']);
  }
});

test('a same-origin resources policy redirect applies exclusions and delays to the original origin', async () => {
  const requests = [], intervals = [];
  const safe = protectSchoolRequests(async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, 'manual');
    if (url === origin + '/robots.txt') return new Response('', { status: 302, headers: { location: '/resources/robots.txt' } });
    if (url === origin + '/resources/robots.txt') return new Response(userAgent + 'Allow: /public\nDisallow: /private\nCrawl-delay: 2\n');
    return new Response('public list');
  }, async (ms) => intervals.push(ms));
  await assert.rejects(safe(origin + '/private/list', {}), /robots_disallowed/);
  assert.equal(await (await safe(origin + '/public/list', {})).text(), 'public list');
  assert.deepEqual(requests, [origin + '/robots.txt', origin + '/resources/robots.txt', origin + '/public/list']);
  assert.ok(intervals.at(-1) > 1000 && intervals.at(-1) <= 2000);
});

test('policy redirects reject other authorities, downgrades, credentials, queries and non-policy paths', async () => {
  for (const location of [
    'https://other.ac.kr/robots.txt', 'http://policy.ac.kr/robots.txt',
    'http://other.ac.kr/resources/robots.txt', 'http://policy.ac.kr:8080/resources/robots.txt',
    'https://user:pass@policy.ac.kr/resources/robots.txt', '/resources/robots.txt?token=example',
    '/resources/robots.txt#policy', '/login', '/resources/Error/404.html', '/robots.txt',
  ]) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => { calls++; return new Response('', { status: 302, headers: { location } }); }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), /robots_unavailable/);
    assert.equal(calls, 1);
  }
});

test('a redirected policy must terminate in an explicit policy and retains rate-limit handling', async () => {
  for (const [body, options, expected] of [
    ['', { status: 404 }, /robots_unavailable/],
    ['', {}, /robots_unavailable/],
    [userAgent + 'Allow: /\nUnexpected: content', {}, /robots_unavailable/],
    ['<html>missing</html>', { headers: { 'content-type': 'text/html' } }, /robots_unavailable/],
    [userAgent + 'Allow: /', { headers: { 'retry-after': '120' } }, /rate_limited/],
  ]) {
    const requests = [];
    const safe = protectSchoolRequests(async (url) => {
      requests.push(url);
      return url === origin + '/robots.txt'
        ? new Response('', { status: 302, headers: { location: '/resources/robots.txt' } })
        : new Response(body, options);
    }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), expected);
    assert.deepEqual(requests, [origin + '/robots.txt', origin + '/resources/robots.txt']);
  }
});

test('policy redirect chains have a five-hop limit and reject cycles', async () => {
  for (const cycle of [false, true]) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => {
      calls++;
      return new Response('', { status: 302, headers: { location: cycle && calls > 1 ? '/robots.txt' : `/hop${calls}/robots.txt` } });
    }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), /robots_unavailable/);
    assert.equal(calls, cycle ? 2 : 6);
  }
});

test('legacy bytes confined to robots comments do not change ASCII allow, deny or delay rules', async () => {
  const comment = Buffer.from([0x23, 0x20, 0xc7, 0xd1, 0xb1, 0xdb, 0x0a]);
  for (const [rules, expected] of [
    ['User-agent: *\nDisallow:\nUser-agent: ExampleBot\nDisallow: /\nCrawl-delay: 2\n', 'allowed'],
    ['User-agent: AllowedBot\nAllow: /\nUser-agent: *\nDisallow: /\n', 'denied'],
  ]) {
    const requests = [], intervals = [];
    const safe = protectSchoolRequests(async (url) => {
      requests.push(url);
      return url.endsWith('/robots.txt')
        ? new Response(Buffer.concat([comment, Buffer.from(rules)]), { headers: { 'content-type': 'text/plain' } })
        : new Response('public list');
    }, async (ms) => intervals.push(ms));
    if (expected === 'allowed') {
      assert.equal(await (await safe(origin + '/public/list', {})).text(), 'public list');
      assert.ok(intervals.at(-1) > 1000 && intervals.at(-1) <= 2000);
    } else {
      await assert.rejects(safe(origin + '/public/list', {}), /robots_disallowed/);
      assert.deepEqual(requests, [origin + '/robots.txt']);
    }
  }
});

test('non-UTF8 bytes in a rule and ambiguous legacy pages remain unavailable', async () => {
  for (const body of [
    Buffer.concat([Buffer.from(userAgent + 'Disallow: /'), Buffer.from([0xc7, 0xd1])]),
    Buffer.concat([Buffer.from('# '), Buffer.from([0xc7, 0xd1]), Buffer.from('\n')]),
    Buffer.concat([Buffer.from(userAgent + 'Allow: /\nUnknown: '), Buffer.from([0xc7, 0xd1])]),
  ]) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => { calls++; return new Response(body, { headers: { 'content-type': 'text/plain' } }); }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), /bad_encoding/);
    assert.equal(calls, 1);
  }
});

test('standalone comment markers around a text/plain policy preserve all deny and delay rules', async () => {
  for (const policy of [
    '<!--\r\n# explanatory comment\r\nUser-agent: *\r\nDisallow: /private\r\nAllow: /public\r\nCrawl-delay: 3\r\n-->\r\n',
    'User-agent: *\n<!--\nDisallow: /private\nCrawl-delay: 3\n-->\nAllow: /public\nDisallow: /admin\n',
  ]) {
    const calls = [], intervals = [];
    const safe = protectSchoolRequests(async url => {
      calls.push(url);
      return url.endsWith('/robots.txt')
        ? new Response(policy, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
        : new Response('public list');
    }, async ms => intervals.push(ms));
    await assert.rejects(safe(origin + '/private/list', {}), /robots_disallowed/);
    assert.equal(await (await safe(origin + '/public/list', {})).text(), 'public list');
    assert.deepEqual(calls, [origin + '/robots.txt', origin + '/public/list']);
    assert.ok(intervals.at(-1) > 2000 && intervals.at(-1) <= 3000);
  }
});

test('wrappers never turn empty, malformed or actual HTML pages into a policy', async () => {
  for (const [body, type] of [
    ['<!--\n\n-->', 'text/plain'],
    ['<!--\nUser-agent: *\n-->', 'text/plain'],
    ['<!--\nUser-agent: *\nAllow: /\nUnexpected: line\n-->', 'text/plain'],
    ['<!--\nUser-agent: *\nAllow: /\n<div>error</div>\n-->', 'text/plain'],
    ['<html><!--\nUser-agent: *\nAllow: /\n--></html>', 'text/plain'],
    ['<!--\nUser-agent: *\nAllow: /\n-->', 'text/html'],
    ['<!--\nUser-agent: *\nAllow: /\nCrawl-delay: 86400\n-->', 'text/plain'],
    ['User-agent: *\n-->\nAllow: /\n<!--', 'text/plain'],
    ['User-agent: *\n<!--\n<!--\nAllow: /\n-->\n-->', 'text/plain'],
  ]) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => {
      calls++;
      return new Response(body, { headers: { 'content-type': type } });
    }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), /robots_unavailable/);
    assert.equal(calls, 1);
  }
});

test('an observed same-host HTTP policy Location is requested only over verified HTTPS', async () => {
  const calls = [];
  const safe = protectSchoolRequests(async url => {
    calls.push(url);
    assert.ok(url.startsWith('https://'), 'a policy compatibility path must never request HTTP');
    if (url === origin + '/robots.txt') return new Response('', { status: 302,
      headers: { location: 'http://policy.ac.kr/resources/robots.txt' } });
    if (url === origin + '/resources/robots.txt') return new Response(userAgent + 'Disallow: /private\nAllow: /public',
      { headers: { 'content-type': 'text/plain' } });
    return new Response('public list');
  }, wait);
  await assert.rejects(safe(origin + '/private/list', {}), /robots_disallowed/);
  assert.equal(await (await safe(origin + '/public/list', {})).text(), 'public list');
  assert.deepEqual(calls, [origin + '/robots.txt', origin + '/resources/robots.txt', origin + '/public/list']);
});

test('HTTPS normalization of an HTTP policy Location still requires an explicit final policy', async () => {
  for (const [body, options] of [
    ['', { status: 404 }], ['', { headers: { 'content-type': 'text/plain' } }],
    ['<html>missing</html>', { headers: { 'content-type': 'text/html' } }],
    [userAgent + 'Allow: /\nUnknown: value', { headers: { 'content-type': 'text/plain' } }],
  ]) {
    const calls = [];
    const safe = protectSchoolRequests(async url => {
      calls.push(url);
      return url === origin + '/robots.txt' ? new Response('', { status: 302,
        headers: { location: 'http://policy.ac.kr/resources/robots.txt' } }) : new Response(body, options);
    }, wait);
    await assert.rejects(safe(origin + '/public/list', {}), /robots_unavailable/);
    assert.deepEqual(calls, [origin + '/robots.txt', origin + '/resources/robots.txt']);
  }
});

test('an early wakeup waits for the remaining interval before dispatch', async () => {
  const waits = [];
  let clock = 0;
  await waitAtLeast(1000, async ms => {
    waits.push(ms);
    clock += waits.length === 1 ? ms - 1 : ms;
  }, () => clock);
  assert.deepEqual(waits, [1000, 1]);
  assert.equal(clock, 1000);
});

test('default protection skips robots entirely and spaces concurrent same-origin requests by at least one second', async () => {
  const calls = [];
  const safe = protectRequests(async (url, options) => {
    calls.push({ url, at: Date.now() });
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal instanceof AbortSignal);
    assert.notEqual(new URL(url).pathname, '/robots.txt');
    return new Response('public list');
  });
  await Promise.all([safe(origin + '/first', {}), safe(origin + '/second', {}), safe('https://other.ac.kr/list', {})]);
  const same = calls.filter(call => call.url.startsWith(origin));
  assert.deepEqual(same.map(call => call.url), [origin + '/first', origin + '/second']);
  assert.ok(same[1].at - same[0].at >= 1000);
  assert.equal(calls.length, 3);
});

test('default policy respects the collection budget before a second same-origin request', async () => {
  const calls = [];
  const safe = protectRequests(async url => { calls.push(url); return new Response('public list'); },
    async () => assert.fail('request cannot fit in collection budget'), Date.now() + 500);
  await safe(origin + '/first', {});
  await assert.rejects(safe(origin + '/second', {}), /collection_budget_exhausted/);
  assert.deepEqual(calls, [origin + '/first']);
});

const publicSource = { id: 'fixture', university_id: '합성대학교', label: '공지',
  url: origin + '/list', adapter: 'html', allowed_hosts: ['policy.ac.kr'],
  channels: [{ id: 'fixture', label: '공지', category: '일반' }] };
const publicList = '<table><thead><tr><th>제목</th><th>게시일</th></tr></thead><tbody>' +
  '<tr><td><a href="/article/101">합성 공지</a></td><td>2026-12-14</td></tr></tbody></table>';

test('default list collection ignores all standard indexing directives but preserves explicit UnivNoti opt-out', async () => {
  for (const directive of ['noindex', 'nofollow', 'none']) {
    const requests = [];
    const safe = protectRequests(async url => {
      requests.push(url);
      return new Response('<meta name="robots" content="' + directive + '">' + publicList,
        { headers: { 'content-type': 'text/html', 'x-robots-tag': directive } });
    }, wait);
    assert.equal((await readSource(publicSource, {}, safe, wait)).items.length, 1);
    assert.deepEqual(requests, [publicSource.url]);
  }
  await assert.rejects(readSource(publicSource, {}, protectRequests(async () =>
    new Response('<meta name="UnivNoti" content="noindex">' + publicList), wait), wait), /blocked/);
});

test('default list collection still rejects access denials, WAF, rate limits, attachments and redirects', async () => {
  for (const [makeResponse, reason] of [
    ...[401, 403, 451].map(status => [() => new Response('', { status }), /blocked/]),
    [() => new Response('contrary to the Web firewall' + publicList), /blocked/],
    [() => new Response('', { status: 429 }), /rate_limited/],
    [() => new Response(publicList, { headers: { 'retry-after': '120' } }), /rate_limited/],
    [() => new Response(publicList, { headers: { 'content-disposition': 'attachment' } }), /unsupported_content_type/],
    [() => new Response(publicList, { headers: { 'content-type': 'application/pdf' } }), /unsupported_content_type/],
    [() => new Response(null, { status: 302, headers: { location: 'https://other.ac.kr/list' } }), /http_302/],
  ]) {
    const requests = [];
    const safe = protectRequests(async url => { requests.push(url); return makeResponse(); }, wait);
    await assert.rejects(readSource(publicSource, {}, safe, wait), reason);
    assert.deepEqual(requests, [publicSource.url]);
  }
});
