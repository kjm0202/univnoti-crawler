import { randomUUID } from 'node:crypto';
import { heartbeat } from './delivery-lease.js';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { paginationKey, schoolURL, SourceError } from './parser.js';
import { protectSchoolRequests, readSource, waitAtLeast } from './fetch.js';
import { cheongjuLists } from './cheongju.js';
import { validateSourceRequest } from './source-request.js';
import { isDirectoryJsonPagination } from './directory-layouts.js';

const validId = (value) => typeof value === 'string' && /^[a-z0-9_-]{1,80}$/.test(value);
const label = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 128;

export function validateSources(sources) {
  const ids = new Set(),
    channels = new Set();
  if (!Array.isArray(sources) || !sources.length) throw new SourceError('no_sources');
  for (const source of sources) {
    const { id, channels: list, adapter, group, allowed_hosts: hosts, pagination } = source;
    if (
      !validId(id) ||
      ids.has(id) ||
      !Array.isArray(list) ||
      !list.length ||
      !label(source.university_id) ||
      !label(source.label) ||
      !Array.isArray(hosts) ||
      !hosts.length ||
      !hosts.every((h) => /^(?:[a-z0-9-]+\.)+(kr|edu|ac)$/.test(h) ||
        (source.university_id === '남서울대학교' && h === 'www.namseoul.net')) ||
      !['rss', 'html', 'json'].includes(adapter) ||
      ![undefined, 'campus', 'category'].includes(group) ||
      (!group && list.length > 1) ||
      (group && adapter !== 'html') ||
      !URL.canParse(source.url) ||
      (source.board_url && !URL.canParse(source.board_url))
    ) {
      throw new SourceError('bad_source');
    }
    const url = schoolURL(source, source.url);
    if (source.board_url) schoolURL(source, source.board_url);
    validateSourceRequest(source);
    cheongjuLists(source);
    if (source.max_bytes !== undefined && (!Number.isInteger(source.max_bytes) ||
        source.max_bytes < 2_000_000 || source.max_bytes > 8_000_000)) {
      throw new SourceError('bad_source_limit');
    }
    if (source.identity !== undefined && (source.identity !== 'gnuboard' || adapter !== 'html' ||
        !/\/board\.php$/.test(url.pathname) || !/^[a-zA-Z0-9_]+$/.test(url.searchParams.get('bo_table') ?? '') ||
        url.searchParams.has('wr_id'))) throw new SourceError('bad_identity');
    if (pagination !== undefined) {
      const { container, next, parameter, first, step, numbered } = pagination ?? {};
      if (adapter === 'json') {
        if (!isDirectoryJsonPagination(source)) throw new SourceError('bad_pagination');
      } else if (
        adapter !== 'html' || url.hash || !label(container) || !label(next) ||
        typeof parameter !== 'string' || !paginationKey.test(parameter) ||
        !Number.isInteger(first) || first < 0 || first > 1 ||
        !Number.isInteger(step) || step < 1 || step > 100 ||
        (numbered !== undefined && typeof numbered !== 'boolean') ||
        (url.searchParams.has(parameter) &&
          (url.searchParams.getAll(parameter).length !== 1 || url.searchParams.get(parameter) !== String(first)))
      ) {
        throw new SourceError('bad_pagination');
      }
    }
    if (
      (group === 'campus' && (!list.some((c) => !c.campus && c.label === '공통') || list.length > 5)) ||
      (group === 'category' && !list.some((c) => c.label === '기타')) ||
      new Set(list.map((c) => c.label)).size !== list.length
    ) {
      throw new SourceError('invalid_group');
    }
    ids.add(id);
    for (const channel of list) {
      if (
        !validId(channel.id) ||
        channels.has(channel.id) ||
        !label(channel.label) ||
        !label(channel.category) ||
        (channel.campus != null && !label(channel.campus))
      ) {
        throw new SourceError('bad_channel');
      }
      channels.add(channel.id);
    }
  }
  return { sources: ids.size, channels: channels.size };
}

async function rpc(db, name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error('database_error');
  return data;
}

// Group by host, not by board. A university with eight lists never gets a burst of eight requests.
export async function collect({
  sources,
  db,
  fetcher,
  wait = waitAtLeast,
  log = console.log,
  collectUntil = Infinity,
  respectRobots = false,
}) {
  const safeFetch = protectSchoolRequests(fetcher, wait, collectUntil, { respectRobots });
  const approvals = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from('crawl_sources')
      .select('id,url,board_url,allowed_hosts,request_config,etag,last_modified,retry_at,last_checked_at,last_success_at,last_error')
      .eq('active', true)
      .order('id')
      .range(offset, offset + 499);
    if (error) throw new Error('source_read_failed');
    approvals.push(...data);
    if (data.length < 500) break;
  }
  // During outages, give unseen and least recently checked lists priority on the next run.
  approvals.sort((a, b) => (Date.parse(a.last_checked_at) || 0) - (Date.parse(b.last_checked_at) || 0));
  const configs = new Map(sources.map((src) => [src.id, src]));
  const groups = new Map();
  const throttledHosts = new Set();
  let failed = 0,
    checked = 0,
    queued = 0;
  for (const state of approvals) {
    const source = configs.get(state.id);
    // A changed endpoint needs catalog sync and explicit reapproval before it is contacted.
    if (
      !source ||
      source.url !== state.url ||
      JSON.stringify(source.allowed_hosts) !== JSON.stringify(state.allowed_hosts) ||
      !isDeepStrictEqual(source.request ?? null, state.request_config ?? null) ||
      ((source.request || cheongjuLists(source)) && source.board_url !== state.board_url)
    ) {
      failed++;
      log({ id: state.id, reason: 'source_mismatch' });
      continue;
    }
    const host = new URL(source.url).hostname;
    if (Date.parse(state.retry_at) > Date.now()) {
      if (state.last_error === 'rate_limited') throttledHosts.add(host);
      continue;
    }
    if (!groups.has(host)) groups.set(host, []);
    groups.get(host).push({ source, state });
  }
  const jobs = groups.entries();
  let timedOut = false;
  async function worker() {
    for (const [host, group] of jobs) {
      if (throttledHosts.has(host)) continue;
      for (const { source, state } of group) {
        if (Date.now() >= collectUntil) {
          timedOut = true;
          return;
        }
        const id = source.id;
        const start = Date.now();
        try {
          const page = await readSource(source, state, safeFetch, wait);
          if (Date.now() >= collectUntil) throw new SourceError('collection_budget_exhausted');
          let created = 0;
          if (page.unchanged) {
            await rpc(db, 'mark_source_unchanged', { p_source_id: id });
          } else {
            created = await rpc(db, 'ingest_source', {
              p_source_id: id,
              p_items: page.items,
              p_etag: page.etag,
              p_last_modified: page.last_modified,
            });
          }
          queued += created;
          checked++;
          log({
            id,
            bytes: page.bytes,
            ms: Date.now() - start,
            items: page.items?.length ?? 0,
            queued: created,
          });
        } catch (error) {
          const reason = error instanceof SourceError ? error.message : 'ingest_failed';
          if (reason === 'collection_budget_exhausted') {
            timedOut = true;
            return;
          }
          failed++;
          log({ id, reason, ms: Date.now() - start });
          try {
            await rpc(db, 'report_source_failure', { p_source_id: id, p_reason: reason });
          } catch {
            log({ id, reason: 'failure_report_error' });
          }
          if (['blocked', 'rate_limited'].includes(reason)) break;
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, groups.size) }, worker));
  if (timedOut) {
    failed++;
    log({ reason: 'collection_budget_exhausted' });
  }
  return { failed, checked, queued };
}

const pushLifetime = 60 * 60_000;

function truncate(value, maxChars) {
  return [...value].slice(0, maxChars).join('');
}

export function buildMessage({ notice_id, title, school_name, board_name, channel_ids }, now = Date.now()) {
  const ids = [...new Set(channel_ids)];
  if (ids.length < 1 || ids.length > 5 || !ids.every(validId) || !/^\d+$/.test(String(notice_id))) {
    throw new SourceError('bad_target');
  }
  const topics = ids.map((id) => 'univ_' + id);
  const target =
    topics.length === 1
      ? { topic: topics[0] }
      : { condition: topics.map((name) => "'" + name + "' in topics").join(' || ') };
  const tag = 'notice-' + notice_id;
  // Do not expose a title containing a likely personal number or address on the lock screen.
  const display = /[\w.+-]+@|\d{7,}|01\d[ .-]\d{3,4}[ .-]\d{4}|\d{6}-\d{7}/.test(title)
    ? '새 공지가 등록되었습니다.'
    : title;
  const result = {
    ...target,
    data: { notice_id: String(notice_id) },
    notification: {
      title: truncate([school_name, board_name].filter(Boolean).join(' · '), 64),
      body: truncate(display, 160),
    },
    android: { priority: 'high', ttl: pushLifetime, notification: { tag } },
    apns: {
      headers: {
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'apns-collapse-id': tag,
        'apns-expiration': String(Math.floor((now + pushLifetime) / 1000)),
      },
      payload: { aps: { sound: 'default' } },
    },
  };
  if (Buffer.byteLength(JSON.stringify(result)) > 1800)
    result.notification.body = '새 공지가 등록되었습니다.';
  return result;
}

async function acknowledge(db, id, error, wait) {
  // Retry the database acknowledgement only. The push may already be accepted.
  for (let i = 0; ; i++) {
    try {
      await rpc(db, 'finish_notification', { p_notice_id: id, p_error: error });
      return;
    } catch {
      if (i === 2) throw new Error('ack_failed');
      await wait(250 * 2 ** i);
    }
  }
}

// Re-read the head after receipts commit. OFFSET would skip rows because
// successful sends and failures in backoff disappear from the next query.
const pageSize = 200;

export async function deliver({ db, messaging, wait = delay, lease, log = () => {} }) {
  const attempted = new Map();
  const failed = new Set();
  let sent = 0;
  for (;;) {
    await lease?.check();
    const pending = await rpc(db, 'pending_notifications', { p_limit: pageSize });
    if (!pending.length) {
      // Include failures still in SQL backoff. A membership change or an
      // invalid target must not hold up delivery to other valid channels.
      const retry = lease ? await lease.check(true) : null;
      if (retry === null) return { sent, failed: failed.size };
      log({ delivery: 'retry_wait', wait_ms: retry, sent, failed: failed.size });
      for (let remaining = retry; remaining > 0;) {
        const step = Math.min(remaining, 60_000);
        await wait(step);
        remaining -= step;
        await lease.check();
      }
      continue;
    }
    const fresh = pending.filter(({ notice_id, attempt = 0 }) => {
      const id = String(notice_id);
      const previous = attempted.get(id);
      if (previous !== undefined && (!failed.has(id) || attempt <= previous)) return false;
      attempted.set(id, attempt);
      return true;
    });
    // A successful receipt must vanish from the queue. Refuse an endless
    // loop or a second send if the database returns the identical snapshot.
    if (!fresh.length) throw new SourceError('delivery_stalled');
    for (let start = 0; start < fresh.length; start += 25) {
      await lease?.check();
      const batch = fresh.slice(start, start + 25);
      const outcomes = await sendBatch(db, messaging, wait, batch);
      for (const [id, error] of outcomes) {
        if (error) failed.add(String(id));
        else {
          failed.delete(String(id));
          sent++;
        }
      }
    }
    log({ delivery: 'page_recorded', sent, failed: failed.size });
    // Even a short last page must be followed by an empty read.
  }
}

function failureCode(error) {
  // Invalid credentials, topics or payloads need operator action. Backoff
  // is for provider throttling, transport failures and transient errors.
  return /^(?:messaging\/(?:invalid-argument|invalid-payload|invalid-recipient|authentication-error|mismatched-credential|invalid-apns-credentials|third-party-auth-error)|app\/invalid-credential)$/.test(error?.code)
    ? 'fcm_rejected' : 'fcm_error';
}

async function sendBatch(db, messaging, wait, batch) {
  const valid = [],
    outcomes = new Map();
  for (const item of batch) {
    try {
      valid.push({ item, message: buildMessage(item) });
    } catch {
      outcomes.set(item.notice_id, 'bad_message');
    }
  }
  if (valid.length) {
    let responses;
    try {
      ({ responses } = await messaging.sendEach(valid.map((v) => v.message)));
    } catch (error) {
      responses = valid.map(() => ({ error }));
    }
    for (const [i, { item }] of valid.entries()) {
      const response = responses[i];
      outcomes.set(item.notice_id, response?.success ? null : failureCode(response?.error));
    }
  }
  // Keep database connections bounded and finish all acknowledgements before releasing the lease.
  let ackFailed = false;
  for (let i = 0; i < batch.length; i += 5) {
    const results = await Promise.allSettled(
      batch.slice(i, i + 5).map(async ({ notice_id }) => {
        const error = outcomes.get(notice_id);
        await acknowledge(db, notice_id, error, wait);
      })
    );
    if (results.some((v) => v.status === 'rejected')) ackFailed = true;
  }
  // FCM has already accepted this batch. One unavailable receipt must not skip
  // the remaining successful receipts and cause avoidable resend on recovery.
  // Do not send a new batch while any receipt remains uncertain.
  if (ackFailed) throw new SourceError('ack_failed');
  return outcomes;
}

// The Edge Function claims at most 500 membership updates. One full response
// does not establish that the next affected channel is ready to receive FCM.
// Only the database decides which jobs are due or safe to claim.
async function syncTopics(db, lease) {
  let processed = 0, failed = 0;
  for (;;) {
    await lease.check();
    const { data, error } = await db.functions.invoke('sync-topics', { body: {} });
    const count = data?.processed ?? 0;
    const retry = data?.failed ?? 0;
    if (error || data?.ok !== true || !Number.isSafeInteger(count) ||
        count < 0 || count > 500 || !Number.isSafeInteger(retry) || retry < 0 || retry > count) {
      throw new SourceError('topic_sync_failed');
    }
    processed += count;
    failed += retry;
    if (count < 500) return { processed, failed };
  }
}

export async function runPipeline(args) {
  const { db, fetcher, log = console.log } = args;
  const p_owner = randomUUID();
  if (!(await rpc(db, 'acquire_crawler_lease', { p_owner }))) return { skipped: true, failed: 0 };
  const lease = heartbeat(db, p_owner, args);
  try {
    let collection = { failed: 1, queued: 0, checked: 0 };
    if (fetcher) {
      try {
        collection = await collect(args);
      } catch {
        log({ reason: 'collection_unavailable' });
      }
    } else {
      log({ reason: 'proxy_unavailable' });
    }
    // Subscription changes are handled on demand by the app's Edge Function.
    // Drain outstanding retries before sending, including when the school network is down.
    const topics = await syncTopics(db, lease);
    const delivery = await deliver({ ...args, lease, log });
    args.report?.({
      collected: collection.checked, sourceErrors: collection.failed, queued: collection.queued,
      topics: topics.processed, topicRetries: topics.failed, accepted: delivery.sent, rejected: delivery.failed,
    });
    return {
      checked: collection.checked,
      queued: collection.queued,
      sent: delivery.sent,
      failed: collection.failed + topics.failed + delivery.failed,
    };
  } finally {
    await lease.stop();
    await rpc(db, 'release_crawler_lease', { p_owner });
  }
}
