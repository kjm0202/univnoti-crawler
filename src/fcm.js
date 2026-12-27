import { randomBytes } from 'node:crypto';
import { SourceError } from './parser.js';
import { buildMessage } from './pipeline.js';

// Both released mobile apps use this project. A successful send to another
// project's identically named topic would silently discard the real notice.
export function assertMobileProject(projectId) {
  if (projectId !== 'univnoti') throw new SourceError('fcm_project_mismatch');
}

// Manual verification never takes a device ID, a real board, or arbitrary
// message text. The operator subscribes one QA device to an ephemeral topic.
export async function checkPush(messaging, target, runNumber) {
  if (!/^[1-9]\d{0,8}$/.test(runNumber)) throw new SourceError('invalid_fcm_check_run');
  const validateOnly = target === 'verify';
  const match = /^([a-f0-9]{32}):([1-9]\d{0,14})$/.exec(target);
  if (!validateOnly && !match) throw new SourceError('invalid_fcm_check_target');
  const nonce = validateOnly ? randomBytes(16).toString('hex') : match[1];
  const message = buildMessage({
    notice_id: validateOnly ? '1' : match[2],
    channel_ids: ['probe_' + nonce],
    school_name: 'UnivNoti',
    board_name: 'GitHub Actions',
    title: '원격 푸시 테스트 #' + runNumber + ' · 누르면 공지로 이동합니다.',
  });
  const { responses } = await messaging.sendEach([message], validateOnly);
  if (responses?.length !== 1 || responses[0]?.success !== true) {
    throw new SourceError('fcm_check_rejected');
  }
  return validateOnly ? 'FCM project and credentials validated' : 'FCM accepted one isolated test message';
}
