import { setTimeout as delay } from 'node:timers/promises';
import { parseList, schoolURL, SourceError } from './parser.js';

const maxBytes = 2_000_000;

async function decodeBody(response) {
  // Limit decompressed input even if the server omits or misstates Content-Length.
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new SourceError('too_large');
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

async function once(source, state, fetcher) {
  const headers = { 'User-Agent': 'UnivNoti/1.0 (university notice list reader)' };
  if (validator(state.etag)) headers['If-None-Match'] = state.etag;
  if (validator(state.last_modified)) headers['If-Modified-Since'] = state.last_modified;
  const response = await fetcher(schoolURL(source, source.url).href, {
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    if (response.status === 304 && (headers['If-None-Match'] || headers['If-Modified-Since'])) {
      return { unchanged: true, bytes: 0 };
    }
    if ([401, 403, 451].includes(response.status)) throw new SourceError('blocked');
    if (response.status === 429 || response.headers.has('retry-after')) throw new SourceError('rate_limited');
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
    items: parseList(source, body),
    bytes,
    etag: validator(response.headers.get('etag')),
    last_modified: validator(response.headers.get('last-modified')),
  };
}

export async function readSource(source, state, fetcher, wait = delay) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await once(source, state, fetcher);
    } catch (error) {
      const code = error instanceof SourceError ? error.message : 'transport_error';
      if (attempt || !['temporarily_unavailable', 'transport_error'].includes(code)) {
        throw new SourceError(code);
      }
      await wait(1000);
    }
  }
}
