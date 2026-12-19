import { createHash } from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { decode } from 'html-entities';
import { parseCheongju } from './cheongju.js';
import { parseHTML } from 'linkedom';
import { parseReviewedLayout } from './reviewed-layouts.js';
import { parseEmbeddedHtml, parseEmbeddedJson } from './embedded-layouts.js';
import { normalizeFormIdentity, parseFormJson, parseFormLayout } from './form-layouts.js';
import { parseMenuHtml } from './menu-layouts.js';
import { parseTransportHtml, parseTransportJson } from './transport-layouts.js';
import { parseDirectoryHtml, parseDirectoryJson, nextDirectoryJsonPage } from './directory-layouts.js';
import { reviewedDate } from './reviewed-dates.js';
import { isReviewedMenuKey, normalizeAccessIdentity, parseAccessHtml } from './access-layouts.js';
import { parseRound3Html, parseRound3Json } from './round3-layouts.js';
import { normalizeGraduateIdentity, parseGraduateHtml } from './graduate-layouts.js';
import { parseRound3TransportHtml } from './round3-transport-layouts.js';
import { parseRound4TlsHtml, normalizeRound4TlsIdentity } from './round4-tls-layouts.js';
import { parseRound4RobotsHtml } from './round4-robots-layouts.js';
import { parseRound4AccessHtml, normalizeRound4AccessIdentity } from './round4-access-layouts.js';
import { parseRound4UnlockedHtml, normalizeRound4UnlockedIdentity } from './round4-unlocked-layouts.js';
import { parseRound4RescueHtml, normalizeRound4RescueIdentity } from './round4-rescue-layouts.js';
import { parseRound4Enrich1Html, normalizeRound4Enrich1Identity } from './round4-enrich1-layouts.js';
import { parseRound4Enrich2Html, normalizeRound4Enrich2Identity } from './round4-enrich2-layouts.js';

import { parseRound5College1Html, normalizeRound5College1Identity, parseRound5College1Json } from './round5-college1-layouts.js';
import { parseRound5College2aHtml, normalizeRound5College2aIdentity, parseRound5College2aJson } from './round5-college2a-layouts.js';
import { parseRound5College2bHtml, normalizeRound5College2bIdentity } from './round5-college2b-layouts.js';
import { parseRound5EnrichHtml, normalizeRound5EnrichIdentity, parseRound5EnrichJson } from './round5-enrich-layouts.js';
import { assertPublicRound5Final1Page, parseRound5Final1Html, normalizeRound5Final1Identity } from './round5-final1-layouts.js';
import { blockedDocument as round5Final2Blocked, parseRound5Final2Html, normalizeRound5Final2Identity, parseRound5Final2Json } from './round5-final2-layouts.js';
import { assertRescue1PublicPage, parseRound5Rescue1Html, normalizeRound5Rescue1Identity } from './round5-rescue1-layouts.js';
import { assertPublicRound5Rescue2Page, parseRound5Rescue2Html, normalizeRound5Rescue2Identity } from './round5-rescue2-layouts.js';
import { assertPublicRound5Rescue3Page, parseRound5Rescue3Html, normalizeRound5Rescue3Identity } from './round5-rescue3-layouts.js';
import { assertPublicRound5Univ1Page, parseRound5Univ1Html, normalizeRound5Univ1Identity } from './round5-univ1-layouts.js';
import { assertPublicRound5Univ2a1Page, parseRound5Univ2a1Html, normalizeRound5Univ2a1Identity } from './round5-univ2a1-layouts.js';
import { assertPublicRound5Univ2a2Page, parseRound5Univ2a2Html, normalizeRound5Univ2a2Identity } from './round5-univ2a2-layouts.js';
import { assertPublicRound5Univ2bPage, parseRound5Univ2bHtml, normalizeRound5Univ2bIdentity } from './round5-univ2b-layouts.js';

import { parseRound6B1Html, normalizeRound6B1Identity, assertRound6B1PublicPage } from './round6-b1-layouts.js';
import { parseRound6B2Html, normalizeRound6B2Identity, parseRound6B2Json, blockedDocument as round6B2Blocked } from './round6-b2-layouts.js';
import { parseRound6B3Html, normalizeRound6B3Identity, parseRound6B3Json, blockedRound6B3Document } from './round6-b3-layouts.js';
import { parseRound6B4Html, normalizeRound6B4Identity, blockedDocument as round6B4Blocked } from './round6-b4-layouts.js';
import { parseRound6B5Html, normalizeRound6B5Identity, parseRound6B5Json, assertPublicRound6B5Page } from './round6-b5-layouts.js';
import { parseRound6B6Html, normalizeRound6B6Identity, parseRound6B6Json, assertPublicRound6B6Page } from './round6-b6-layouts.js';
import { parseRound6B7Html, normalizeRound6B7Identity } from './round6-b7-layouts.js';
import { parseRound6B8Html, normalizeRound6B8Identity, assertPublicRound6B8Page } from './round6-b8-layouts.js';

// Only fixed failure codes leave the parser. Parser exceptions may contain HTML.
export class SourceError extends Error {
  name = 'SourceError';
}
function requireValue(value, code) {
  if (!value) throw new SourceError(code);
  return value;
}

const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const unwrap = (value) => value.replace(/^\[|\]$/g, '').trim();
export const paginationKey = /^(page|nPage|pg|pno|pageIndex|pageItm|article\.offset|gotoPage|currPage|currentPageNo)$/i;

// School calendars use Seoul time. A month/day without a year is ambiguous on pinned posts.
export function publicationDate(input) {
  const value = input
    ?.trim()
    .replace(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/, '$1-$2-$3')
    .replace(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/, '$1-$2-$3');
  if (!value || /^(-+|\d{1,2}[-./:]\d{1,2})$/.test(value)) return null;
  const local =
    /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?(?:[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(
      value
    );
  let date;
  if (local) {
    const [, year, month, day, clock, zone] = local;
    const ymd = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
    const check = new Date(ymd + 'T00:00Z');
    requireValue(Number.isFinite(+check) && check.toISOString().startsWith(ymd), 'bad_date');
    if (clock) requireValue(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(clock), 'bad_date');
    if (!clock || !zone) return ymd;
    date = new Date(ymd + 'T' + clock + zone);
  } else {
    const match = requireValue(
      /^(?:[a-z]{3},\s*)?((\d{1,2}) [a-z]{3} (?:\d{2}|\d{4}) (?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?) (?:GMT|UT|UTC|[ECMP][SD]T|[+-]\d{4})$/i.exec(
        value
      ),
      'bad_date'
    );
    requireValue(new Date(match[1] + ' GMT').getUTCDate() === Number(match[2]), 'bad_date');
    date = new Date(value);
  }
  requireValue(Number.isFinite(+date), 'bad_date');
  return new Date(+date + 9 * 3600_000).toISOString().slice(0, 10);
}

export function schoolURL(source, value, { stripSession = false, base = source.url } = {}) {
  requireValue(typeof value === 'string' && value && !/[\s\\\x00-\x1f]/.test(value), 'bad_url');
  const url = URL.parse(value, base);
  const authority = /^(?:https:)?\/\/([^/?#]+)(?:[/#?]|$)/i.exec(value)?.[1];
  const relative = !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value);
  const reviewedPort = source.university_id === '서울상담심리대학원대학교' &&
    url?.origin === 'https://sgcp.ac.kr:54532' &&
    (relative || authority?.toLowerCase() === 'sgcp.ac.kr:54532');
  requireValue(
    url?.protocol === 'https:' &&
      (!url.port || reviewedPort) &&
      !url.username &&
      !url.password &&
      source.allowed_hosts.includes(url.hostname),
    'untrusted_url'
  );
  // A guest Java session can appear on every link on the first list request.
  // It must never enter a stored URL or change an article's deduplication key.
  if (stripSession) url.pathname = url.pathname.replace(/;jsessionid=[^;/]+/gi, '');
  requireValue(
    !/;jsessionid=/i.test(decodeURIComponent(url.pathname)) &&
      ![...url.searchParams.keys()].some((key) =>
        !isReviewedMenuKey(source, url, key) && /^(sid|jsessionid|phpsessid|session(?:_?id)?|(?:access_|refresh_)?token|auth|password|key_secret)$/i.test(
          key
        )
      ),
    'use_public_permanent_url'
  );
  return url;
}

export function mergeNotices(target, items) {
  for (const item of items) {
    const existing = target.get(item.canonical_key);
    if (existing) existing.channel_ids = [...new Set([...existing.channel_ids, ...item.channel_ids])];
    else target.set(item.canonical_key, item);
  }
}

function identity(url, source) {
  url.hash = '';
  normalizeFormIdentity(source, url);
  normalizeAccessIdentity(source, url, requireValue);
  normalizeGraduateIdentity(source, url);
  normalizeRound4TlsIdentity(source, url, requireValue);
  normalizeRound4AccessIdentity(source, url, requireValue);
  normalizeRound4UnlockedIdentity(source, url, requireValue);
  normalizeRound4RescueIdentity(source, url, requireValue);
  normalizeRound4Enrich1Identity(source, url, requireValue);
  normalizeRound4Enrich2Identity(source, url, requireValue);
  normalizeRound5College1Identity(source, url, requireValue);
  normalizeRound5College2aIdentity(source, url, requireValue);
  normalizeRound5College2bIdentity(source, url, requireValue);
  normalizeRound5EnrichIdentity(source, url, requireValue);
  normalizeRound5Final1Identity(source, url, requireValue);
  normalizeRound5Final2Identity(source, url, requireValue);
  normalizeRound5Rescue1Identity(source, url, requireValue);
  normalizeRound5Rescue2Identity(source, url, requireValue);
  normalizeRound5Rescue3Identity(source, url, requireValue);
  normalizeRound5Univ1Identity(source, url, requireValue);
  normalizeRound5Univ2a1Identity(source, url, requireValue);
  normalizeRound5Univ2a2Identity(source, url, requireValue);
  normalizeRound5Univ2bIdentity(source, url, requireValue);
  normalizeRound6B1Identity(source, url, requireValue);
  normalizeRound6B2Identity(source, url, requireValue);
  normalizeRound6B3Identity(source, url, requireValue);
  normalizeRound6B4Identity(source, url, requireValue);
  normalizeRound6B5Identity(source, url, requireValue);
  normalizeRound6B6Identity(source, url, requireValue);
  normalizeRound6B7Identity(source, url, requireValue);
  normalizeRound6B8Identity(source, url, requireValue);
  // Opt in only after a school's GnuBoard article routes have been verified.
  // Existing sources keep their keys until deliberately migrated.
  if (source.identity === 'gnuboard' && /^\d+$/.test(url.searchParams.get('wr_id') ?? '')) {
    const list = new URL(source.url);
    requireValue(url.origin === list.origin && url.pathname === list.pathname &&
      url.searchParams.get('bo_table') === list.searchParams.get('bo_table'), 'bad_detail_url');
    for (const key of ['sca', 'sfl', 'stx', 'sop', 'spt', 'sst', 'sod', 'page_rows', 'device']) {
      url.searchParams.delete(key);
    }
  }
  for (const key of [...url.searchParams.keys()]) {
    if (key === 'page' && ['howon_main', 'howon_recruit'].includes(source.id) && url.searchParams.get(key) === 'View') continue;
    if (paginationKey.test(key) || /^(articleLimit|searchGbn|searchOrderSort|utm_.*)$/i.test(key)) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  return url.href;
}

function notice(source, channel_ids, rawTitle, href, date) {
  const url = schoolURL(source, href, { stripSession: true });
  requireValue(
    !/\.(zip|hwpx?|pdf|docx?|xlsx?|pptx?|exe|apk)$|\/(?:file)?down(?:load)?(?:[./]|$)/i.test(
      decodeURIComponent(url.pathname)
    ),
    'not_a_notice'
  );
  const queryValues = new Map();
  for (const [key, value] of url.searchParams) {
    const normalized = key.toLowerCase();
    requireValue(!queryValues.has(normalized) || queryValues.get(normalized) === value, 'bad_detail_url');
    queryValues.set(normalized, value);
    if (/^(act|mode|action)$/i.test(key) &&
      /^(fdn|download|filedown|filedownload|delete|remove|write|modify|edit|upload|login|logout)$/i.test(value)) {
      throw new SourceError('not_a_notice');
    }
  }
  // Keep the public link intact for the WebView. Only the identity drops pagination.
  const original_url = url.href;
  requireValue(original_url.length <= 2048, 'bad_detail_url');
  const canonical = identity(url, source);
  requireValue(canonical !== identity(new URL(source.url), source), 'bad_detail_url');
  const canonical_key = createHash('sha256').update(canonical).digest('hex');
  const title = rawTitle?.replace(/\s+/g, ' ').trim();
  requireValue(title && title.length <= 1000, 'bad_title');
  return { canonical_key, title, original_url,
    published_at: publicationDate(reviewedDate(source, date, requireValue)), channel_ids };
}

function parseRss(source, body) {
  requireValue(!/<!DOCTYPE|<!ENTITY/i.test(body) && XMLValidator.validate(body) === true, 'bad_xml');
  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    processEntities: false,
    isArray: (_, path) => path === 'rss.channel.item',
  });
  const entries = parser.parse(body)?.rss?.channel?.item;
  requireValue(entries?.length, 'missing_items');
  return entries.map(({ title, link, pubDate }) => {
    requireValue(typeof title === 'string' && typeof link === 'string', 'bad_rss_item');
    return notice(source, [source.channels[0].id], decode(title), decode(link.trim()), pubDate);
  });
}

// These sites expose article identifiers in a form or inline click handler. Never execute
// script found in a feed. Reconstruct only an observed, fixed university detail route.
function articleLink(source, anchor) {
  const href = anchor.getAttribute('href');
  const clicked = anchor.getAttribute('onclick') ?? '';
  switch (source.id) {
    case 'gnu_main': {
      const id = anchor.getAttribute('data-id');
      requireValue(/^\d{1,20}$/.test(id), 'missing_id');
      return '/main/na/ntt/selectNttInfo.do?mi=1126&bbsId=1028&nttSn=' + id;
    }
    case 'knu_main': {
      const [, doc, app, board, kind] = requireValue(
        /^doRead\('(\d{1,20})',\s*'(\d{1,20})',\s*'(\d{1,20})',\s*'([a-zA-Z0-9_]{1,20})'\)\s*;?(?:\s*return false;?)?$/.exec(clicked),
        'missing_id'
      );
      return (
        'viewBtin.action?menu_idx=67&btin.bbs_cde=' +
        board +
        '&btin.doc_no=' +
        doc +
        '&btin.appl_no=' +
        app +
        '&btin.note_div=' +
        kind
      );
    }
    case 'hanbat_main':
      return 'view.do?nttId=' + requireValue(
        /^(?:javascript:\s*)?fn_search_detail\('([a-zA-Z0-9_]{1,20})'\)\s*;?(?:\s*return false;?)?$/.exec(clicked),
        'missing_id'
      )[1];
    case 'khu_main':
      return (
        'view.do?menuNo=200316&boardId=' +
        requireValue(/^javascript:view\('(\d{1,20})',\s*''\);?$/.exec(href), 'missing_id')[1]
      );
    case 'jbnu_main':
      return (
        '/web/Board/' +
        requireValue(/^pf_DetailMove\('(\d{1,20})'\);?$/.exec(clicked), 'missing_id')[1] +
        '/detailView.do?menu=2377'
      );
    default:
      requireValue(href && !href.startsWith('#'), 'missing_link');
      return href;
  }
}

function categoryRoute(source, node) {
  const category = unwrap(text(node));
  requireValue(category, 'missing_category');
  const match =
    source.channels.find((c) => c.label === category) ?? source.channels.find((c) => c.label === '기타');
  return [requireValue(match, 'unknown_category').id];
}

function route(source, row, field) {
  const channels = source.channels;
  if (source.group === 'category') {
    return categoryRoute(source, field('분류', '카테고리', '구분', '공지분류'));
  }
  if (source.group === 'campus') {
    const column = field('캠퍼스');
    const tags = column
      ? [...column.querySelectorAll('.campus')]
      : [...row.querySelectorAll('.txtBox01, .cate')];
    if (!tags.length && column) tags.push(column);
    if (!tags.length && source.id !== 'kongju_main') throw new SourceError('missing_campus');
    const names = tags.map((tag) => unwrap(text(tag)).split(':').at(-1));
    if (!names.length || names.includes('ALL')) return [channels.find((c) => !c.campus).id];
    return [
      ...new Set(
        names.map(
          (name) =>
            requireValue(
              channels.find((c) => c.label === name),
              'unknown_campus'
            ).id
        )
      ),
    ];
  }
  return [channels[0].id];
}

// Only use a university's explicit category field. Avoid reading an entire list
// item as it also contains view counts, staff names and links to attachments.
const yonseiCards = (detailPath) => ({
  rows: '.board-list .boardWrap > ul > li',
  title: '.con .title strong',
  category: '.typeCl',
  date: '.date-area',
  detail: (url) => detailPath.test(url.pathname),
});

const cardLayouts = new Map([
  ['mirae_main', yonseiCards(/^\/bbs\/wj\/\d+\/\d+\/artclView\.do$/)],
  ['yonsei_main', yonseiCards(/^\/bbs\/sc\/\d+\/\d+\/artclView\.do$/)],
  [
    'kookmin_main',
    {
      rows: '.board_list > ul > li',
      title: '.board_txt .title',
      category: '.board_txt .ctg_name',
      date: '.board_etc > span:first-child',
      detail: (url) => /^\/user\/kmuNews\/notice\/\d+\/\d+\/view\.do$/.test(url.pathname),
    },
  ],
  [
    'skku_main',
    {
      rows: '.board-list-wrap > li',
      title: '.board-list-content-title a',
      category: '.c-board-list-category',
      date: '.board-list-content-info > ul > li:nth-child(3)',
      detail: (url) =>
        url.searchParams.get('mode') === 'view' && /^\d+$/.test(url.searchParams.get('articleNo')),
    },
  ],
  [
    'jhc_main',
    {
      rows: 'ul.sub_con_list1, ul.sub_con_list2',
      title: 'li:nth-child(2) > a',
      date: 'li:nth-child(4) > span',
      detail: (url) => /^\/comlife\/com_05_01_\d+\.aspx$/.test(url.pathname) &&
        url.searchParams.getAll('n').length === 1 && /^\d+$/.test(url.searchParams.get('n')),
    },
  ],
]);

function parseCards(source, document, layout) {
  return [...document.querySelectorAll(layout.rows)].map((row) => {
    const title = requireValue(row.querySelector(layout.title), 'missing_title');
    const anchor = requireValue(title.closest('a[href]'), 'missing_link');
    const link = anchor.getAttribute('href');
    requireValue(layout.detail(schoolURL(source, link, { stripSession: true })), 'bad_detail_url');
    const ids = layout.category ? categoryRoute(source, row.querySelector(layout.category)) : [source.channels[0].id];
    const date = text(row.querySelector(layout.date)).replace(/^작성일\s*/, '');
    return notice(source, ids, text(title), link, requireValue(date, 'missing_date'));
  });
}

function tableArticleAnchor(source, cell) {
  const list = new URL(source.url);
  const board = list.searchParams.get('bo_table');
  if (!board || !/\/board\.php$/.test(list.pathname)) {
    return requireValue(cell?.querySelector('a'), 'missing_link');
  }
  // GnuBoard title cells may begin with a category/filter link. It is not an
  // article, even when that link opens a valid table with the same title/date.
  const articles = [...(cell?.querySelectorAll('a[href]') ?? [])].filter((anchor) => {
    const href = anchor.getAttribute('href');
    if (!/[?&]wr_id=/.test(href ?? '')) return false;
    const url = schoolURL(source, href, { stripSession: true });
    return url.pathname === list.pathname && url.searchParams.get('bo_table') === board &&
      url.searchParams.getAll('wr_id').length === 1 && /^[1-9]\d{0,19}$/.test(url.searchParams.get('wr_id')) &&
      !['mode', 'act', 'action', 'w'].some((key) => url.searchParams.has(key));
  });
  requireValue(articles.length === 1, 'missing_article_link');
  return articles[0];
}

function parseHtml(source, document, body) {
  const layout = cardLayouts.get(source.id);
  if (layout) return parseCards(source, document, layout);
  const reviewed = parseReviewedLayout(source, document, { notice, schoolURL, text, requireValue });
  if (reviewed) return reviewed;
  const embedded = parseEmbeddedHtml(source, document, { notice, schoolURL, text, requireValue });
  if (embedded) return embedded;
  const form = parseFormLayout(source, document, { notice, schoolURL, text, requireValue });
  if (form) return form;
  const menu = parseMenuHtml(source, document, { notice, schoolURL, text, requireValue });
  if (menu) return menu;
  const transport = parseTransportHtml(source, document, { notice, schoolURL, text, requireValue });
  if (transport) return transport;
  const directory = parseDirectoryHtml(source, document, { notice, schoolURL, text, requireValue });
  if (directory) return directory;
  const access = parseAccessHtml(source, document, { notice, schoolURL, text, requireValue });
  if (access) return access;
  const round3 = parseRound3Html(source, document, { notice, schoolURL, text, requireValue });
  if (round3) return round3;
  const graduate = parseGraduateHtml(source, document, { notice, schoolURL, text, requireValue });
  if (graduate) return graduate;
  const round3Transport = parseRound3TransportHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round3Transport) return round3Transport;
  const round4Tls = parseRound4TlsHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round4Tls) return round4Tls;
  const round4Robots = parseRound4RobotsHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round4Robots) return round4Robots;
  const round4Access = parseRound4AccessHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round4Access) return round4Access;
  const round4Unlocked = parseRound4UnlockedHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round4Unlocked) return round4Unlocked;
  const round4Rescue = parseRound4RescueHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round4Rescue) return round4Rescue;
  const round4Enrich1 = parseRound4Enrich1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round4Enrich1) return round4Enrich1;
  const round4Enrich2 = parseRound4Enrich2Html(source, document, { notice, schoolURL, text, requireValue });
  if (round4Enrich2) return round4Enrich2;
  const round5College1 = parseRound5College1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5College1) return round5College1;
  const round5College2a = parseRound5College2aHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round5College2a) return round5College2a;
  const round5College2b = parseRound5College2bHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round5College2b) return round5College2b;
  const round5Enrich = parseRound5EnrichHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round5Enrich) return round5Enrich;
  const round5Final1 = parseRound5Final1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Final1) {
    assertPublicRound5Final1Page(document, body);
    return round5Final1;
  }
  const round5Final2 = parseRound5Final2Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Final2) {
    requireValue(!round5Final2Blocked(body, document), 'blocked');
    return round5Final2;
  }
  const round5Rescue1 = parseRound5Rescue1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Rescue1) {
    assertRescue1PublicPage(document, body);
    return round5Rescue1;
  }
  const round5Rescue2 = parseRound5Rescue2Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Rescue2) {
    assertPublicRound5Rescue2Page(document, body);
    return round5Rescue2;
  }
  const round5Rescue3 = parseRound5Rescue3Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Rescue3) {
    assertPublicRound5Rescue3Page(document, body);
    return round5Rescue3;
  }
  const round5Univ1 = parseRound5Univ1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Univ1) {
    assertPublicRound5Univ1Page(document, body);
    return round5Univ1;
  }
  const round5Univ2a1 = parseRound5Univ2a1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Univ2a1) {
    assertPublicRound5Univ2a1Page(document, body);
    return round5Univ2a1;
  }
  const round5Univ2a2 = parseRound5Univ2a2Html(source, document, { notice, schoolURL, text, requireValue });
  if (round5Univ2a2) {
    assertPublicRound5Univ2a2Page(document, body);
    return round5Univ2a2;
  }
  const round5Univ2b = parseRound5Univ2bHtml(source, document, { notice, schoolURL, text, requireValue });
  if (round5Univ2b) {
    assertPublicRound5Univ2bPage(document, body);
    return round5Univ2b;
  }
  const round6B1 = parseRound6B1Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B1) {
    assertRound6B1PublicPage(document, body);
    return round6B1;
  }
  const round6B2 = parseRound6B2Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B2) {
    requireValue(!round6B2Blocked(body, document), 'blocked');
    return round6B2;
  }
  const round6B3 = parseRound6B3Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B3) {
    requireValue(!blockedRound6B3Document(body, document), 'blocked');
    return round6B3;
  }
  const round6B4 = parseRound6B4Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B4) {
    requireValue(!round6B4Blocked(body, document), 'blocked');
    return round6B4;
  }
  const round6B5 = parseRound6B5Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B5) {
    assertPublicRound6B5Page(document, body);
    return round6B5;
  }
  const round6B6 = parseRound6B6Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B6) {
    assertPublicRound6B6Page(document, body);
    return round6B6;
  }
  const round6B7 = parseRound6B7Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B7) {
    return round6B7;
  }
  const round6B8 = parseRound6B8Html(source, document, { notice, schoolURL, text, requireValue });
  if (round6B8) {
    assertPublicRound6B8Page(document, body);
    return round6B8;
  }
  if (source.id === 'wise_general' || source.id === 'dongguk_main') {
    const board = source.id === 'wise_general' ? 'generalnotice' : 'GENERALNOTICES';
    return [...document.querySelectorAll('.board_list > ul > li')].map((row) => {
      const onclick = row.querySelector('a')?.getAttribute('onclick');
      const id = requireValue(/^goDetail\((\d+)\);?$/.exec(onclick), 'missing_id')[1];
      const title = requireValue(row.querySelector('.tit'), 'missing_title');
      title.querySelectorAll('.mobile').forEach((el) => el.remove());
      const date = requireValue(row.querySelector('.info span'), 'missing_date');
      return notice(
        source,
        [source.channels[0].id],
        text(title),
        '/article/' + board + '/detail/' + id,
        text(date)
      );
    });
  }
  if (source.id === 'handong_main') {
    return [...document.querySelectorAll('.bbs-list tr.td')].map((row) => {
      const anchor = requireValue(row.querySelector('td.title a'), 'missing_link');
      const href = requireValue(
        /^javascript:onView\('(\?mode=view&id=\d+&group=\d+)'\);?$/.exec(anchor.getAttribute('href')),
        'missing_id'
      )[1];
      const date = requireValue(row.querySelector('td.row4'), 'missing_date');
      return notice(source, [source.channels[0].id], text(anchor), href, text(date));
    });
  }
  const table = [...document.querySelectorAll('table')].find((t) =>
    [...t.querySelectorAll('thead th')].some((th) => text(th) === '제목')
  );
  requireValue(table, 'missing_table');
  const headers = [...table.querySelectorAll('thead th')].map(text);
  const rows = [...table.querySelectorAll('tbody tr')];
  return rows.flatMap((row) => {
    const cells = [...row.querySelectorAll('td')];
    if (source.id === 'seoultech_main' && headers.join('|') === '번호|제목|첨부|작성자|날짜|조회수' &&
        cells.length === 5 && cells[0].getAttribute('colspan') === '2') {
      // Promoted article: the first div holds the title, the next is a summary.
      const [heading, summary, anchor] = cells[0].children;
      const href = anchor?.getAttribute('href');
      requireValue(cells[0].children.length === 3 && heading?.localName === 'div' &&
        summary?.localName === 'div' && anchor?.matches('a.mt10') &&
        /^\?do=commonview&bnum=4691&bidx=[1-9]\d{0,19}$/.test(href), 'bad_detail_url');
      return notice(source, [source.channels[0].id], text(heading), href, text(cells[3]));
    }
    requireValue(headers.length === cells.length, 'table_changed');
    const field = (...names) => cells[headers.findIndex((h) => names.includes(h))];
    if (source.id === 'jangan_main' && field('제목')?.querySelector('span.clsdr') &&
        !field('제목').querySelector('a')) return []; // Explicitly closed, no public article.
    const anchor = tableArticleAnchor(source, field('제목'));
    const ids = route(source, row, field);
    const date =
      source.id === 'jbnu_main'
        ? row.querySelector('.etc-list li')
        : field(
            '등록일시',
            '작성일',
            '등록일',
            '작성일자',
            '날짜',
            '게시일',
            '게시일자',
            '작성일시',
            '입력일시',
            '등록일자'
          );
    const link = articleLink(source, anchor);
    const titleNode = source.id === 'hit_academic'
      ? requireValue(anchor.querySelector('.bbs-subject'), 'missing_title')
      : anchor;
    const title = titleNode.cloneNode(true);
    if (source.id === 'kau_main') requireValue(title.querySelector('ul.post_info'), 'missing_title').remove();
    title
      .querySelectorAll('.new,.txtBox01,.cate,.b-notice,.btn_S,.p-icon,.file,script,style')
      .forEach((el) => el.remove());
    return notice(source, ids, text(title), link, text(date));
  });
}

function nextListPage(source, document, pageUrl) {
  const { container, next, parameter, first, step, numbered } = source.pagination;
  const pagers = document.querySelectorAll(container);
  requireValue(pagers.length === 1, 'pagination_changed');
  const currentUrl = new URL(pageUrl);
  const current = Number(currentUrl.searchParams.get(parameter) ?? first);
  const label = String((current - first) / step + 2);
  const anchors = [...pagers[0].querySelectorAll(next)].filter((node) => {
    if (!numbered) return true;
    const visible = node.cloneNode(true);
    visible.querySelectorAll('.sound_only,.sr-only,.blind').forEach(child => child.remove());
    return text(visible) === label;
  });
  if (!anchors.length) return null;
  requireValue(anchors.length === 1 && anchors[0].localName === 'a', 'pagination_changed');
  const nextUrl = schoolURL(source, anchors[0].getAttribute('href'), { base: pageUrl });
  requireValue(nextUrl.searchParams.getAll(parameter).length === 1 &&
    nextUrl.searchParams.get(parameter) === String(current + step), 'bad_page_url');
  const expected = new URL(currentUrl);
  expected.searchParams.set(parameter, String(current + step));
  expected.searchParams.sort();
  const comparison = new URL(nextUrl);
  comparison.searchParams.sort();
  requireValue(comparison.href === expected.href, 'bad_page_url');
  return nextUrl.href;
}

export function parsePage(source, body, pageUrl = source.url) {
  try {
    requireValue(
      source.adapter === 'json' || !/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(
        body.slice(0, 4096)
      ),
      'blocked'
    );
    const document = source.adapter === 'html' ? parseHTML(body).document : null;
    if (document) {
      const robotTags = document.querySelectorAll('meta[name]');
      requireValue(![...robotTags].some((tag) =>
        /^univnoti$/i.test(tag.getAttribute('name')) &&
        /\b(noindex|nofollow|none)\b/i.test(tag.getAttribute('content') ?? '')
      ), 'blocked');
    }
    const json = source.adapter === 'json' ? JSON.parse(body) : null;
    const items = source.adapter === 'json'
      ? (() => {
        const data = json, helpers = { notice, schoolURL, text, requireValue };
        return parseCheongju(source, data, helpers, pageUrl) ??
          parseDirectoryJson(source, data, helpers, pageUrl) ??
          parseRound3Json(source, data, helpers) ??
          parseFormJson(source, data, helpers) ?? parseTransportJson(source, data, helpers) ??
          parseRound5College1Json(source, data, helpers) ??
          parseRound5College2aJson(source, data, helpers) ??
          parseRound5EnrichJson(source, data, helpers) ??
          parseRound5Final2Json(source, data, helpers) ??
          parseRound6B2Json(source, data, helpers) ??
          parseRound6B3Json(source, data, helpers) ??
          parseRound6B5Json(source, data, helpers) ??
          parseRound6B6Json(source, data, helpers) ??
          parseEmbeddedJson(source, data, helpers);
      })()
      : document ? parseHtml(source, document, body) : parseRss(source, body);
    requireValue(items.length > 0 && items.length <= 200, 'unexpected_count');
    const unique = new Map();
    mergeNotices(unique, items);
    return {
      items: [...unique.values()],
      nextUrl: !source.pagination ? null : document ? nextListPage(source, document, pageUrl) :
        nextDirectoryJsonPage(source, json, pageUrl, requireValue),
    };
  } catch (e) {
    if (e instanceof SourceError) throw e;
    throw new SourceError('invalid_list');
  }
}

export function parseList(source, body) {
  return parsePage(source, body).items;
}
