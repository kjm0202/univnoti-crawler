import { SourceError } from './parser.js';

// Only observed public list handlers support POST. Request descriptors cannot
// add credentials, cookies, arbitrary headers or general-purpose form actions.
const listHandler = /^(?:(?:\/ajaxf\/(?:FR_BBS_SVC\/BBSViewList|FrBoardSvc\/bbsViewList)|\/web\/board\/ajax\/list|\/bbs\/ajax\/boardList|\/ajax\/FR_SVC\/BBSViewList2)\.do|\/portal\/bbs\/article_list\.ajax)$/;
const forbiddenField = /password|^pwd$|csrf|token|session|cookie|auth|secret|delete|write|update|remove|upload|email|phone/i;

export function validateSourceRequest(source) {
  const request = source.request;
  if (request === undefined) {
    if (['gjcu_main','gjcu_news','gch_career'].includes(source.id) ||
        ['https://www.gjcu.ac.kr/api/getBoardList','https://career.gch.ac.kr/board/selectboardList.json'].includes(source.url)) {
      throw new SourceError('bad_source_request');
    }
    return;
  }
  const url = new URL(source.url);
  const reviewedYit = source.university_id === '여주대학교' &&
    ['info.yit.ac.kr', 'ipsi.yit.ac.kr'].includes(url.hostname) &&
    url.pathname === '/ajax/CM_BB01_SVC/CM_BB01_R01.do';
  const fields = request?.fields;
  const exactFields = expected => fields && Object.keys(fields).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => fields[key] === value);
  const gjcuCode = source.id === 'gjcu_main' ? 'C0' : source.id === 'gjcu_news' ? 'C1' : null;
  const reviewedGjcu = gjcuCode && source.university_id === '국제사이버대학교' &&
    url.href === 'https://www.gjcu.ac.kr/api/getBoardList' &&
    source.board_url === 'https://www.gjcu.ac.kr/05_uniLife/index?pageNum=1&subNum=' + (gjcuCode === 'C0' ? '1' : '2') &&
    exactFields({code: gjcuCode, pageNumber: '1', rowsPerPage: '14'});
  const reviewedGch = source.id === 'gch_career' && source.university_id === '경북보건대학교' &&
    url.href === 'https://career.gch.ac.kr/board/selectboardList.json' &&
    source.board_url === 'https://career.gch.ac.kr/board/list.do?board_type=B&view=L&idx=161&subMenuId=82&menuId=80' &&
    exactFields({idx: '161', page: '1', length: '10'});
  if ((gjcuCode || url.href === 'https://www.gjcu.ac.kr/api/getBoardList') &&
      !(reviewedGjcu && request?.encoding === 'json') ||
      (source.id === 'gch_career' || url.href === 'https://career.gch.ac.kr/board/selectboardList.json') &&
      !(reviewedGch && request?.encoding === 'form')) throw new SourceError('bad_source_request');
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!object(request) || source.adapter !== 'json' || !source.board_url ||
      request.method !== 'POST' || !(request.encoding === 'form' && (listHandler.test(url.pathname) || reviewedYit || reviewedGch) || request.encoding === 'json' && reviewedGjcu) ||
      Object.keys(request).sort().join(',') !== 'encoding,fields,method' ||
      !object(request.fields) ||
      new URL(source.board_url).origin !== new URL(source.url).origin) {
    throw new SourceError('bad_source_request');
  }
  const entries = Object.entries(request.fields);
  if (!entries.length || entries.length > 32 || entries.some(([key, value]) =>
    !/^[a-zA-Z][a-zA-Z0-9_.]{0,63}$/.test(key) || forbiddenField.test(key) ||
    typeof value !== 'string' || value.length > 512 || /[\x00-\x1f\x7f]/.test(value)) ||
    Buffer.byteLength(new URLSearchParams(entries).toString()) > 8192 ||
    // SQL also caps the stored jsonb descriptor at 8192 bytes. Pretty JSON is
    // a conservative bound including jsonb's separator whitespace, so a valid
    // client request cannot later fail seed insertion solely on JSON overhead.
    Buffer.byteLength(JSON.stringify(request, null, 1)) > 8192) {
    throw new SourceError('bad_source_request');
  }
}

export function sourceRequestOptions(source) {
  validateSourceRequest(source);
  if (!source.request) return {};
  const json = source.request.encoding === 'json';
  return {
    method: 'POST',
    body: json ? JSON.stringify({code: source.request.fields.code, pageNumber: 1, rowsPerPage: 14}) : new URLSearchParams(Object.entries(source.request.fields).sort(([a], [b]) => a.localeCompare(b))).toString(),
    headers: {
      'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: source.board_url,
      Origin: new URL(source.board_url).origin,
    },
  };
}
