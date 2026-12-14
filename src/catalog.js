import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';
import { parseList, SourceError } from './parser.js';
import { validateSources } from './pipeline.js';

const inventoryPath = new URL('../data/universities.csv', import.meta.url);
const domainAliasesPath = new URL('../data/domain-aliases.json', import.meta.url);
const catalogPath = fileURLToPath(new URL('../sources.json', import.meta.url));

export function readInventory(path = inventoryPath, aliasesPath = path === inventoryPath ? domainAliasesPath : null) {
  const universities = new Map();
  for (const row of parse(readFileSync(path), { bom: true, columns: true, skip_empty_lines: true })) {
    const name = row['학교명'];
    if (!name || universities.has(name)) throw new SourceError('invalid_inventory');
    const homepage = row['홈페이지 후보'];
    universities.set(name, {
      region: row['지역'],
      type: row['대학구분'],
      domain: homepage ? new URL('https://' + homepage).hostname.replace(/^www\./, '') : null,
      review: row['목록 확인 결과'],
      reviewedUrl: row['게시판 URL'],
    });
  }
  if (aliasesPath) {
    const aliases = JSON.parse(readFileSync(aliasesPath, 'utf8'));
    if (!Array.isArray(aliases)) throw new SourceError('invalid_domain_alias');
    const seen = new Set();
    for (const alias of aliases) {
      const fields = ['university_id', 'from_domain', 'host', 'source_url', 'target_url', 'checked_at'];
      if (!alias || Object.keys(alias).sort().join(',') !== fields.sort().join(',') ||
          fields.some((key) => typeof alias[key] !== 'string')) throw new SourceError('invalid_domain_alias');
      const school = universities.get(alias.university_id);
      const from = URL.parse(alias.source_url), target = URL.parse(alias.target_url);
      const key = alias.university_id + '\n' + alias.host;
      if (!school || school.domain !== alias.from_domain || seen.has(key) ||
          !from || !target || from.protocol !== 'https:' || !['http:', 'https:'].includes(target.protocol) ||
          from.username || from.password || from.port || target.username || target.password || target.port ||
          from.hash || target.hash || target.hostname !== alias.host ||
          !(from.hostname === school.domain || from.hostname.endsWith('.' + school.domain)) ||
          !(/^(?:[a-z0-9-]+\.)+(?:kr|edu|ac)$/.test(alias.host) ||
            (alias.university_id === '남서울대학교' && alias.host === 'www.namseoul.net')) ||
          !alias.checked_at.endsWith('Z') || !Number.isFinite(Date.parse(alias.checked_at))) {
        throw new SourceError('invalid_domain_alias');
      }
      seen.add(key);
      school.aliases ??= [];
      school.aliases.push(alias.host);
    }
  }
  return universities;
}

const denied = (school) => /차단|거부/.test(school.review);

// Public list reverified on 2026-12-14 (round4-access-review). Only this exact URL is exempt.
const reverifiedPaths = new Map([
  ['국립금오공과대학교', 'https://www.kumoh.ac.kr/ko/sub06_01_01_03.do'],
]);

// Review state is about a particular URL. An unavailable HTML list does not
// establish whether that school's separate RSS feed is available or approved.
export function inventoryStages(inventory, sources) {
  const configured = new Set(sources.map((s) => s.university_id));
  const domains = new Map();
  for (const { domain } of inventory.values()) domains.set(domain, (domains.get(domain) ?? 0) + 1);
  return [...inventory].map(([name, school]) => {
    const stage = configured.has(name)
      ? 'configured'
      : !school.domain
        ? 'unknown'
        : denied(school)
          ? 'denied'
          : domains.get(school.domain) > 1
            ? 'shared'
            : 'review';
    return { name, ...school, stage };
  });
}

export function regionalSummary(stages) {
  const byRegion = Object.groupBy(stages, (row) => row.region);
  return Object.keys(byRegion)
    .sort()
    .map((region) => {
      const schools = byRegion[region];
      const count = (status) => schools.filter((row) => row.stage === status).length;
      return {
        region,
        total: schools.length,
        configured: count('configured'),
        review: count('review'),
        shared: count('shared'),
        unknown: count('unknown'),
        denied: count('denied'),
      };
    });
}

const checkFields = (item, names) => {
  if (Object.keys(item).some((key) => !names.includes(key))) throw new SourceError('unknown_field');
};

export function validateCatalog(inventory, sources) {
  const { channels } = validateSources(sources);
  const urls = new Set();
  for (const source of sources) {
    checkFields(source, [
      'id',
      'university_id',
      'label',
      'url',
      'board_url',
      'allowed_hosts',
      'adapter',
      'identity',
      'max_bytes',
      'request',
      'group',
      'pagination',
      'channels',
    ]);
    if (source.pagination) {
      checkFields(source.pagination, ['container', 'next', 'parameter', 'first', 'step', 'numbered']);
    }
    for (const channel of source.channels) checkFields(channel, ['id', 'label', 'category', 'campus']);
    const school = inventory.get(source.university_id);
    if (!school) throw new SourceError('unknown_university');
    if (
      !school.domain ||
      !source.allowed_hosts.every((h) => h === school.domain || h.endsWith('.' + school.domain) || school.aliases?.includes(h))
    ) {
      throw new SourceError('review_school_domain');
    }
    if (source.adapter === 'rss' && !source.board_url && !source.url.includes('/rssList.do')) {
      throw new SourceError('rss_needs_html_board_url');
    }
    if (source.adapter === 'json' && !source.board_url) {
      throw new SourceError('json_needs_html_board_url');
    }
    const url = new URL(source.url);
    if (denied(school) && URL.canParse(school.reviewedUrl)) {
      const blocked = new URL(school.reviewedUrl);
      if (blocked.origin === url.origin && blocked.pathname === url.pathname &&
          reverifiedPaths.get(source.university_id) !== url.href) {
        throw new SourceError('blocked_list_path');
      }
    }
    if (url.hash) throw new SourceError('use_public_permanent_url');
    url.searchParams.sort();
    // Shared read-only POST handlers identify the board in validated form
    // fields. Reordering fields cannot create another source for the same list.
    const requestIdentity = source.request
      ? JSON.stringify([url.href, source.request.method,
        Object.entries(source.request.fields).sort(([a], [b]) => a.localeCompare(b))])
      : url.href;
    if (urls.has(requestIdentity)) throw new SourceError('duplicate_source_url');
    urls.add(requestIdentity);
  }
  const configured = new Set(sources.map((s) => s.university_id));
  return {
    total: inventory.size,
    configured: configured.size,
    channels,
    sources: sources.length,
    missing: [...inventory.keys()].filter((name) => !configured.has(name)),
  };
}

export function makeDraft(inventory, university_id, id, url, adapter = 'html', board_url) {
  const config = {
    id,
    university_id,
    label: '공지사항',
    url,
    board_url,
    allowed_hosts: [...new Set([url, board_url].filter(Boolean).map((u) => new URL(u).hostname))],
    adapter,
    channels: [{ id, label: '공지사항', category: '일반', campus: null }],
  };
  validateCatalog(inventory, [config]);
  return config;
}

export function checkFixture(source, fixturePath) {
  const fixture = readFileSync(fixturePath);
  if (fixture.length > 2_000_000) throw new SourceError('fixture_too_large');
  const items = parseList(source, fixture.toString('utf8'));
  const matched = new Set(items.flatMap((i) => i.channel_ids));
  return {
    count: items.length,
    matched: [...matched],
    untested: source.channels.filter((c) => !matched.has(c.id)).map((c) => c.id),
  };
}

export function verifyFixtures(sources) {
  validateSources(sources);
  let channels = 0,
    rows = 0;
  for (const source of sources) {
    const extension = { rss: 'xml', html: 'html', json: 'json' }[source.adapter];
    const fixture = new URL('../test/fixtures/' + source.id + '.' + extension, import.meta.url);
    const result = checkFixture(source, fixture);
    if (result.untested.length) throw new SourceError('fixture_missing_channel: ' + source.id);
    channels += result.matched.length;
    rows += result.count;
  }
  return { sources: sources.length, channels, rows };
}

function saveCatalog(path, sources) {
  const temp = path + '.' + randomUUID() + '.tmp';
  writeFileSync(temp, JSON.stringify(sources, null, 2) + '\n', { flag: 'wx' });
  try {
    renameSync(temp, path);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

// Only a manually supplied, offline-tested descriptor is appended. Never copy the input page.
export function addSource(path, inventory, source, fixturePath) {
  const sources = JSON.parse(readFileSync(path, 'utf8'));
  sources.push(source);
  validateCatalog(inventory, sources);
  const result = checkFixture(source, fixturePath);
  if (result.untested.length) throw new SourceError('fixture_missing_channel');
  saveCatalog(path, sources);
  return result;
}

// Verify every proposed source before writing anything. Re-running a reviewed bundle is a no-op.
export function mergeSources(path, inventory, additions, { write = false } = {}) {
  const current = JSON.parse(readFileSync(path, 'utf8'));
  validateCatalog(inventory, additions);
  const byId = new Map(current.map((source) => [source.id, source]));
  const pending = additions.filter((source) => {
    if (!byId.has(source.id)) return true;
    if (!isDeepStrictEqual(byId.get(source.id), source)) throw new SourceError('source_id_conflict');
    return false;
  });
  const merged = [...current, ...pending];
  const { configured, sources, channels } = validateCatalog(inventory, merged);
  verifyFixtures(additions);
  if (write && pending.length) saveCatalog(path, merged);
  const regions = new Set(merged.map((source) => inventory.get(source.university_id).region)).size;
  return { added: pending.length, configured, sources, channels, regions };
}

function main([command = 'summary', ...args]) {
  const inventory = readInventory();
  const sources = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const summary = validateCatalog(inventory, sources);
  switch (command) {
    case 'regions': {
      const rows = regionalSummary(inventoryStages(inventory, sources));
      console.log('지역\t대상\t설정\t검토대상\t공용주소\t주소미상\t차단목록');
      for (const row of rows) console.log(Object.values(row).join('\t'));
      console.warn('한 학교를 한 번만 셉니다. 설정 수는 운영 가능한 학교 수와 다릅니다.');
      break;
    }
    case 'fixtures':
      console.log(verifyFixtures(sources));
      break;
    case 'summary':
    case 'missing': {
      const { total, configured, channels, sources: count, missing } = summary;
      console.log(
        '조사 대상 %d곳 · 수집 설정 %d곳 · 원본 %d개 · 구독 항목 %d개',
        total,
        configured,
        count,
        channels
      );
      console.warn(
        '미설정 %d곳 · 설정 수는 실제 알림 지원 수와 다릅니다. 운영 여부는 DB에서 확인하세요.',
        missing.length
      );
      if (command === 'missing') {
        const labels = {
          unknown: '주소 확인 필요',
          shared: '캠퍼스 구분 필요',
          denied: '접근 중지',
          review: '공개 목록 검토',
        };
        for (const row of inventoryStages(inventory, sources)) {
          if (row.stage === 'configured' || (args[0] && row.region !== args[0])) continue;
          console.log(
            [row.name, row.region, row.type, row.domain ?? '주소 미상', row.review, labels[row.stage]].join(
              '\t'
            )
          );
        }
      }
      break;
    }
    case 'draft': {
      if (!args[3]) throw new SourceError('draft <학교명> <id> <목록URL> <출력.json> [html|rss|json] [게시판URL]');
      const [name, id, url, output, adapter, boardUrl] = args;
      const source = makeDraft(inventory, name, id, url, adapter, boardUrl);
      validateCatalog(inventory, [...sources, source]);
      writeFileSync(output, JSON.stringify(source, null, 2) + '\n', { flag: 'wx' });
      console.log('초안을 작성했습니다. 실제 공개 목록과 이용 조건을 검토하세요.');
      break;
    }
    case 'verify':
    case 'merge': {
      if (!args.length) throw new SourceError(command + ' <원본 묶음.json> [...]');
      const additions = args.flatMap((path) => {
        const batch = JSON.parse(readFileSync(path, 'utf8'));
        if (!Array.isArray(batch)) throw new SourceError('expected_source_array');
        return batch;
      });
      const result = mergeSources(catalogPath, inventory, additions, { write: command === 'merge' });
      console.log(result);
      console.log(
        command === 'verify'
          ? '검증만 완료했습니다. 변경 사항이 없습니다.'
          : '로컬 목록 반영을 마쳤습니다. 서버의 구독 목록도 같은 버전으로 갱신하세요.'
      );
      break;
    }
    case 'test':
    case 'add': {
      const [candidate, fixture] = args;
      if (!candidate || !fixture)
        throw new SourceError(command + ' <원본 설정.json 또는 기존 id> <모의 목록.html 또는 .xml 또는 .json>');
      const current = sources.find((s) => s.id === candidate);
      const source = current ?? JSON.parse(readFileSync(candidate, 'utf8'));
      if (!current) validateCatalog(inventory, [...sources, source]);
      if (command === 'test') {
        console.log(checkFixture(source, fixture));
      } else {
        console.log(addSource(catalogPath, inventory, source, fixture));
        console.log(
          '로컬 sources.json에만 추가했습니다. 서버의 구독 목록도 같은 버전으로 갱신하세요.'
        );
      }
      break;
    }
    default:
      throw new SourceError(
        'summary | regions | missing [지역] | draft | test | add | verify | merge | fixtures'
      );
  }
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(
      error instanceof SourceError
        ? error.message
        : '조사표, 입력 경로, JSON 형식과 출력 파일 충돌을 확인하세요.'
    );
    process.exitCode = 1;
  }
}
