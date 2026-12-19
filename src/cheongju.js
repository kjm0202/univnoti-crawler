import { decode } from 'html-entities';
import { SourceError } from './parser.js';

// The university replaced its combined hiring board with faculty, staff
// and assistant tabs. Keep the existing subscription and the public links.
const origin = 'https://www.cju.ac.kr';
const board = (id, menu) => Object.freeze({
  id,
  list: origin + '/bbs/www/' + id + '/artclList.do',
  page: origin + '/www/' + menu + '/subview.do',
});
const routes = new Map([
  ['cju_main', Object.freeze([board(440, 2736)])],
  ['cju_jobs', Object.freeze([board(589, 2868), board(590, 2869), board(591, 2870)])],
]);

export function cheongjuLists(source) {
  const tabs = routes.get(source.id);
  if (!tabs || source.adapter === 'html') return null;
  if (source.university_id !== '청주대학교' || source.adapter !== 'json' ||
      source.url !== tabs[0].list || source.board_url !== tabs[0].page ||
      source.allowed_hosts?.length !== 1 || source.allowed_hosts[0] !== 'www.cju.ac.kr' ||
      source.channels?.length !== 1 || source.channels[0]?.id !== source.id ||
      source.request || source.pagination) throw new SourceError('unverified_list_route');
  return tabs;
}

export function cheongjuTab(source, url) {
  const tabs = cheongjuLists(source);
  if (!tabs) return null;
  const tab = tabs.find(t => t.list === url);
  if (!tab) throw new SourceError('bad_page_url');
  return tab;
}

export function checkCheongjuIdentity(source, url) {
  const tabs = cheongjuLists(source);
  if (!tabs) return false;
  if (url.href === source.url) return true;
  const match = /^\/bbs\/www\/(\d+)\/[1-9]\d{0,15}\/artclView\.do$/.exec(url.pathname);
  if (url.origin !== origin || url.search || url.hash || !match ||
      !tabs.some(t => String(t.id) === match[1])) throw new SourceError('bad_detail_url');
  return true;
}

export function parseCheongju(source, data, { notice, requireValue }, pageUrl) {
  const tab = cheongjuTab(source, pageUrl);
  if (!tab) return null;
  const pinned = data?.topArtclList ?? [];
  requireValue(Array.isArray(pinned) && Array.isArray(data?.artclList), 'invalid_list');
  return [...pinned, ...data.artclList].flatMap(row => {
    requireValue(row?.siteId === 'www' && row.setupSeq === tab.id, 'bad_detail_url');
    // Never retain the supplied author, body, access tokens or attachment information.
    if (row.aprvYn !== 'Y' || ['clsdrYn', 'secretYn', 'trshYn', 'pstgYn', 'pstgSttus', 'blindYn']
      .some(key => row[key] !== 'N')) return [];
    requireValue(Number.isSafeInteger(row.artclSeq) && row.artclSeq > 0, 'bad_detail_url');
    requireValue(typeof row.sj === 'string' && !/<[^>]*>/.test(row.sj), 'bad_title');
    requireValue(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(row.regDt), 'bad_date');
    const href = origin + '/bbs/www/' + tab.id + '/' + row.artclSeq + '/artclView.do';
    return notice(source, [source.id], decode(row.sj), href, row.regDt);
  });
}
