// These sites explicitly display YY.MM.DD. Their official histories
// establish the lower bounds below; original display dates and explicit full
// years were also reviewed before adding their descriptors to the catalog.
// A year is expanded only when exactly one candidate is possible in that
// institution's lifetime. There is no global century pivot or 'today' fallback.
const policies = new Map([
  ['sdu_main', { school: '서울디지털대학교', host: 'www.sdu.ac.kr', from: 2000 }],
  ['yc_main', { school: '연암공과대학교', host: 'www.yc.ac.kr', from: 1973 }],
  ['yuhan_main', { school: '유한대학교', host: 'www.yuhan.ac.kr', from: 1977 }],
  ['u1_main', { school: '유원대학교', host: 'www.u1.ac.kr', path: '/u1/community/common.do', from: 1993 }],
  ['u1_academic', { school: '유원대학교', host: 'www.u1.ac.kr', path: '/u1/community/academic.do', from: 1993 }],
  ['sw_main', { school: '성운대학교', host: 'sw.ac.kr', path: '/sw/promotion/notice.do', from: 1992 }],
  ['kangnam_main', { school: '강남대학교', host: 'web.kangnam.ac.kr', path: '/menu/f19069e6134f8f8aa7f689a4a675e66f.do', from: 1946 }],
]);

export function reviewedDate(source, input, requireValue, now = Date.now()) {
  const policy = policies.get(source.id);
  if (!policy || source.university_id !== policy.school || new URL(source.url).hostname !== policy.host) return input;
  if (policy.path && (new URL(source.url).pathname !== policy.path || new URL(source.url).search)) return input;
  const match = typeof input === 'string' && /^(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})\.?$/.exec(input.trim());
  if (!match) return input;
  const through = new Date(now + 9 * 3600_000).getUTCFullYear() + 1;
  const candidates = [];
  for (let century = Math.floor(policy.from / 100); century <= Math.floor(through / 100); century++) {
    const year = century * 100 + Number(match[1]);
    if (year >= policy.from && year <= through) candidates.push(year);
  }
  requireValue(candidates.length === 1, 'ambiguous_short_date');
  return `${candidates[0]}-${match[2]}-${match[3]}`;
}
