import assert from 'node:assert/strict';
import test from 'node:test';
import { protectSchoolRequests as protectRequests } from '../src/fetch.js';

const protectSchoolRequests = (fetcher, wait) => protectRequests(fetcher, wait, Infinity, { respectRobots: true });

const html = (title, message = '') => '<html><head><title>' + title +
  '</title></head><body>' + message + '</body></html>';
const page = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });
const redirect = (location) => new Response(null, { status: 302, headers: { location } });
const origin = (name) => 'https://www.' + name + '.ac.kr';
const wait = async () => {};

const missing = [
  ['dnue', '/resources/Error/404.html', '대구교육대학교 Service Error', '요청하신 페이지를 찾을 수 없습니다.'],
  ['daedong', '/resources/Error/404.html', '안내페이지', '요청하신 페이지를 찾을 수 없습니다.'],
  ['bu', '/error.html', null, null],
  ['bscu', '/error.html', null, null],
  ['snjc', '/error.php', '페이지를 찾을 수 없습니다 - 서울여자간호대학교', ''],
  ['songho', '/error404.jsp', '', '페이지의 주소가 변경 혹은 삭제되어 요청하신 페이지를 찾을 수 없습니다.'],
  ['shinsung', '/error/notfound.htm', '신성대학교', '페이지 삭제 또는 주소 변경으로 페이지를 찾을 수 없습니다.'],
  ['kw', '/robots.txt', 'HTTP 404 요청하신 페이지가 존재하지 않습니다.', ''],
  ['sungkyul', '/robots.txt', 'Alert (404)', 'I can not find the page you want...'],
  ['hknu', '/robots.txt', 'Alert', '원하시는 페이지를 찾을 수가 없습니다.'],
  ['jeju', '/robots.txt', '불편을 드려 죄송합니다.', '페이지가 존재하지 않습니다...'],
];

for (const [name, path, title, marker] of missing) {
  test('reviewed missing policy: ' + name, async () => {
    const base = origin(name), calls = [], delays = [];
    const safe = protectSchoolRequests(async (url, options) => {
      calls.push([url, options.headers?.Accept]);
      assert.equal(options.redirect, 'manual');
      if (url === base + '/robots.txt' && path !== '/robots.txt') return redirect(base + path);
      if (url === base + path) {
        if (name === 'shinsung' && options.headers.Accept === 'text/plain') return page('406 Not Acceptable', 406);
        return title === null ? page('Not Found', 404) : page(html(title, marker));
      }
      return new Response('list');
    }, async (ms) => delays.push(ms));
    assert.equal(await (await safe(base + '/board', {})).text(), 'list');
    const expected = [[base + '/robots.txt', 'text/plain']];
    if (path !== '/robots.txt') expected.push([base + path, 'text/plain']);
    if (name === 'shinsung') expected.push([base + path, '*/*']);
    expected.push([base + '/board', undefined]);
    assert.deepEqual(calls, expected);
    assert.equal(delays.length, expected.length - 1);
    assert.ok(delays.every((ms) => ms > 0 && ms <= 1000));
  });
}

test('a 406 on the original robots path retries exactly once with wildcard Accept', async () => {
  const base = 'https://example.ac.kr', calls = [], delays = [];
  const safe = protectSchoolRequests(async (url, opts) => {
    calls.push([url, opts.headers?.Accept]);
    if (calls.length === 1) return page('Not Acceptable', 406);
    if (calls.length === 2) return new Response('User-agent: *\nDisallow: /private\nAllow: /public');
    return new Response('list');
  }, async (ms) => delays.push(ms));
  await assert.rejects(safe(base + '/private', {}), /robots_disallowed/);
  await safe(base + '/public', {});
  assert.deepEqual(calls, [[base + '/robots.txt', 'text/plain'], [base + '/robots.txt', '*/*'], [base + '/public', undefined]]);
  assert.equal(delays.length, 2);
});

test('a repeated 406 or a blocked 406 never grants access', async () => {
  for (const [body, expectedCalls] of [['Not Acceptable', 2], ['Access denied', 1],
    ['User-agent: *\nDisallow: /', 1]]) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => { calls++; return page(body, 406); }, wait);
    await assert.rejects(safe(origin('kw') + '/board', {}), /robots_unavailable/);
    assert.equal(calls, expectedCalls);
  }
});

test('401, 403, 429, 451 and every tested 5xx never retry or authorize reviewed origins', async () => {
  for (const status of [401, 403, 429, 451, 500, 501, 502, 503, 504, 599]) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => {
      calls++;
      return page(html('HTTP 404 요청하신 페이지가 존재하지 않습니다.'), status);
    }, wait);
    await assert.rejects(safe(origin('kw') + '/board', {}), status === 429 ? /rate_limited/ : /robots_unavailable/);
    assert.equal(calls, 1);
  }
});

test('real robots rules on reviewed origins take precedence, including login paths and delay', async () => {
  for (const [name, path] of missing) {
    const base = origin(name), calls = [], delays = [];
    const safe = protectSchoolRequests(async (url) => {
      calls.push(url);
      if (url === base + '/robots.txt' && path !== '/robots.txt') return redirect(path);
      if (url === base + path) return page('User-agent: *\nDisallow: /login\nDisallow: /private\nAllow: /public\nCrawl-delay: 2');
      return new Response('list');
    }, async (ms) => delays.push(ms));
    await assert.rejects(safe(base + '/login', {}), /robots_disallowed/);
    await assert.rejects(safe(base + '/private', {}), /robots_disallowed/);
    await safe(base + '/public', {});
    assert.ok(delays.at(-1) > 1000 && delays.at(-1) <= 2000);
    assert.equal(calls.at(-1), base + '/public');
  }
});

test('real rules on a direct 404 are enforced and malformed directives cannot become allow-all', async () => {
  for (const [body, reason] of [['User-agent: *\nDisallow: /', /robots_disallowed/],
    ['Disallow: /', /robots_unavailable/], ['<html><pre>User-agent: *\nDisallow: /</pre></html>', /robots_unavailable/]]) {
    const safe = protectSchoolRequests(async () => page(body, 404), wait);
    await assert.rejects(safe(origin('kw') + '/board', {}), reason);
  }
});

test('successful explicit robots policy ignores explanatory comments but enforces all rules', async () => {
  for (const type of ['text/plain', 'text/html']) {
    const base = origin('example'), calls = [], delays = [];
    const safe = protectSchoolRequests(async (url) => {
      calls.push(url);
      if (url.endsWith('/robots.txt')) return new Response('# AI 봇 차단\n# WAF 로그인 안내\nUser-agent: *\nDisallow: /private # 접근 제한\nAllow: /public\nCrawl-delay: 2', {headers: {'content-type': type}});
      return new Response('list');
    }, async ms => delays.push(ms));
    await assert.rejects(safe(base + '/private', {}), /robots_disallowed/);
    assert.equal(await (await safe(base + '/public', {})).text(), 'list');
    assert.deepEqual(calls, [base + '/robots.txt', base + '/public']);
    assert.ok(delays[0] > 1000);
  }
});

test('non-policy and HTML bodies cannot hide security markers in hash comments', async () => {
  for (const body of ['# AI 봇 차단', '# WAF\nUser-agent: *\nAllow: /\nnot a rule',
    html('HTTP 404 요청하신 페이지가 존재하지 않습니다.', '# 차단'),
    '<html>\n# WAF\nUser-agent: *\nAllow: /\n</html>']) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => { calls++; return page(body); }, wait);
    await assert.rejects(safe(origin('kw') + '/board', {}), /robots_unavailable/);
    assert.equal(calls, 1);
  }
});

test('direct HTTP 404/410 tolerates only same-origin ordinary login links', async () => {
  const base = origin('example');
  const nav = '<nav><a href="/bbs/login.php">로그인</a><a class="link" href="' + base + '/login">Login</a></nav>';
  for (const status of [404, 410]) {
    const calls = [];
    const safe = protectSchoolRequests(async url => {
      calls.push(url);
      return calls.length === 1 ? page(html('Not Found', nav), status) : new Response('list');
    }, wait);
    assert.equal(await (await safe(base + '/board', {})).text(), 'list');
    assert.deepEqual(calls, [base + '/robots.txt', base + '/board']);
    for (const marker of ['WAF', 'firewall', 'forbidden', 'access denied', '보안 정책', '접근 제한', '방화벽', '차단', 'captcha', 'netfunnel', 'SSO', '로그인 필요', 'login required', '<form action="/bbs/login.php"></form>', '<a href="https://evil.invalid/login">로그인</a>', '<a href="/bbs/login.php">로그인</a>', '<a href="/login" title="access denied">Login</a>', '<script>const wall = \'<a href="/login">Login</a>\';</script>', '<!--<a href="/login">Login</a>-->', 'User-agent: *\nDisallow: /']) {
      let count = 0;
      const blocked = protectSchoolRequests(async () => { count++; return page(html('Not Found', nav + '\n' + marker), status); }, wait);
      await assert.rejects(blocked(base + '/board', {}), /robots_unavailable/);
      assert.equal(count, 1);
    }
  }
  const reviewed = protectSchoolRequests(async () => page(html('HTTP 404 요청하신 페이지가 존재하지 않습니다.', '<a href="/bbs/login.php">로그인</a>')), wait);
  await assert.rejects(reviewed(origin('kw') + '/board', {}), /robots_unavailable/);
  const plaintext = protectSchoolRequests(async () => new Response('<a href="/login">Login</a>', {status:404,headers:{'content-type':'text/plain'}}), wait);
  await assert.rejects(plaintext(base + '/board', {}), /robots_unavailable/);
  const redirected = protectSchoolRequests(async url => url.endsWith('/robots.txt') ? redirect('/error.html') : page(html('Not Found', '<a href="/bbs/login.php">로그인</a>'), 404), wait);
  await assert.rejects(redirected(origin('bu') + '/board', {}), /robots_unavailable/);
});

test('wall keywords always take precedence over reviewed soft-404 markers and direct HTTP 404', async () => {
  for (const word of ['WAF', 'firewall', 'access-denied', 'forbidden', 'login', 'SSO', 'CAPTCHA',
    '보안 정책', '접근 제한', '차단', '로그인']) {
    for (const status of [200, 404]) {
      let calls = 0;
      const safe = protectSchoolRequests(async () => {
        calls++;
        return page(html('HTTP 404 요청하신 페이지가 존재하지 않습니다.', word), status);
      }, wait);
      await assert.rejects(safe(origin('kw') + '/board', {}), /robots_unavailable/);
      assert.equal(calls, 1);
    }
  }
});

test('reviewed homepage responses containing login links are still unavailable', async () => {
  for (const [name, title] of [['dgau', '대구예술대학교'], ['suwoncatholic', '수원가톨릭대학교']]) {
    const safe = protectSchoolRequests(async () => page(html(title, '<a href="/login">로그인</a>페이지를 찾을 수 없습니다.')), wait);
    await assert.rejects(safe(origin(name) + '/board', {}), /robots_unavailable/);
  }
});

test('exact error URL rules reject altered paths, origins, ports, credentials and second redirects', async () => {
  for (const location of ['/resources/Error/404.html?x=1', '/resources/Error/404.html#x',
    '/resources/error/404.html', '/resources/Error/403.html', 'https://dnue.ac.kr/resources/Error/404.html',
    'https://www.dnue.ac.kr:444/resources/Error/404.html', 'http://www.dnue.ac.kr/resources/Error/404.html',
    'https://user@www.dnue.ac.kr/resources/Error/404.html']) {
    let calls = 0;
    const safe = protectSchoolRequests(async () => { calls++; return redirect(location); }, wait);
    await assert.rejects(safe(origin('dnue') + '/board', {}), /robots_unavailable/);
    assert.equal(calls, 1);
  }
  let calls = 0;
  const safe = protectSchoolRequests(async () => {
    calls++;
    return redirect(calls === 1 ? '/resources/Error/404.html' : '/resources/robots.txt');
  }, wait);
  await assert.rejects(safe(origin('dnue') + '/board', {}), /robots_unavailable/);
  assert.equal(calls, 2);
});

test('a changed title, missing marker, non-HTML media type or unreviewed origin fails closed', async () => {
  const cases = [
    [origin('hknu'), page(html('Alert', 'wrong message'))],
    [origin('hknu'), page(html('Other', '원하시는 페이지를 찾을 수가 없습니다.'))],
    [origin('hknu'), new Response(html('Alert', '원하시는 페이지를 찾을 수가 없습니다.'), { headers: { 'content-type': 'text/plain' } })],
    ['https://hknu.ac.kr', page(html('Alert', '원하시는 페이지를 찾을 수가 없습니다.'))],
    ['https://www.hknu.ac.kr:444', page(html('Alert', '원하시는 페이지를 찾을 수가 없습니다.'))],
    ['https://unknown.ac.kr', page(html('Alert', '원하시는 페이지를 찾을 수가 없습니다.'))],
  ];
  for (const [base, response] of cases) {
    const safe = protectSchoolRequests(async () => response, wait);
    await assert.rejects(safe(base + '/board', {}), /robots_unavailable/);
  }
});
