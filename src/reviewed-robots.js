import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';

// Exact origins and error targets verified in round4-probe/robots-a-report
// and robots-b-report. No wildcard host, port, path, or generic soft-404 rule.
// The two homepage-like bodies have pinned hashes rather than broad title
// matches. The access-wall guard still takes precedence over every entry.
const rules = new Map([
  ['https://www.dnue.ac.kr', { path: '/resources/Error/404.html', status: 200,
    title: '대구교육대학교 Service Error', marker: '요청하신 페이지를 찾을 수 없습니다.' }],
  ['https://www.daedong.ac.kr', { path: '/resources/Error/404.html', status: 200,
    title: '안내페이지', marker: '요청하신 페이지를 찾을 수 없습니다.' }],
  ['https://www.bu.ac.kr', { path: '/error.html', status: 404 }],
  ['https://www.bscu.ac.kr', { path: '/error.html', status: 404 }],
  ['https://www.snjc.ac.kr', { path: '/error.php', status: 200,
    title: '페이지를 찾을 수 없습니다 - 서울여자간호대학교' }],
  ['https://www.songho.ac.kr', { path: '/error404.jsp', status: 200,
    title: '', marker: '페이지의 주소가 변경 혹은 삭제되어 요청하신 페이지를 찾을 수 없습니다.' }],
  ['https://www.shinsung.ac.kr', { path: '/error/notfound.htm', status: 200,
    title: '신성대학교', marker: '페이지 삭제 또는 주소 변경으로 페이지를 찾을 수 없습니다.' }],
  ['https://www.kw.ac.kr', { path: '/robots.txt', status: 200,
    title: 'HTTP 404 요청하신 페이지가 존재하지 않습니다.' }],
  ['https://www.sungkyul.ac.kr', { path: '/robots.txt', status: 200,
    title: 'Alert (404)', marker: 'I can not find the page you want...' }],
  ['https://www.hknu.ac.kr', { path: '/robots.txt', status: 200,
    title: 'Alert', marker: '원하시는 페이지를 찾을 수가 없습니다.' }],
  ['https://www.dgau.ac.kr', { path: '/robots.txt', status: 200,
    title: '대구예술대학교', marker: '페이지를 찾을 수 없습니다.',
    sha256: 'd4d3dca1b456bffc8f57784ec99d60aa998196a78ab1890a831d32894b87ba39' }],
  ['https://www.jeju.ac.kr', { path: '/robots.txt', status: 200,
    title: '불편을 드려 죄송합니다.', marker: '페이지가 존재하지 않습니다...' }],
  ['https://www.suwoncatholic.ac.kr', { path: '/robots.txt', status: 200,
    title: '수원가톨릭대학교',
    sha256: '869865861b2690172b1810d91e50fba300f33c7d1f6b0ebe2b0b2109d86b2fff' }],
]);

export const hasRobotsDirective = (body) =>
  /(?:^|[\r\n>])[\t ]*(?:user-agent|allow|disallow)[\t ]*:/i.test(body);

// Raw markup is checked too: an access wall can appear in a script, meta tag,
// form or response title. In particular, login links in a reviewed homepage
// are NOT an exemption from the explicitly requested fail-closed rule.
const securityBlocked = /\b(?:waf|firewall|forbidden|sso|captcha|netfunnel|unauthorized)\b|access[\s_-]*(?:denied|restricted)|request[\s_-]*(?:blocked|rejected)|security[\s_-]*policy|보안\s*정책|접근\s*(?:제한|금지|거부)|접속\s*(?:제한|금지|거부)|차단|방화벽|비정상\s*접근/i;
const loginBlocked = /\blogin\b|로그인/i;
export const hasBlockedRobotsContent = (body) => securityBlocked.test(body) || loginBlocked.test(body);

// A direct HTTP 404/410 may use the institution's normal navigation template.
// Exempt only a plain login anchor pointing to the same HTTPS origin, never
// security markers, forms, scripts, redirects, or login text elsewhere.
export function hasBlockedDirectMissingRobotsContent(body, origin) {
  // Security terms are always checked against the complete original body.
  if (securityBlocked.test(body)) return true;
  const navigation = 'nav,header,[role="navigation"],[role="banner"],#hd,#sideMenu,#tnb,.mb_tnb,.navbar';
  const actual = [...parseHTML(body).document.querySelectorAll('a[href]')];
  const withoutNavbarLogin = body.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<a\b[^<>]*>\s*(?:login|로그인)\s*<\/a\s*>/gi, (anchor) => {
    if (!/^<a\b/i.test(anchor)) return anchor;
    // Match real DOM anchors only. A standalone login link in the page body
    // (or a string that merely resembles a link) remains fail-closed.
    const markup = parseHTML(anchor).document.querySelector('a')?.outerHTML;
    const nodes = actual.filter(node => node.outerHTML === markup);
    if (!nodes.length || nodes.some(node => !node.closest(navigation))) return anchor;
    const hrefs = [...anchor.matchAll(/\s+href\s*=\s*(["'])([^"']+)\1/gi)];
    if (hrefs.length !== 1) return anchor;
    let url;
    try { url = new URL(hrefs[0][2], origin); } catch { return anchor; }
    if (url.origin !== origin || url.username || url.password || url.search || url.hash ||
        !/^\/(?:bbs\/)?login(?:\.php)?\/?$/i.test(url.pathname)) return anchor;
    // Keep every other attribute/marker in the raw body for the strict guard.
    return anchor.replace(hrefs[0][0], ' href=""').replace(/>\s*(?:login|로그인)\s*<\/a\s*>$/i, '></a>');
  });
  return loginBlocked.test(withoutNavbarLogin);
}

export function isReviewedErrorRedirect(origin, next) {
  const rule = rules.get(origin);
  return !!rule && rule.path !== '/robots.txt' && next.href === origin + rule.path;
}

export function isReviewedMissingRobots(origin, current, status, mediaType, body) {
  const rule = rules.get(origin);
  if (!rule || current !== origin + rule.path || status !== rule.status ||
      hasRobotsDirective(body) || hasBlockedRobotsContent(body)) return false;
  if (status === 404) return true;
  if (mediaType !== 'text/html' || !/<html(?:\s|>)/i.test(body)) return false;
  if (rule.sha256 && createHash('sha256').update(body).digest('hex') !== rule.sha256) return false;
  const document = parseHTML(body).document;
  const titles = document.querySelectorAll('title');
  if (titles.length !== 1 || titles[0].textContent.trim() !== rule.title) return false;
  return !rule.marker || (document.querySelector('body')?.textContent ?? '')
    .replace(/\s+/g, ' ').includes(rule.marker);
}
