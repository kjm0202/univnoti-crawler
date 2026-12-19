import { appendFileSync } from 'node:fs';

// Only counters and fixed strings belong in the public job summary. Never
// copy school responses, notice titles, device IDs or error text to it.
export function writeRunSummary(result, path = process.env.GITHUB_STEP_SUMMARY) {
  if (!path) return;
  const lines = ['## UnivNoti', ''];
  if (result === 'skipped') lines.push('다른 실행이 잠금을 보유해 수집과 발송을 건너뛰었습니다.');
  else if (result === 'interrupted') lines.push('실행이 중단되어 발송 완료를 확인할 수 없습니다. 대기열과 실행 로그를 확인하세요.');
  else {
    const { collected, sourceErrors, queued, topics, topicRetries, accepted, rejected } = result;
    const counters = [collected, sourceErrors, queued, topics, topicRetries, accepted, rejected];
    if (!counters.every(n => Number.isSafeInteger(n) && n >= 0)) return;
    lines.push(
      '| 단계 | 처리 | 오류 또는 재시도 |',
      '| --- | ---: | ---: |',
      `| 학교 공지 수집 | ${collected} | ${sourceErrors} |`,
      `| FCM 구독 변경 시도 | ${topics} | ${topicRetries} |`,
      `| FCM 접수 및 DB 기록 | ${accepted} | ${rejected} |`, '',
      `신규 대기열 등록 ${queued}건. 발송 건수에는 이전 실행에서 남은 알림도 포함됩니다.`,
      '기기 도착 여부는 별도로 확인해야 합니다. 구독 변경이 진행 중인 채널은 전송을 보류합니다.'
    );
  }
  try {
    appendFileSync(path, lines.join('\n') + '\n');
  } catch {
    // A reporting issue must never trigger a second delivery.
    console.warn('Could not write the GitHub Actions summary');
  }
}
