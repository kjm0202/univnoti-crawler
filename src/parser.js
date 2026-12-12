import { createHash } from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { decode } from 'html-entities';
import { parseHTML } from 'linkedom';
import { parseReviewedLayout } from './reviewed-layouts.js';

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
export const paginationKey = /^(page|pg|pno|pageIndex|pageItm|article\.offset|gotoPage|currPage|currentPageNo)$/i;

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
  requireValue(
    url?.protocol === 'https:' &&
      !url.port &&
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
        /^(sid|jsessionid|phpsessid|session(?:_?id)?|(?:access_|refresh_)?token|auth|password|key_secret)$/i.test(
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

function identity(url) {
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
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
  const canonical = identity(url);
  requireValue(canonical !== identity(new URL(source.url)), 'bad_detail_url');
  const canonical_key = createHash('sha256').update(canonical).digest('hex');
  const title = rawTitle?.replace(/\s+/g, ' ').trim();
  requireValue(title && title.length <= 1000, 'bad_title');
  return { canonical_key, title, original_url, published_at: publicationDate(date), channel_ids };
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

function parseHtml(source, document) {
  const layout = cardLayouts.get(source.id);
  if (layout) return parseCards(source, document, layout);
  const reviewed = parseReviewedLayout(source, document, { notice, schoolURL, text, requireValue });
  if (reviewed) return reviewed;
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
  return rows.map((row) => {
    const cells = [...row.querySelectorAll('td')];
    requireValue(headers.length === cells.length, 'table_changed');
    const field = (...names) => cells[headers.findIndex((h) => names.includes(h))];
    const anchor = requireValue(field('제목')?.querySelector('a'), 'missing_link');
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
  const anchors = [...pagers[0].querySelectorAll(next)].filter((node) => !numbered || text(node) === label);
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
      !/contrary to the Web firewall|보안\s*정책에 의해.{0,24}(?:거부|차단)|접근이? 차단되었습니다|403 - forbidden/i.test(
        body.slice(0, 4096)
      ),
      'blocked'
    );
    const document = source.adapter === 'html' ? parseHTML(body).document : null;
    if (document) {
      const robotTags = document.querySelectorAll('meta[name]');
      requireValue(![...robotTags].some((tag) =>
        /^(robots|univnoti)$/i.test(tag.getAttribute('name')) &&
        /\b(noindex|nofollow|none)\b/i.test(tag.getAttribute('content') ?? '')
      ), 'blocked');
    }
    const items = document ? parseHtml(source, document) : parseRss(source, body);
    requireValue(items.length > 0 && items.length <= 200, 'unexpected_count');
    const unique = new Map();
    mergeNotices(unique, items);
    return {
      items: [...unique.values()],
      nextUrl: source.pagination && document ? nextListPage(source, document, pageUrl) : null,
    };
  } catch (e) {
    if (e instanceof SourceError) throw e;
    throw new SourceError('invalid_list');
  }
}

export function parseList(source, body) {
  return parsePage(source, body).items;
}
