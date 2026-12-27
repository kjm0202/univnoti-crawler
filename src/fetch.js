import { setTimeout as delay } from 'node:timers/promises';
import robotsParser from 'robots-parser';
import { mergeNotices, parsePage, publicationDate, schoolURL, SourceError } from './parser.js';
import { cheongjuLists, cheongjuTab } from './cheongju.js';
import { sourceRequestOptions } from './source-request.js';
import { isRound6B5JsonSource } from './round6-b5-layouts.js';
import { isReviewedFormJsonSource } from './form-layouts.js';
import { completeMetadata, metadataContext } from './detail-metadata.js';
import { hasBlockedRobotsContent, hasBlockedDirectMissingRobotsContent, hasRobotsDirective, isReviewedErrorRedirect, isReviewedMissingRobots } from './reviewed-robots.js';

const maxBytes = 2_000_000;
// The YSU campus board can take more than twelve seconds to return headers.
const timeoutFor = url => new URL(url).hostname === 'www.ysu.ac.kr' ? 25_000 : 12_000;
const agent = 'UnivNoti';
const userAgent = agent + '/1.0 (university notice list reader)';

async function readBytes(response, limit) {
  // Limit decompressed input even if the server omits or misstates Content-Length.
  if (!response.body) return Buffer.alloc(0);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > limit) throw new SourceError('too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function decodeBytes(response, data) {
  const header = response.headers.get('content-type') ?? '';
  const charset = /charset\s*=\s*["']?(euc-kr|ks_c_5601-1987|cp949)/i;
  const encoding = charset.test(header) || charset.test(data.toString('ascii', 0, 1024)) ? 'euc-kr' : 'utf-8';
  try {
    return { body: new TextDecoder(encoding, { fatal: true }).decode(data), bytes: data.length };
  } catch {
    throw new SourceError('bad_encoding');
  }
}

export async function decodeBody(response, limit = maxBytes) {
  return decodeBytes(response, await readBytes(response, limit));
}

function explicitPolicy(directives) {
  return /^[\t ]*user-agent[\t ]*:/im.test(directives) &&
    /^[\t ]*(?:allow|disallow)[\t ]*:/im.test(directives) &&
    directives.split(/\r\n?|\n/).every((line) => !line.trim() ||
      /^[\t ]*(?:user-agent|allow|disallow|crawl-delay|request-rate|sitemap|host)[\t ]*:[^\r\n]*$/i.test(line));
}

function normalizePlainPolicyMarkers(body, mediaType) {
  if (mediaType !== 'text/plain') return body;
  // One legacy server places a pair of standalone HTML comment markers around
  // part of its plaintext rules. Keep every rule both inside and outside them;
  // HTML markers have no comment semantics in a robots text document.
  const lines = body.split(/\r\n?|\n/);
  const starts = [], ends = [];
  lines.forEach((line, index) => {
    if (/^[\t ]*<!--[\t ]*$/.test(line)) starts.push(index);
    if (/^[\t ]*-->[\t ]*$/.test(line)) ends.push(index);
  });
  if (starts.length !== 1 || ends.length !== 1 || starts[0] >= ends[0]) return body;
  const unwrapped = lines.filter((_, index) => index !== starts[0] && index !== ends[0]).join('\n');
  const directives = unwrapped.replace(/#.*$/gm, '').trim();
  return explicitPolicy(directives) && !/[<>]/.test(directives) ? unwrapped : body;
}

async function decodePolicy(response) {
  const data = await readBytes(response, 524_288);
  try { return decodeBytes(response, data).body; } catch (error) {
    if (!(error instanceof SourceError) || error.message !== 'bad_encoding') throw error;
    // A few older servers encode only their explanatory comments in a legacy
    // charset. Comments have no policy meaning. Never guess the encoding of a
    // rule: all remaining bytes must be ASCII and form an explicit known policy.
    const directives = data.toString('latin1').replace(/#.*$/gm, '').trim();
    if (!/^[\x00-\x7f]*$/.test(directives) || !explicitPolicy(directives)) throw error;
    return directives;
  }
}

function validator(value) {
  // Persist only bounded, legal HTTP validator values.
  return value && /^[\x20-\x7e]{1,256}$/.test(value) ? value : null;
}

// A timer may wake just before its requested wall-clock deadline.
export async function waitAtLeast(ms, sleep = delay, now = Date.now) {
  const deadline = now() + ms;
  for (let remaining = ms; remaining > 0; remaining = deadline - now()) {
    await sleep(remaining);
  }
}

export function protectSchoolRequests(fetcher, wait = waitAtLeast, until = Infinity, { respectRobots = false } = {}) {
  const hosts = new Map();

  function request(url, host, options) {
    // Serialize dispatch per origin even if callers invoke the wrapper concurrently.
    const next = host.pending.then(() => requestNow(url, host, options));
    host.pending = next.then(() => undefined, () => undefined);
    return next;
  }

  async function requestNow(url, host, options) {
    const gap = host.interval - (Date.now() - host.lastRequest);
    if (Date.now() + Math.max(0, gap) >= until) throw new SourceError('collection_budget_exhausted');
    if (gap > 0) await wait(gap);
    const remaining = until - Date.now();
    if (remaining <= 0) throw new SourceError('collection_budget_exhausted');
    try {
      let response;
      try {
        response = fetcher(url, {
          ...options,
          redirect: 'manual',
          signal: AbortSignal.timeout(Math.min(timeoutFor(url), remaining)),
        });
      } finally {
        // Start the interval after dispatch, including synchronous failures.
        host.lastRequest = Date.now();
      }
      return await response;
    } catch (error) {
      if (Date.now() >= until) throw new SourceError('collection_budget_exhausted');
      throw error;
    }
  }

  async function readRobots(origin, host) {
    const url = origin + '/robots.txt';
    let current = url, response, accept = 'text/plain', retried = false, reviewedError = false, hop = 0;
    const visited = new Set([url]);
    for (;;) {
      response = await request(current, host, { headers: { 'User-Agent': userAgent, Accept: accept } });
      if (response.status === 429 || response.headers.has('retry-after')) {
        await response.body?.cancel();
        throw new SourceError('rate_limited');
      }
      if ([401, 403, 451].includes(response.status) || response.status >= 500 ||
          /^\s*attachment\b/i.test(response.headers.get('content-disposition') ?? '')) {
        await response.body?.cancel();
        throw new SourceError('robots_unavailable');
      }
      if (response.status === 406 && !retried) {
        const body = await decodePolicy(response);
        if (hasBlockedRobotsContent(body) || hasRobotsDirective(body)) throw new SourceError('robots_unavailable');
        // One negotiation retry only, through the same host-delay guard.
        retried = true;
        accept = '*/*';
        continue;
      }
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get('location');
      const redirectBody = await decodePolicy(response);
      if (reviewedError || hasBlockedRobotsContent(redirectBody) || hasRobotsDirective(redirectBody)) {
        throw new SourceError('robots_unavailable');
      }
      let next;
      try { next = new URL(location, current); } catch { throw new SourceError('robots_unavailable'); }
      const exactError = current === url && isReviewedErrorRedirect(origin, next);
      // Some TLS-terminating school proxies emit an HTTP Location for their
      // policy. Request only the identical path over verified HTTPS, never HTTP.
      if (next.protocol === 'http:' && next.hostname === new URL(origin).hostname && !next.port) {
        next.protocol = 'https:';
      }
      // Several university CMSs serve the policy from /resources/robots.txt.
      // Follow only an explicit policy path on the original HTTPS origin. An
      // Reviewed error endpoints are the only exceptions, and must terminate
      // in the matching missing-policy response. No login or unrelated host.
      if (!location || hop >= 5 || next.protocol !== 'https:' || next.origin !== origin ||
          next.username || next.password || next.search || next.hash ||
          (!next.pathname.endsWith('/robots.txt') && !exactError) || visited.has(next.href)) {
        throw new SourceError('robots_unavailable');
      }
      reviewedError = exactError;
      current = next.href;
      visited.add(current);
      hop++;
    }
    const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    const mislabeledHtml = mediaType === 'text/html';
    const directMissing = current === url && [404, 410].includes(response.status);
    if ((response.status !== 200 && !directMissing && !(reviewedError && response.status === 404)) ||
        (mediaType && mediaType !== 'text/plain' && !mislabeledHtml && !directMissing)) {
      await response.body?.cancel();
      throw new SourceError('robots_unavailable');
    }
    const body = normalizePlainPolicyMarkers(await decodePolicy(response), mediaType);
    const directives = body.replace(/#.*$/gm, '').trim();
    const hasDirectives = hasRobotsDirective(directives);
    // Real policy directives (including paths such as Disallow: /login) are
    // policy, not an access wall. Only exclude recognized rule lines when
    // checking for wall keywords; HTML and all non-policy text stay guarded.
    const explicit = explicitPolicy(directives) && !/[<>]/.test(directives);
    // RFC 9309 comments are non-normative, but only exempt them in a
    // successful explicit policy; arbitrary error/HTML bodies stay guarded.
    const policyText = response.status === 200 && explicit ? body.replace(/#.*$/gm, '') : body;
    const nonRuleText = hasDirectives && !/[<>]/.test(directives)
      ? policyText.replace(/^[\t ]*(?:user-agent|allow|disallow|crawl-delay|request-rate|sitemap|host)[\t ]*:[^\r\n]*$/gim, '')
      : body;
    if (directMissing && mislabeledHtml && !hasDirectives
      ? hasBlockedDirectMissingRobotsContent(body, origin)
      : hasBlockedRobotsContent(nonRuleText)) throw new SourceError('robots_unavailable');
    if (!hasDirectives) {
      if (directMissing || isReviewedMissingRobots(origin, current, response.status, mediaType, body)) {
        return robotsParser(url, '');
      }
      if (reviewedError) throw new SourceError('robots_unavailable');
    } else if (response.status !== 200 && !explicitPolicy(directives)) {
      // A genuine policy in a 404 response must never be interpreted as absent.
      throw new SourceError('robots_unavailable');
    }
    if (/[<>]|access denied|firewall|forbidden|접근이? 차단되었습니다/i.test(directives) ||
        (directives && !/^[\t ]*user-agent[\t ]*:/im.test(directives))) {
      throw new SourceError('robots_unavailable');
    }
    // Some school servers label a plaintext robots file as HTML. Accept that
    // mismatch only for an explicit policy made entirely of known directives.
    // Empty responses and HTML/error pages must never become an allow-all policy.
    if ((mislabeledHtml || current !== url) && !explicitPolicy(directives)) {
      throw new SourceError('robots_unavailable');
    }
    // Use the longest declared interval when groups or non-standard rate directives disagree.
    for (const match of directives.matchAll(/^[\t ]*(crawl-delay|request-rate)[\t ]*:([^\r\n]*)$/gim)) {
      const value = match[2].trim();
      const rate = /^([1-9]\d*)\s*\/\s*([1-9]\d*)$/.exec(value);
      const seconds = match[1].toLowerCase() === 'crawl-delay'
        ? (/^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN)
        : (rate ? Number(rate[2]) / Number(rate[1]) : NaN);
      if (!Number.isFinite(seconds) || seconds > 60) throw new SourceError('robots_unavailable');
      host.interval = Math.max(host.interval, Math.ceil(seconds * 1000));
    }
    return robotsParser(url, body);
  }

  return async (url, options) => {
    const { origin } = new URL(url);
    if (!hosts.has(origin)) {
      const host = { interval: 1000, lastRequest: -Infinity, pending: Promise.resolve() };
      if (respectRobots) host.policy = readRobots(origin, host).catch((error) => {
        if (error instanceof SourceError) throw error;
        throw new SourceError('robots_unavailable');
      });
      hosts.set(origin, host);
    }
    const host = hosts.get(origin);
    if (respectRobots) {
      const robots = await host.policy;
      if (robots.isAllowed(url, agent) !== true) throw new SourceError('robots_disallowed');
    }
    return request(url, host, options);
  };
}

// Silla's 120-byte list preview can end in one orphaned UTF-8 lead byte
// followed by two dots. Keep the exact bytes for comparison to the original.
// No partial title or replacement character may reach ingestion.
function parseListBytes(source, url, response, data) {
  const marker = '[SILLA-CLIPPED]';
  let body, clipped;
  try {
    body = decodeBytes(response, data).body;
  } catch (error) {
    if (source.id !== 'silla_main' || source.adapter !== 'html' ||
        source.url !== 'https://www.silla.ac.kr/ko/index.php?mode=list&pCode=gnotice' ||
        !/^text\/html;\s*charset=utf-8$/i.test(response.headers.get('content-type') ?? '') ||
        !(error instanceof SourceError) || error.message !== 'bad_encoding') throw error;
    const end = Buffer.from('\xec..</span>', 'latin1');
    const pos = data.indexOf(end);
    const start = pos + 1 - (120 - '..'.length);
    const tag = Buffer.from('<span>');
    if (start < tag.length || pos !== data.lastIndexOf(end) || data.includes(marker) ||
        !data.subarray(start - tag.length, start).equals(tag)) throw error;
    clipped = data.subarray(start, pos + 1);
    // The unique marker must be in the parsed title, never elsewhere on the page.
    // Re-run the fatal decoder on all remaining bytes, including other rows.
    body = decodeBytes(response, Buffer.concat([
      data.subarray(0, pos), Buffer.from(marker), data.subarray(pos + 1),
    ])).body;
  }
  const page = parsePage(source, body, url);
  if (clipped) {
    const matches = page.items.filter(item => item.title.includes(marker));
    if (matches.length !== 1 || !matches[0].published_at ||
        matches[0].title !== clipped.subarray(0, -1).toString() + marker + '..') throw new SourceError('bad_encoding');
    page.clippedTitle = { item: matches[0], prefix: clipped };
  }
  return page;
}

async function once(source, url, state, fetcher) {
  const options = sourceRequestOptions(source);
  const headers = { 'User-Agent': userAgent, ...options.headers };
  if (source.adapter === 'json') headers.Accept = (isReviewedFormJsonSource(source) || isRound6B5JsonSource(source))
    ? 'application/json, text/javascript, */*; q=0.01'
    : 'application/json, application/hal+json';
  const tab = cheongjuTab(source, url);
  if (tab) {
    headers['X-K2-Handlebars'] = 'json';
    headers.Referer = tab.page;
  }
  if (!source.request && validator(state.etag)) headers['If-None-Match'] = state.etag;
  if (!source.request && validator(state.last_modified)) headers['If-Modified-Since'] = state.last_modified;
  const response = await fetcher(url, {
    ...options,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutFor(url)),
  });
  if (response.status === 429 || response.headers.has('retry-after')) {
    await response.body?.cancel();
    throw new SourceError('rate_limited');
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    if (response.status === 304 && (headers['If-None-Match'] || headers['If-Modified-Since'])) {
      return { unchanged: true, bytes: 0 };
    }
    if ([401, 403, 451].includes(response.status)) throw new SourceError('blocked');
    if (response.status === 408 || (response.status >= 500 && response.status <= 599)) throw new SourceError('temporarily_unavailable');
    throw new SourceError('http_' + response.status);
  }
  const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const disposition = response.headers.get('content-disposition') ?? '';
  const supported = source.adapter === 'json'
    ? /^(?:application\/json|application\/hal\+json)$/.test(mediaType ?? '') ||
      (mediaType === 'text/html' && (isReviewedFormJsonSource(source) || isRound6B5JsonSource(source)))
    : !mediaType || /^(?:text\/(?:html|xml|plain)|application\/(?:xml|rss\+xml|xhtml\+xml))$/.test(mediaType);
  if (
    /^\s*attachment\b/i.test(disposition) ||
    !supported
  ) {
    await response.body?.cancel();
    throw new SourceError('unsupported_content_type');
  }
  // GCH embeds large inline content even on its 10-row list. Keep the
  // expanded decompression budget local to this verified POST route.
  const byteLimit = source.id === 'gch_career' && source.url === 'https://career.gch.ac.kr/board/selectboardList.json'
    ? 4_000_000 : maxBytes;
  const data = await readBytes(response, source.max_bytes ?? byteLimit);
  return {
    ...parseListBytes(source, url, response, data),
    bytes: data.length,
    etag: source.request ? null : validator(response.headers.get('etag')),
    last_modified: source.request ? null : validator(response.headers.get('last-modified')),
  };
}

async function readPage(source, url, state, fetcher, wait) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await once(source, url, state, fetcher);
    } catch (error) {
      const code = error instanceof SourceError ? error.message : 'transport_error';
      if (attempt || !['temporarily_unavailable', 'transport_error'].includes(code)) {
        throw new SourceError(code);
      }
      await wait(1000);
    }
  }
}

export async function readSource(source, state, fetcher, wait = delay) {
  const url = schoolURL(source, source.url).href;
  const tabs = cheongjuLists(source);
  if (tabs) {
    // A changed tab must not be hidden by a 304 or a failure on another tab.
    const seen = new Map();
    let bytes = 0;
    for (const tab of tabs) {
      const page = await readPage(source, schoolURL(source, tab.list).href, {}, fetcher, wait);
      mergeNotices(seen, page.items);
      bytes += page.bytes;
    }
    if (seen.size > 500) throw new SourceError('unexpected_count');
    const items = [...seen.values()].sort((a, b) => b.published_at.localeCompare(a.published_at));
    return { items, bytes, etag: null, last_modified: null };
  }
  const metadata = metadataContext(source);
  if (!source.pagination) {
    const page = await readPage(source, url, state, fetcher, wait);
    return completeMetadata(source, page, fetcher, { decodeBody, userAgent, context: metadata });
  }

  // A first-page validator does not establish that the rest of the list is unchanged.
  const lastSuccess = Date.parse(state.last_success_at);
  const cutoff = Number.isFinite(lastSuccess) ? publicationDate(new Date(lastSuccess).toISOString()) : null;
  const seen = new Map();
  let next = url;
  let bytes = 0;
  for (let i = 0; i < 5; i++) {
    const page = await readPage(source, next, {}, fetcher, wait);
    const novel = page.items.filter(({ canonical_key }) => !seen.has(canonical_key));
    if (!novel.length) {
      throw new SourceError('repeated_list_page');
    }
    await completeMetadata(source, page, fetcher, { decodeBody, userAgent, context: metadata });
    mergeNotices(seen, page.items);
    if (seen.size > 500) throw new SourceError('pagination_limit');
    bytes += page.bytes;
    // A recent pinned notice can be repeated on every page. It must not keep
    // older subsequent pages alive once every newly encountered row is old.
    if (!cutoff || !page.nextUrl || novel.every(({ published_at }) => published_at && published_at < cutoff)) {
      return { items: [...seen.values()], bytes, etag: null, last_modified: null };
    }
    next = page.nextUrl;
  }
  throw new SourceError('pagination_limit');
}
