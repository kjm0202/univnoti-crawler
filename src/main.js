import { createClient } from '@supabase/supabase-js';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { ProxyAgent, fetch as proxyFetch } from 'undici';
import sources from '../sources.json' with { type: 'json' };
import { readInventory, validateCatalog } from './catalog.js';
import { protectSchoolRequests, readSource } from './fetch.js';
import { runPipeline } from './pipeline.js';
import { assertMobileProject, checkPush } from './fcm.js';
import { writeRunSummary } from './run-summary.js';
import { SourceError } from './parser.js';
import { installTrustedIntermediates } from './tls-intermediates.js';

function required(name) {
  if (!process.env[name]) throw new SourceError('missing_' + name);
  return process.env[name];
}

function openProxy() {
  const url = process.env.SCHOOL_PROXY_URL;
  if (!url) return null; // Never silently fall back to a direct network request.
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(url)) throw new SourceError('invalid_local_proxy');
  return new ProxyAgent({ uri: url, requestTls: { rejectUnauthorized: true } });
}

function firebaseApp() {
  const projectId = required('FIREBASE_PROJECT_ID');
  return initializeApp({
    projectId,
    credential: cert({
      projectId,
      clientEmail: required('FIREBASE_CLIENT_EMAIL'),
      privateKey: required('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n'),
    }),
  });
}

async function run(fetcher) {
  const endpoint = required('SUPABASE_URL');
  if (!endpoint.startsWith('https://') && !/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint)) {
    throw new SourceError('invalid_endpoint');
  }
  const key = required('SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(endpoint, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: { Authorization: 'Bearer ' + key },
      fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(30_000) }),
    },
  });
  const app = firebaseApp();
  try {
    let summary;
    const stats = await runPipeline({
      sources, db, messaging: getMessaging(app), fetcher, collectUntil,
      report: result => { summary = result; },
    });
    writeRunSummary(stats.skipped ? 'skipped' : summary);
    console.log(JSON.stringify(stats));
    if (stats.failed) process.exitCode = 1;
  } catch (error) {
    writeRunSummary('interrupted');
    throw error;
  } finally {
    await deleteApp(app);
  }
}

async function main([mode, id]) {
  installTrustedIntermediates();
  const { configured, sources: count, channels } = validateCatalog(readInventory(), sources);
  if (!mode || mode === '--check') {
    console.log('Offline configuration check', { configured, sources: count, channels });
    return;
  }
  if (mode === '--check-fcm') {
    if (process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || process.env.GITHUB_REF !== 'refs/heads/main') {
      throw new SourceError('manual_fcm_check_only');
    }
    assertMobileProject(required('FIREBASE_PROJECT_ID'));
    const app = firebaseApp();
    try {
      console.log(await checkPush(getMessaging(app), required('FCM_CHECK'), required('GITHUB_RUN_NUMBER')));
    } finally {
      await deleteApp(app);
    }
    return;
  }
  const proxy = openProxy();
  const fetcher = proxy ? (url, options) => proxyFetch(url, { ...options, dispatcher: proxy }) : null;
  try {
    if (mode === '--preview') {
      const source = sources.find((s) => s.id === id);
      if (!source || !fetcher) throw new SourceError('preview_requires_source_and_proxy');
      const { items, bytes } = await readSource(source, {}, protectSchoolRequests(fetcher));
      console.log({ source: id, bytes, count: items.length });
    } else if (mode === '--run') {
      await run(fetcher);
    } else {
      throw new SourceError('usage: --check | --preview <source_id> | --run | --check-fcm');
    }
  } finally {
    await proxy?.close();
  }
}

// Only school requests are time-boxed. Keep Node alive until delivery,
// receipt persistence, lease release and SDK shutdown have all settled.
const collectUntil = Date.now() + 10 * 60_000;
try {
  await main(process.argv.slice(2));
} catch (error) {
  // Never log whole exception objects, responses, device identifiers, or credentials.
  console.error(error instanceof SourceError ? error.message : 'Crawler operation failed');
  process.exitCode = 1;
}
