import { parseHTML } from 'linkedom';
import { publicationDate, schoolURL, SourceError } from './parser.js';
import { needsKBoardDates } from './access-layouts.js';
import { needsGraduateDates, graduateOriginalMetadata } from './graduate-layouts.js';

import { needsRound5Univ2a2Dates, completeRound5Univ2a2Date } from './round5-univ2a2-layouts.js';

const text = node => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
function requireValue(value, code) { if (!value) throw new SourceError(code); return value; }

// A source snapshot shares one budget and verified-date cache across pages.
// Neither the cache nor a partially completed snapshot survives a failed run.
export function metadataContext(source) { return { remaining: source && needsRound5Univ2a2Dates(source) ? 20 : 8, resolved: new Map() }; }

function restoreSillaTitle(item, prefix, title, date) {
  requireValue(title.length <= 1000 && !title.includes('\uFFFD') &&
    Buffer.from(title).subarray(0, prefix.length).equals(prefix) &&
    date === item.published_at, 'metadata_mismatch');
  item.title = title;
}

// Some reviewed lists display only HH:mm for recent rows. Resolve those dates
// from the public original, never from the crawler's clock or an inferred year.
// The source layouts are explicitly reviewed; existing sources keep their path.
export async function completeMetadata(source, page, fetcher, { decodeBody, userAgent, context = metadataContext(source) }) {
  const kboard = needsKBoardDates(source), graduate = needsGraduateDates(source);
  const suwon = needsRound5Univ2a2Dates(source);
  const clipped = source.id === 'silla_main' && page.clippedTitle;
  if (page.unchanged || (!kboard && !graduate && !suwon && !clipped)) return page;
  const missing = clipped ? [clipped.item] : page.items.filter(item => !item.published_at);
  const fresh = missing.filter(item => !context.resolved.has(item.canonical_key));
  requireValue(fresh.length <= context.remaining, 'metadata_limit');
  for (const item of missing) {
    const resolved = context.resolved.get(item.canonical_key);
    if (resolved) {
      if (clipped) {
        restoreSillaTitle(item, clipped.prefix, resolved.title, resolved.date);
        continue;
      }
      requireValue(resolved.title === item.title, 'metadata_mismatch');
      if (suwon) {
        requireValue(resolved.date.slice(5) === item.list_month_day, 'metadata_date_mismatch');
        delete item.list_month_day;
      }
      item.published_at = resolved.date;
      continue;
    }
    context.remaining--;
    const url = schoolURL(source, item.original_url);
    if (clipped) {
      requireValue(/^https:\/\/www\.silla\.ac\.kr\/ko\/index\.php\?pCode=gnotice&mode=view&idx=[1-9]\d*$/.test(url.href),
        'bad_detail_url');
    }
    let response;
    try {
      response = await fetcher(url.href, { method: 'GET', redirect: 'manual',
        signal: AbortSignal.timeout(12_000), headers: { 'User-Agent': userAgent, Accept: 'text/html' } });
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError('transport_error');
    }
    if (response.status === 429 || response.headers.has('retry-after')) {
      await response.body?.cancel(); throw new SourceError('rate_limited');
    }
    if ([401,403,451].includes(response.status)) {
      await response.body?.cancel(); throw new SourceError('blocked');
    }
    if (response.status !== 200) {
      await response.body?.cancel(); throw new SourceError('metadata_unavailable');
    }
    if (!/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(response.headers.get('content-type') ?? '') ||
        /^\s*attachment\b/i.test(response.headers.get('content-disposition') ?? '')) {
      await response.body?.cancel(); throw new SourceError('unsupported_content_type');
    }
    const { body, bytes } = await decodeBody(response, source.max_bytes ?? 2_000_000);
    requireValue(!/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden|access denied|login required|로그인이? 필요합니다/i.test(body.slice(0, 4096)), 'blocked');
    const document = parseHTML(body).document;
    requireValue(![...document.querySelectorAll('meta[name]')].some(node =>
      /^univnoti$/i.test(node.getAttribute('name')) &&
      /\b(noindex|nofollow|none)\b/i.test(node.getAttribute('content') ?? '')), 'blocked');
    if (suwon) {
      completeRound5Univ2a2Date(source, item, body);
      context.resolved.set(item.canonical_key, { title: item.title, date: item.published_at });
      page.bytes += bytes;
      continue;
    }
    if (clipped) {
      requireValue(!document.querySelector('meta[http-equiv="refresh" i], input[type="password" i]'), 'blocked');
      const heads = document.querySelectorAll('.board-view-wrap > .board-view-head > .board-view-title');
      requireValue(heads.length === 1, 'metadata_mismatch');
      const titles = heads[0].querySelectorAll('h4');
      const dates = heads[0].querySelectorAll('p.board-vtopinfo > span.ptxt.pdate');
      requireValue(titles.length === 1 && !titles[0].children.length && dates.length === 1 &&
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text(dates[0])), 'metadata_mismatch');
      restoreSillaTitle(item, clipped.prefix, text(titles[0]), publicationDate(text(dates[0])));
      context.resolved.set(item.canonical_key, { title: item.title, date: item.published_at });
      page.bytes += bytes;
      continue;
    }
    let title, value;
    if (graduate) {
      const metadata = graduateOriginalMetadata(source, document, { text, requireValue });
      title = metadata.title; value = metadata.date;
    } else {
      const titles = document.querySelectorAll('.kboard-title > h1');
      requireValue(titles.length === 1, 'metadata_mismatch'); title = text(titles[0]);
      const dates = document.querySelectorAll('.kboard-detail .detail-date');
      requireValue(dates.length === 1 && /^(?:작성일|등록일|게시일)$/.test(text(dates[0].querySelector('.detail-name'))), 'metadata_mismatch');
      value = text(dates[0].querySelector('.detail-value'));
    }
    requireValue(title === item.title, 'metadata_mismatch');
    requireValue(/^\d{4}[-./]\d{2}[-./]\d{2}(?: \d{2}:\d{2}(?::\d{2})?)?$/.test(value), 'metadata_mismatch');
    item.published_at = requireValue(publicationDate(value), 'metadata_mismatch');
    context.resolved.set(item.canonical_key, { title: item.title, date: item.published_at });
    page.bytes += bytes;
  }
  if (clipped) delete page.clippedTitle;
  return page;
}
