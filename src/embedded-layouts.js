import { decode } from 'html-entities';

// These endpoints and detail routes were read from the schools' public menu
// pages and their list-rendering code. No page scripts are evaluated.
const numericId = (value, requireValue) => {
  requireValue(
    (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)) ||
      (typeof value === 'number' && Number.isSafeInteger(value) && value > 0),
    'missing_id'
  );
  return String(value);
};
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function dateValue(value, requireValue) {
  return requireValue(typeof value === 'string' && value.trim(), 'missing_date');
}

function titleValue(value, requireValue) {
  requireValue(typeof value === 'string', 'bad_title');
  return decode(value);
}

function exactJsonSource(source, endpoint, board, { schoolURL, requireValue }) {
  const actual = schoolURL(source, source.url);
  const expected = new URL(endpoint);
  actual.searchParams.sort();
  expected.searchParams.sort();
  requireValue(actual.href === expected.href && source.board_url === board, 'json_source_mismatch');
}

export function parseEmbeddedJson(source, data, helpers) {
  const { notice, requireValue } = helpers;
  requireValue(record(data), 'bad_json_schema');
  const channels = [source.channels[0].id];
  switch (source.id) {
    case 'ssc_main': {
      exactJsonSource(source,
        'https://www.ssc.ac.kr/board/templetList/search?page=1&pageSize=10&boardId=SSC_NOTICE&postNo=&searchDiv=&searchWord=',
        'https://www.ssc.ac.kr/plaza/sub040701', helpers);
      requireValue(data.status === true && data.code === 0 && record(data.data) &&
        Array.isArray(data.data.list), 'bad_json_schema');
      return data.data.list.map((item) => {
        requireValue(record(item) && item.boardId === 'SSC_NOTICE', 'bad_json_schema');
        const id = numericId(item.postNo, requireValue);
        // The site encodes public navigation parameters, not a session token.
        // Fix list navigation fields so the same post has one permanent identity.
        const query = 'page=1&pageSize=10&boardId=SSC_NOTICE&postNo=' + id + '&searchDiv=&searchWord=';
        const url = new URL('/plaza/sub040701_view', source.board_url);
        url.searchParams.set('query', Buffer.from(encodeURI(query)).toString('base64'));
        return notice(source, channels, titleValue(item.postTitle, requireValue), url.href,
          dateValue(item.regDateYmd, requireValue));
      });
    }
    case 'scu_academic': {
      exactJsonSource(source, 'https://www.scu.ac.kr/api/board/academic-notice?page=1&size=10',
        'https://www.scu.ac.kr/community/academic-notice', helpers);
      requireValue(data.success === true && record(data.data) && Array.isArray(data.data.content),
        'bad_json_schema');
      return data.data.content.map((item) => {
        requireValue(record(item), 'bad_json_schema');
        const id = numericId(item.id, requireValue);
        return notice(source, channels, titleValue(item.title, requireValue),
          '/community/academic-notice/' + id, dateValue(item.date, requireValue));
      });
    }
    case 'taejae_main': {
      exactJsonSource(source, 'https://taejae.ac.kr/api/public/v1/boards/notices?page=0&size=10',
        'https://www.taejae.ac.kr/notices', helpers);
      requireValue(Array.isArray(data.content) && data.number === 0 &&
        Number.isInteger(data.totalElements) && data.totalElements >= 0, 'bad_json_schema');
      return data.content.map((item) => {
        requireValue(record(item) && item.boardType === 'NOTICE', 'bad_json_schema');
        const id = numericId(item.id, requireValue);
        const title = typeof item.titleKo === 'string' && item.titleKo.trim() ? item.titleKo : item.titleEn;
        return notice(source, channels, titleValue(title, requireValue),
          new URL('/notices/' + id, source.board_url).href, dateValue(item.createdAt, requireValue));
      });
    }
    default:
      requireValue(false, 'unsupported_json_source');
  }
}

const htmlLayouts = new Map([
  ['dongyang_main', {
    rows: 'table.board-table.horizon1 tbody tr',
    title: 'td.td-subject a strong',
    link: 'td.td-subject a',
    date: 'td.td-date',
    route: (url) => /^\/bbs\/dmu\/677\/\d+\/artclView\.do$/.test(url.pathname),
  }],
  ['gwangju_main', {
    rows: '.board_list table tbody tr',
    title: 'td.t_title .title a',
    date: 'td.t_date',
    route: (url) => url.pathname === '/bbs/' && url.searchParams.get('b_id') === 'gwangju_notice_no'
      && url.searchParams.get('site') === 'gwangju' && url.searchParams.get('type') === 'view'
      && /^\d+$/.test(url.searchParams.get('bs_idx') ?? ''),
  }],
]);

export function parseEmbeddedHtml(source, document, { notice, schoolURL, text, requireValue }) {
  const layout = htmlLayouts.get(source.id);
  if (!layout) return null;
  return [...document.querySelectorAll(layout.rows)].map((row) => {
    const anchor = requireValue(row.querySelector(layout.link ?? layout.title), 'missing_link');
    const link = anchor.getAttribute('href');
    requireValue(layout.route(schoolURL(source, link, { stripSession: true })), 'bad_detail_url');
    const title = requireValue(row.querySelector(layout.title), 'missing_title').cloneNode(true);
    const date = requireValue(row.querySelector(layout.date), 'missing_date').cloneNode(true);
    for (const node of [title, date]) {
      node.querySelectorAll('.new, .hide, .blind, .sr-only, img, script, style').forEach((child) => child.remove());
    }
    return notice(source, [source.channels[0].id], text(title), link,
      dateValue(text(date), requireValue));
  });
}
