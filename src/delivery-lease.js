import { setTimeout as delay } from 'node:timers/promises';
import { SourceError } from './parser.js';

const interval = 4 * 60_000;

// The server owns the 20-minute lease clock. Keep renewing during school
// requests, slow FCM calls, receipt writes and backoff. Never take over an
// expired lease, or start another batch after losing the current one.
export function heartbeat(db, owner, { now = Date.now, wait = delay, log = console.log } = {}) {
  let lastRenewed = now();
  let inFlight;
  let lost = false;

  async function renew(checkQueue) {
    for (let attempt = 0; ; attempt++) {
      const started = now();
      let result;
      try {
        result = await db.rpc('heartbeat_crawler_lease', {
          p_owner: owner, p_check_queue: checkQueue,
        });
      } catch {
        // Treat a lost HTTP response as unknown until the server confirms.
      }
      if (result && !result.error) {
        const state = result.data;
        if (!state || !(state.retry_ms === null ||
            (Number.isSafeInteger(state.retry_ms) && state.retry_ms >= 0))) break;
        lastRenewed = started;
        return state.retry_ms;
      }
      if (attempt === 2) break;
      await wait(1000 * 2 ** attempt);
    }
    lost = true;
    throw new SourceError('crawler_lease_lost');
  }

  async function check(checkQueue = false) {
    if (inFlight) await inFlight;
    if (lost) throw new SourceError('crawler_lease_lost');
    if (!checkQueue && now() - lastRenewed < interval) return;
    inFlight = renew(checkQueue).finally(() => { inFlight = null; });
    return inFlight;
  }

  const timer = setInterval(() => {
    if (!lost) check().catch(() => log({ reason: 'crawler_lease_lost' }));
  }, interval);
  timer.unref();
  return {
    check,
    async stop() {
      clearInterval(timer);
      await inFlight?.catch(() => {});
    },
  };
}
