import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertMobileProject, checkPush } from '../src/fcm.js';

const nonce = 'f52c39cb4ba644f9bbec6a217ba94651';

test('the production sender and the manual check require the registered project', () => {
  assert.doesNotThrow(() => assertMobileProject('univ-noti'));
  const main = fileURLToPath(new URL('../src/main.js', import.meta.url));
  const run = (mode, env) => execFileSync(process.execPath, [main, mode], { env, stdio: 'pipe' });
  const wrong = { FIREBASE_PROJECT_ID: 'univnoti', SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'unused' };
  assert.throws(() => run('--run', wrong), /fcm_project_mismatch/);
  assert.throws(() => run('--check-fcm', wrong), /manual_fcm_check_only/);
  assert.throws(() => run('--check-fcm', {
    ...wrong, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main'
  }), /fcm_project_mismatch/);
});

test('verification is dry-run and the manual push only targets an isolated QA topic', async () => {
  const sent = [];
  const fcm = {
    async sendEach(batch, dryRun) {
      assert.equal(batch.length, 1);
      sent.push({ ...batch[0], dryRun });
      return { responses: [{ success: true }] };
    }
  };
  await checkPush(fcm, 'verify', '10');
  assert.equal(sent[0].dryRun, true);
  assert.match(sent[0].topic, /^univ_probe_[0-9a-f]{32}$/);
  await checkPush(fcm, nonce + ':271', '11');
  assert.equal(sent[1].dryRun, false);
  assert.equal(sent[1].topic, 'univ_probe_' + nonce);
  assert.equal(sent[1].condition, undefined);
  assert.deepEqual(sent[1].data, { notice_id: '271' });
  assert.equal(sent[1].android.notification.tag, 'notice-271');
  assert.equal(sent[1].notification.title, 'UnivNoti · GitHub Actions');
  assert.match(sent[1].notification.body, /#11/);
  for (const target of ['', 'gachon_job:1', nonce + ':0', nonce + ':13:2', nonce + ':1\n', nonce + ':9.9']) {
    await assert.rejects(checkPush(fcm, target, '12'), /invalid_fcm_check_target/);
  }
  assert.equal(sent.length, 2);
  await assert.rejects(checkPush({ sendEach: async () => ({ responses: [] }) }, 'verify', '13'), /fcm_check_rejected/);
});
