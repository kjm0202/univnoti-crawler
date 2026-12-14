import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {parseList, SourceError} from '../src/parser.js';
import {parseHTML} from 'linkedom';
import {graduateOriginalMetadata, needsGraduateDates} from '../src/graduate-layouts.js';
import {readSource} from '../src/fetch.js';

const specs = [
  ['grad_ube_main', '국제뇌교육종합대학원대학교', 'https://www.ube.ac.kr/hmpg/biz/kor/bbs/NoticeBbsList.do'],
  ['grad_hyo_main', '성산효대학원대학교', 'https://www.hyo.ac.kr/sub_bachelor/notice.php'],
  ['grad_kdi_main', '한국개발연구원국제정책대학원대학교', 'https://kdischool.ac.kr/board.es?mid=a10602010000&bid=0041'],
];
const sources = specs.map(([id, university_id, url]) => ({id, university_id, url,
  label: '합성 공지', adapter: 'html', allowed_hosts: [new URL(url).hostname],
  channels: [{id, label: '합성 공지', category: '일반', campus: null}]}));
const fixture = source => readFileSync(new URL(`fixtures/${source.id}.html`, import.meta.url), 'utf8');

test('graduate boards extract synthetic title, full date and public original URL', () => {
  for (const source of sources) {
    const posts = parseList(source, fixture(source));
    assert.equal(posts.length, 1);
    assert.equal(posts[0].published_at, '2026-12-01');
    assert.ok(posts[0].title.includes('합성') || posts[0].title === 'Synthetic announcement');
    assert.equal(new URL(posts[0].original_url).hostname, new URL(source.url).hostname);
    assert.notEqual(posts[0].original_url, source.url);
    assert.deepEqual(posts[0].channel_ids, [source.id]);
  }
});

test('UBE only reconstructs the observed GET form with its fixed board', () => {
  const source = sources[0], html = fixture(source);
  const target = new URL(parseList(source, html)[0].original_url);
  assert.equal(target.pathname, '/hmpg/biz/kor/bbs/NoticeBbsView.do');
  assert.equal(target.searchParams.get('bbsSn'), '101');
  assert.equal(target.searchParams.get('bbsMastrSn'), '1');
  for (const changed of [html.replace('method="GET"', 'method="POST"'),
    html.replace('name="bbsMastrSn" value="1"', 'name="bbsMastrSn" value="2"'),
    html.replace("fnCmdViewForm('101')", "fnCmdViewForm('101');other()")]) {
    assert.throws(() => parseList(source, changed), SourceError);
  }
});

test('HYO ignores the javascript wrapper but rejects another board or offsite article', () => {
  const source = sources[1], html = fixture(source);
  assert.equal(new URL(parseList(source, html)[0].original_url).searchParams.get('number'), '101');
  for (const changed of [html.replace('b_name=UND_NTC', 'b_name=OTHER'),
    html.replace('href="?mode=view', 'href="https://outside.example/notice.php?mode=view')]) {
    assert.throws(() => parseList(source, changed), SourceError);
  }
});

test('KDI English table dates stay tied to the public notice board', () => {
  const source = sources[2], html = fixture(source);
  assert.equal(parseList(source, html)[0].title, 'Synthetic announcement');
  assert.throws(() => parseList(source, html.replace('bid=0041&amp;act=view', 'bid=9999&amp;act=view')), SourceError);
  assert.throws(() => parseList(source, html.replace('list_no=101', 'list_no=abc')), SourceError);
  assert.throws(() => parseList(source, html.replace('<th>Date</th>', '<th>Modified</th>')), SourceError);
});

test('source metadata and list location cannot activate graduate layouts for another school', () => {
  for (const source of sources) {
    assert.throws(() => parseList({...source, university_id: '다른 학교'}, fixture(source)), SourceError);
    assert.throws(() => parseList({...source, url: source.url + '&unexpected=1'}, fixture(source)), SourceError);
  }
});

const hasParentDocs = existsSync(new URL('../../docs/', import.meta.url));
const graduateCandidates = hasParentDocs
  ? JSON.parse(readFileSync(new URL('../../docs/round3-graduate-review/candidates.json', import.meta.url), 'utf8'))
  : JSON.parse(readFileSync(new URL('../sources.json', import.meta.url), 'utf8')).slice(0, 202).filter(s => s.id.startsWith('grad_'));
test('every reviewed graduate candidate has a synthetic production parser fixture', () => {
  for (const source of graduateCandidates) {
    const posts = parseList(source, fixture(source));
    assert.equal(posts.length, 1, source.id);
    assert.equal(posts[0].published_at, '2026-12-01', source.id);
    assert.ok(posts[0].title.includes('합성') || posts[0].title === 'Synthetic announcement', source.id);
    assert.ok(source.allowed_hosts.includes(new URL(posts[0].original_url).hostname), source.id);
    assert.deepEqual(posts[0].channel_ids, [source.id]);
  }
});

const igse = graduateCandidates.find(source => source.id === 'grad_igse_main');
const igseOriginal = () => readFileSync(new URL('fixtures/grad_igse_original.html', import.meta.url), 'utf8');
const metadataHelpers = {text:node=>node?.textContent.replace(/\s+/g,' ').trim()??'',
  requireValue:(value,code)=>{if(!value)throw new SourceError(code);return value;}};
test('IGSE metadata reads only the direct article title and full date, excluding views and body', () => {
  const document = parseHTML(igseOriginal()).document;
  assert.deepEqual(graduateOriginalMetadata(igse, document, metadataHelpers), {title:'합성 공지',date:'2026.12.01'});
  assert.equal(needsGraduateDates({...igse,university_id:'다른 학교'}),false);
  assert.equal(needsGraduateDates({...igse,url:igse.url+'other/'}),false);
  assert.throws(()=>graduateOriginalMetadata(igse,parseHTML(igseOriginal().replace('2026.12.01','12.01')).document,metadataHelpers),SourceError);
  assert.throws(()=>graduateOriginalMetadata(igse,parseHTML(igseOriginal().replace('class="btvHead"','class="other"')).document,metadataHelpers),SourceError);
});

test('IGSE HH:mm list rows obtain their date from the exact matching public original', async () => {
  const list = fixture(igse).replace('2026-12-01','16:01');
  assert.equal(parseList(igse,list)[0].published_at,null);
  const calls=[];
  const requester=async url=>{calls.push(url);return new Response(calls.length===1?list:igseOriginal(),{status:200,headers:{'content-type':'text/html; charset=utf-8'}});};
  const result=await readSource(igse,{},requester);
  assert.equal(result.items[0].published_at,'2026-12-01');
  assert.equal(calls.length,2);
  assert.equal(calls[1],parseList(igse,list)[0].original_url);
  let count=0;
  await assert.rejects(()=>readSource(igse,{},async()=>new Response(++count===1?list:igseOriginal().replace('합성 공지','다른 공지'),{status:200,headers:{'content-type':'text/html'}})),/metadata_mismatch/);
});

test('IGSE article identity ignores display rank and page but preserves the public URL', () => {
  const html=fixture(igse), base=parseList(igse,html)[0];
  const moved=parseList(igse,html.replace('no=101','no=202').replace('p=1','p=2'))[0];
  assert.equal(base.canonical_key,moved.canonical_key);
  assert.equal(new URL(moved.original_url).searchParams.get('no'),'202');
  assert.equal(new URL(moved.original_url).searchParams.get('p'),'2');
  assert.notEqual(base.canonical_key,parseList(igse,html.replace('IDX=101','IDX=202'))[0].canonical_key);
  assert.throws(()=>parseList(igse,html.replace('IDX=101','IDX=101&amp;IDX=101')),SourceError);
});

test('HUGS public GET article uses the matching form board and article fields', () => {
  const source={id:'grad_hugs_main',university_id:'한림국제대학원대학교',url:'https://www.hugs.ac.kr/site/board/selectBoardList.do?bbsId=BBSMSTR_000000000062',adapter:'html',allowed_hosts:['www.hugs.ac.kr'],channels:[{id:'grad_hugs_main',label:'대학원 소식',category:'일반',campus:null}]};
  const html=fixture(source), original=new URL(parseList(source,html)[0].original_url);
  assert.equal(original.pathname,'/site/board/selectBoardArticle.do');
  assert.equal(original.searchParams.get('nttId'),'101');
  for(const altered of [html.replace('name="nttId" value="101"','name="nttId" value="102"'),
    html.replace('name="bbsId" value="BBSMSTR_000000000062"','name="bbsId" value="OTHER"'),
    html.replace('action="/site/board/selectBoardArticle.do"','action="https://outside.example/article"')]) {
    assert.throws(()=>parseList(source,altered),SourceError);
  }
});
