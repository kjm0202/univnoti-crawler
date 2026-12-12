import { setTimeout as delay } from 'node:timers/promises';
import robotsParser from 'robots-parser';
import { mergeNotices, parsePage, publicationDate, schoolURL, SourceError } from './parser.js';

const maxBytes = 2_000_000;
const agent = 'UnivNoti';
const userAgent = agent + '/1.0 (university notice list reader)';

async function decodeBody(response, limit = maxBytes) {
  // Limit decompressed input even if the server omits or misstates Content-Length.
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > limit) throw new SourceError('too_large');
    chunks.push(chunk);
  }
  const data = Buffer.concat(chunks);
  const header = response.headers.get('content-type') ?? '';
  const charset = /charset\s*=\s*["']?(euc-kr|ks_c_5601-1987|cp949)/i;
  const encoding = charset.test(header) || charset.test(data.toString('ascii', 0, 1024)) ? 'euc-kr' : 'utf-8';
  try {
    return { body: new TextDecoder(encoding, { fatal: true }).decode(data), bytes };
  } catch {
    throw new SourceError('bad_encoding');
  }
}

function validator(value) {
  // Persist only bounded, legal HTTP validator values.
  return value && /^[\x20-\x7e]{1,256}$/.test(value) ? value : null;
}

export function protectSchoolRequests(fetcher, wait = delay, until = Infinity) {
  const hosts = new Map();

  async function request(url, host, options) {
    const gap = host.interval - (Date.now() - host.lastRequest);
    if (Date.now() + Math.max(0, gap) >= until) throw new SourceError('collection_budget_exhausted');
    if (gap > 0) await wait(gap);
    const remaining = until - Date.now();
    if (remaining <= 0) throw new SourceError('collection_budget_exhausted');
    host.lastRequest = Date.now();
    try {
      return await fetcher(url, {
        ...options,
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.min(12_000, remaining)),
      });
    } catch (error) {
      if (Date.now() >= until) throw new SourceError('collection_budget_exhausted');
      throw error;
    }
  }

  async function readRobots(origin, host) {
    const url = origin + '/robots.txt';
    const response = await request(url, host, { headers: { 'User-Agent': userAgent, Accept: 'text/plain' } });
    if (response.status === 429 || response.headers.has('retry-after')) {
      await response.body?.cancel();
      throw new SourceError('rate_limited');
    }
    if ([404, 410].includes(response.status)) {
      await response.body?.cancel();
      return robotsParser(url, '');
    }
    const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (response.status !== 200 || (mediaType && mediaType !== 'text/plain') ||
        /^\s*attachment\b/i.test(response.headers.get('content-disposition') ?? '')) {
      await response.body?.cancel();
      throw new SourceError('robots_unavailable');
    }
    const { body } = await decodeBody(response, 524_288);
    const directives = body.replace(/#.*$/gm, '').trim();
    if (/[<>]|access denied|firewall|forbidden|접근이? 차단되었습니다/i.test(directives) ||
        (directives && !/^[\t ]*user-agent[\t ]*:/im.test(directives))) {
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
      const host = { interval: 1000, lastRequest: -Infinity };
      host.policy = readRobots(origin, host).catch((error) => {
        if (error instanceof SourceError) throw error;
        throw new SourceError('robots_unavailable');
      });
      hosts.set(origin, host);
    }
    const host = hosts.get(origin);
    const robots = await host.policy;
    if (robots.isAllowed(url, agent) !== true) throw new SourceError('robots_disallowed');
    return request(url, host, options);
  };
}

async function once(source, url, state, fetcher) {
  const headers = { 'User-Agent': userAgent };
  if (validator(state.etag)) headers['If-None-Match'] = state.etag;
  if (validator(state.last_modified)) headers['If-Modified-Since'] = state.last_modified;
  const response = await fetcher(url, {
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(12_000),
  });
  if (/\b(noindex|nofollow|none)\b/i.test(response.headers.get('x-robots-tag') ?? '')) {
    await response.body?.cancel();
    throw new SourceError('blocked');
  }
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
    if ([408, 500, 502, 503, 504].includes(response.status)) throw new SourceError('temporarily_unavailable');
    throw new SourceError('http_' + response.status);
  }
  const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const disposition = response.headers.get('content-disposition') ?? '';
  if (
    /^\s*attachment\b/i.test(disposition) ||
    (mediaType && !/^(?:text\/(?:html|xml|plain)|application\/(?:xml|rss\+xml|xhtml\+xml))$/.test(mediaType))
  ) {
    await response.body?.cancel();
    throw new SourceError('unsupported_content_type');
  }
  const { body, bytes } = await decodeBody(response);
  return {
    ...parsePage(source, body, url),
    bytes,
    etag: validator(response.headers.get('etag')),
    last_modified: validator(response.headers.get('last-modified')),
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
  if (!source.pagination) return readPage(source, url, state, fetcher, wait);

  // A first-page validator does not establish that the rest of the list is unchanged.
  const lastSuccess = Date.parse(state.last_success_at);
  const cutoff = Number.isFinite(lastSuccess) ? publicationDate(new Date(lastSuccess).toISOString()) : null;
  const seen = new Map();
  let next = url;
  let bytes = 0;
  for (let i = 0; i < 5; i++) {
    const page = await readPage(source, next, {}, fetcher, wait);
    if (page.items.every(({ canonical_key }) => seen.has(canonical_key))) {
      throw new SourceError('repeated_list_page');
    }
    mergeNotices(seen, page.items);
    if (seen.size > 500) throw new SourceError('pagination_limit');
    bytes += page.bytes;
    if (!cutoff || !page.nextUrl || page.items.every(({ published_at }) => published_at && published_at < cutoff)) {
      return { items: [...seen.values()], bytes, etag: null, last_modified: null };
    }
    next = page.nextUrl;
  }
  throw new SourceError('pagination_limit');
}
