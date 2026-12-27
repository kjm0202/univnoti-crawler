import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import catalog from '../sources.json' with { type: 'json' };
import { parsePage } from '../src/parser.js';
import { readSource } from '../src/fetch.js';

const source = id => catalog.find(s => s.id === id);
const fixture = (id, ext = 'html') => readFileSync(new URL('./fixtures/' + id + '.' + ext, import.meta.url), 'utf8');
const parse = (id, body) => parsePage(source(id), body).items;

test('promoted SeoulTech row keeps its title and date, excludes summary, rejects mismatched board', () => {
  const id = 'seoultech_main';
  const page = fixture(id).replace('<tbody>', `<tbody><tr class="body_tr">
    <td colspan="2"><div>추가 공지</div><div>비공개 요약</div>
      <a class="mt10" href="?do=commonview&amp;bnum=4691&amp;bidx=999">자세히 보기</a></td>
    <td></td><td></td><td>2026-12-15</td><td>1</td></tr>`);
  const items = parse(id, page);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '추가 공지');
  assert.equal(items[0].published_at, '2026-12-15');
  assert.throws(() => parse(id, page.replace('bnum=4691', 'bnum=9999')), /bad_detail_url/);
});

test('Jangan skips only explicitly closed articles without a public link', () => {
  const id = 'jangan_main';
  const page = fixture(id).replace('<tbody>', '<tbody><tr><td></td><td><span class="clsdr">비공개</span></td><td></td><td></td><td></td></tr>');
  assert.deepEqual(parse(id, page), parse(id, fixture(id)));
  assert.throws(() => parse(id, page.replace('clsdr', 'other')), /missing_link/);
});

for (const id of ['sungshin_main','sungshin_employment','sungshin_recruit','sungshin_scholarship']) {
  test(id + ' leaves academic announcements on their own board', () => {
    const page = fixture(id).replace('<tbody>', `<tbody><tr class="headline">
      <td class="_artclTdNum"><span class="_artclTnotice"></span></td>
      <td class="_artclTdTitle"><a class="artclLinkView" href="/bbs/main_kor/3181/101/artclView.do"><strong>전교 공지</strong></a></td>
      <td class="_artclTdRdate">2026-12-19</td></tr>`);
    assert.deepEqual(parse(id, page), parse(id, fixture(id)));
    assert.throws(() => parse(id, page.replace('headline', 'standard')), /bad_detail_url/);
    assert.throws(() => parse(id, page.replace('3181/101','9999/101')), /bad_detail_url/);
  });
}
for (const [id, tag] of [['gangdong_bid','BID'],['gangdong_recruitment','IMPL']]) {
  test(id + ' validates the board marker on pinned links', () => {
    const page = fixture(id).replace("fn_goView('900001')", "fn_goView('900001', 'DAE_NOTICE_" + tag + "')");
    const first = parse(id, page)[0];
    assert.equal(new URL(first.original_url).searchParams.get('notice'), 'DAE_NOTICE_' + tag);
    assert.equal(first.canonical_key, parse(id, fixture(id))[0].canonical_key);
    assert.throws(() => parse(id, page.replace('DAE_NOTICE_', 'OTHER_')), /bad_detail_url/);
  });
}
test('Hongik accepts known graduate links, omits separately subscribed rows and rejects other paths', () => {
  const id = 'hongik_main';
  const page = fixture(id).replace(/href="[^"]+"/, 'href="/kr/education/notice-grad.do?mode=view&amp;articleNo=800001&amp;noCat=742"');
  assert.equal(parse(id, page)[0].title, parse(id, fixture(id))[0].title);
  for (const cat of ['381', '383']) {
    const item = parse(id, page.replace('742', cat))[0];
    assert.equal(item.original_url, parse(id, page)[0].original_url.replace('742', cat));
  }
  assert.equal(parse(id, page.replace('742','379')).length, parse(id, page).length - 1);
  assert.throws(() => parse(id, page.replace('742','382')), /bad_detail_url/);
  assert.throws(() => parse(id, page.replace('742','123')), /bad_detail_url/);
  assert.throws(() => parse(id, page.replace('notice-grad','unknown')), /bad_detail_url/);
});
test('CNTU uses the desktop date only in a verified pinned row', () => {
  const id = 'cntu_main';
  const page = fixture(id).replace('<ul>', '<ul class="notice">')
    .replace('m_dating', 'W13 m-br').replace('</ul>', '<li>0</li></ul>');
  assert.deepEqual(parse(id, page), parse(id, fixture(id)));
  assert.throws(() => parse(id, page.replace('notice', 'ordinary')), /missing_date/);
  assert.throws(() => parse(id, page.replace('W13', 'W12')), /missing_date/);
  assert.throws(() => parse(id, page.replace('<li>0</li>', '')), /missing_date/);
  assert.throws(() => parse(id, page.replace('2026/12/11', '12/11')), /missing_date/);
  assert.throws(() => parse(id, page.replace('2026/12/11', '2026/02/30')), /bad_date/);
});
test('DHU uses visible text only when it exactly reconstructs a split tooltip', () => {
  const id = 'dhu_main';
  const title = "합성 게시글 '예시' 안내 ☆";
  const page = fixture(id).replace('title="합성 게시글 첫째">합성 게시글 첫째', "title='" + title + "'>" + title);
  assert.deepEqual(parse(id, page)[0], { ...parse(id, fixture(id))[0], title });
  assert.throws(() => parse(id, page.replace('예시', '불일치')), /bad_title/);
  assert.throws(() => parse(id, page.replace('☆\'>', '☆\' data-id="1">')), /bad_title/);
  assert.throws(() => parse(id, fixture(id).replace('첫째', '둘째')), /bad_title/);
});
test('DNUE ignores only the plain title row without an article link', () => {
  const id = 'dnue_main';
  const row = `<tr><td class="num">121</td><td class="subject"><p class="stitle"><span>알림</span></p></td>
    <td class="writer">담당부서</td><td class="date">2026.12.26</td><td class="cnt">2</td></tr>`;
  const page = fixture(id).replace('<tbody>', '<tbody>' + row);
  assert.deepEqual(parse(id, page), parse(id, fixture(id)));
  assert.throws(() => parse(id, page.replace('<span>', '<span onclick="view()">')), /layout_changed/);
  assert.throws(() => parse(id, page.replace('<span>알림</span>', '알림')), /layout_changed/);
  assert.throws(() => parse(id, page.replace('writer', 'other')), /layout_changed/);
  assert.throws(() => parse(id, page.replace(/<tbody>.*<\/tbody>/s, '<tbody>' + row + '</tbody>')), /unexpected_count/);
});
for (const [id, external] of [
  ['ks_main','https://apps.ks.ac.kr/profappl/servlet/profappl1.Manager?cmd=notice'],
  ['ks_main','https://apps.ks.ac.kr/eprofappl/eprofappl/index.jsp'],
  ['inje_main','https://cms.inje.ac.kr/ilac/community/notice.do?mode=view'],
]) {
  test(id + ' omits a reviewed outside referral without trusting new destinations ' + external, () => {
    const page = fixture(id).replace(/href="[^"]*(?:800001|910001)[^"]*"/g, 'href="' + external + '"');
    assert.deepEqual(parse(id, page), parse(id, fixture(id)).slice(1));
    assert.throws(() => parse(id, page.replace(external, 'https://untrusted.example/article')), /untrusted_url/);
  });
}
test('GCH expanded byte limit is bounded and specific to the verified list', async () => {
  const read = (id, size) => readSource(source(id), {}, async () =>
    new Response(fixture('gch_career', 'json') + ' '.repeat(size), {headers:{'content-type':'application/json'}}));
  assert.ok((await read('gch_career', 2100000)).items.length);
  await assert.rejects(read('gch_career', 4000000), /too_large/);
  await assert.rejects(read('tw_main', 2100000), /too_large/);
});
