# 대학 공지 수집기

학교 목록을 읽어 제목·게시일·공식 원문 링크와 구독 연결용 키를 Supabase에 전달한다. 상세 페이지나 첨부파일을 요청하지 않는다. 피드에 포함된 본문·요약·첨부 정보는 저장하거나 발송하지 않는다. 앱은 푸시의 `notice_id`로 원문 링크를 조회한다.

## 로컬 검증

저장소 루트에서 아래 명령을 실행한다. Node.js 26과 npm을 사용한다. 기본 실행과 테스트는 대학 사이트, 운영 DB, FCM에 접속하지 않는다.

```sh
npm ci --ignore-scripts
npm test
npm start
npm run catalog -- summary
npm run catalog -- regions
npm run catalog -- missing 제주
npm run catalog -- fixtures
npm run catalog -- test ajou_main test/fixtures/categories.html
npm run catalog -- test kangwon_main test/fixtures/campuses.html
npm run catalog -- test gachon_academic test/fixtures/rss.xml
```

- [학교 조사표](data/universities.csv)의 359곳 중 17개 시도 68개교에 [수집 설정](sources.json)이 있다. 원본 75개(HTML 67개와 가천대 RSS 8개)에서 구독 항목 132개를 정의한다. 나머지 291곳은 미설정이다. **기본 상태는 전체 비활성**이다. 실제 운영 수는 `public.boards`에서 확인한다.
- 2026-12-12에 원본 75개의 공개 목록을 운영 코드로 점검했다. 최신 점검에서 69개 원본의 첫 페이지 1,360건을 읽었다. 가천대 RSS 8개에서 확인한 400건을 포함한다. 게시일을 제공하지 않은 경우에는 날짜를 비운다. 2개 원본은 robots.txt에 따라 요청을 중단했고, 4개는 정책 파일 확인이 되지 않아 보류했다. [테스트용 예시](examples/notices.json)는 가상 제목과 주소를 사용한다. 상세 페이지와 첨부파일은 요청하지 않았다.
- `npm run catalog -- fixtures`는 등록된 75개 원본의 모의 목록을 읽어 132개 구독 항목의 분류 결과를 확인한다. `npm test`는 별도로 가상의 359개교에 각각 게시판 2개를 두고 총 718개 목록의 분할 조회와 동시 요청 제한을 검사한다. 이 시험에서 학교 서버와 운영 DB, 푸시 서비스에는 연결하지 않는다.
- `gnu_main`, `knu_main`, `hanbat_main`, `khu_main`, `jbnu_main`, `handong_main`, `wise_general`, `dongguk_main`은 페이지 버튼의 식별자로 원문 주소를 재구성한다. `ok_general`은 임시 Java 세션 식별자를 제거한다. 실제 기기에서 세션 없이 링크 하나만으로 올바른 글이 열리는지 확인한 뒤 활성화한다. 일부 학교가 POST나 로그인만 허용하면 보류한다.
- 현재 지원하는 형식은 RSS 2.0, 제목 열이 있는 HTML 표와 학교별 카드형 HTML 목록이다. 기본으로 등록된 URL의 한 페이지를 읽는다. 여러 페이지를 사용하는 HTML 목록은 다음 절차로 페이지 이동을 확인한 뒤 개별 설정할 수 있다.

학교명과 홈페이지 후보는 [대학알리미 공시대상학교목록](https://m.academyinfo.go.kr/intro/intro0350/intro.do)과 [전국대학및전문대학정보표준데이터](https://www.data.go.kr/data/15107736/standard.do)를 바탕으로 정리했다.

## 한 학교 추가

1. `npm run catalog -- regions`로 지역별 현황을 확인하고 `npm run catalog -- missing`으로 학교명을 확인한다. 두 명령 모두 조사표만 읽는다. 동일한 주소를 여러 학교가 쓰면 캠퍼스를 확인한다. 조사표의 차단·거부 경로는 쿼리만 바꿔도 등록할 수 없다. 대학의 공개 목록 주소, 자동 수집 및 상업적 표시 조건, 원문 연결 허용 도메인을 검토한다. 분류 열이 있는 하나의 목록은 한 번만 등록한다.
2. `draft`로 로컬 초안을 만든다. 아래의 학교명·주소·식별자·파일명은 실제 값으로 교체한다. 기존 파일은 덮어쓰지 않는다.

```sh
npm run catalog -- draft '학교명' school_main 'https://www.school.ac.kr/notices' school.json
npm run catalog -- draft '학교명' school_feed 'https://www.school.ac.kr/rss' feed.json rss 'https://www.school.ac.kr/notices'
```

3. `id`와 `channels[].id`에는 각각 고유한 영문 소문자·숫자·밑줄·하이픈을 사용한다. 항목 ID는 구독과 FCM 토픽에 사용되므로 학교명이나 URL이 바뀌어도 유지한다. 카테고리가 있는 경우 `group`을 `category`로 설정하고 학교의 실제 분류명에 맞춰 `channels[].label`을 작성한다. 분류 미일치 시 받을 ‘기타’ 채널도 넣는다. 캠퍼스 방식은 `campus` 그룹과 별도의 ‘공통’ 채널을 사용한다. 학내 명칭과 앱의 공통 카테고리는 각각 `label`과 `category`에 지정한다.
4. 실제 HTML 원본·첨부·개인정보를 복사하지 말고 [모의 목록](test/fixtures/)처럼 검증할 행과 링크만 작성한다. 파일명은 원본 ID와 확장자 `.html` 또는 `.xml`을 사용한다. 모든 구독 항목의 예시를 포함한다. `test`는 매핑된 항목과 누락 항목을 출력한다. `add`는 미검증 항목, 미등록 학교, 중복 ID·목록 주소, 학교의 홈페이지와 다른 도메인을 거부한다. 승인된 별도 도메인이 필요한 경우 조사표 및 검증 규칙부터 검토한다.

```sh
npm run catalog -- test school.json test/fixtures/school_main.html
npm run catalog -- add school.json test/fixtures/school_main.html
npm test
```

5. 위 과정은 로컬 설정만 갱신한다. 운영 중인 별도 서버에 동일한 원본과 구독 항목 설정을 반영하고, 운영 전 학교별 검토를 마친 소스에만 `crawl_sources.active`를 지정한다. 최초 수집과 비활성화 후 재시작은 기존 글을 등록하고 알림을 보내지 않는다. 목록 규칙을 크게 변경할 때도 비활성화 후 재시작한다.
6. 허용된 목록을 별도로 시험할 때는 검증한 로컬 Tailscale HTTP 프록시를 설정한 뒤 저장소 루트에서 `SCHOOL_PROXY_URL=http://127.0.0.1:1055 npm start -- --preview school_main`을 실행한다. 해당 대학의 목록만 조회하고 응답 바이트와 건수만 출력한다. 실제 DB나 FCM은 사용하지 않는다.

## 여러 페이지가 있는 목록

최신순이 확인된 공개 HTML 목록에 `pagination`을 지정할 수 있다. `container`는 목록의 페이지 이동 영역 하나를 선택하고 `next`는 그 안의 다음 페이지 링크 하나를 선택한다. 번호 링크만 있으면 `numbered`를 `true`로 지정하고 `next`에는 번호 링크의 공통 선택자를 넣는다. `parameter`는 페이지 번호 또는 오프셋에 해당하는 쿼리 키다. `first`와 `step`은 첫 값과 페이지마다 증가하는 값이다. 승인할 첫 주소에는 이후 페이지와 동일한 경로와 고정 쿼리 값이 있어야 한다. 다음 페이지를 지정하는 GET 링크를 눈으로 확인하고 해당 주소에 robots 규칙이 허용되는지도 확인한다.

```json
{
  "container": ".pagination",
  "next": "a[rel=next]",
  "parameter": "page",
  "first": 1,
  "step": 1
}
```

첫 수집에서는 첫 페이지만 조용히 등록한다. 이후에는 정상적으로 마지막 페이지에 닿거나 한 페이지의 글이 모두 마지막 성공일보다 이전일 때까지 최대 5페이지, 고유 공지 500건을 한 번에 읽는다. 성공일은 한국 날짜로 계산한다. 페이지별로 게시판 주소와 페이지 값, robots 규칙을 확인한다. 같은 페이지가 반복되거나 목록을 끝까지 확인할 수 없으면 부분 결과를 저장하지 않고 재검토용 오류를 남긴다. 페이지별 ETag에 의존하지 않도록 이 설정이 있는 목록은 전체 스냅샷을 다시 확인한다.

2026-12-12에 예수대학교와 신라대학교의 공개 목록을 첫 페이지부터 둘째 페이지까지 읽어 각각 고유 공지 20건과 30건을 확인했다. `--preview`는 첫 페이지만 요청한다. 여러 페이지의 이동, 누락 방지, 오류 시 저장 보류는 합성 응답으로도 검사한다.

## 여러 학교 추가

학교별 원본 설정을 JSON 배열로 모은다. `verify`는 전체 후보와 각 [모의 목록](test/fixtures/)을 대조하고 병합 이후의 학교·원본·항목·지역 수를 표시한다. `merge`는 같은 검사를 모두 통과한 경우에만 로컬 `sources.json`을 갱신한다. 이미 적용된 동일 설정은 건너뛰고 기존 ID와 충돌하면 전체 병합을 중단한다. 아래 예시 4곳과 조사 후보 5곳은 이미 포함되어 있어 추가 수가 0이다.

```sh
npm run catalog -- verify examples/additional-sources.json examples/form-sources.json
npm run catalog -- merge examples/additional-sources.json examples/form-sources.json
npm run catalog -- fixtures
npm test
```

검증 결과는 모의 목록에서 지원되는 구독 항목 수다. 현재 학교 사이트의 변경 여부, 원문 링크의 동작, 운영 승인 여부는 따로 확인한다. 새 목록에서 예상한 날짜·게시판·링크가 하나라도 다르면 비활성으로 유지한다.

## 15분 주기 배포

[워크플로](.github/workflows/notices.yml)는 `main` 브랜치의 외부 실행 요청만 받는다. 운영에 필요한 DB와 서버 함수, 앱은 별도로 관리한다. 예약 등록 전 [GitHub Actions 이용 조건](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features)과 [Tailscale 요금제](https://tailscale.com/pricing)를 확인한다.

| 설정 | 용도 |
|---|---|
| GitHub Secrets `TS_OAUTH_CLIENT_ID`, `TS_AUDIENCE` | [GitHub OIDC](https://tailscale.com/docs/integrations/github/github-action) 연결, 전용 태그 `tag:univnoti` |
| GitHub Secret `TS_EXIT_NODE` | 허용된 출구 노드의 Tailscale IP 주소 |
| GitHub Secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | UnivNoti 전용 프로젝트 URL과 서버 전용 키, `sync-topics` 함수 인증 |
| GitHub Secrets `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | UnivNoti 앱과 동일한 Firebase 프로젝트의 FCM 발송 자격 증명 |
| GitHub Actions 변수 `CRAWLER_ENABLED` | 값이 `true`일 때만 DB·FCM·학교에 연결한다. 값이 없으면 오프라인 검사만 한다. |

1. 워크플로를 수동 실행해 오프라인 검사가 성공하는지 확인한다. Tailscale 출구 노드 사용 권한은 전용 태그에 부여한다. 비밀 키는 모바일 앱과 설정 파일에 넣지 않는다.
2. 서버와 소스 준비가 끝난 뒤 `CRAWLER_ENABLED`를 켜고 처음 실행한다. 학교 요청만 로컬 프록시를 거치며 Supabase와 FCM은 러너에서 직접 연결한다. 출구 노드 확인이 실패하면 학교 요청을 건너뛰고 기존 대기열만 처리한 후 실패로 종료한다.
3. [cron-job.org](https://cron-job.org/en/faq/)에서 15분 간격으로 [GitHub 실행 API](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)에 POST를 설정한다. 주소는 `https://api.github.com/repos/kjm0202/univnoti-crawler/actions/workflows/notices.yml/dispatches`이다. JSON 본문은 `{"ref":"main"}`이다. `Authorization`은 해당 저장소의 Actions 쓰기만 가능한 전용 토큰을 사용한 `Bearer` 형식으로 지정한다. `Content-Type`은 `application/json`이다. 중복 예약은 만들지 않는다.
4. 예약 서비스의 응답은 실행 요청 접수 결과다. 실제 작업 상태는 Actions 실행 결과, `public.crawl_sources`의 `last_checked_at`, `last_success_at`, `last_error`, `retry_at`과 서버 전용 `private.notification_outbox`에서 확인한다. 외부 예약과 스토어 등록, 원격 배포는 이 저장소의 명령만으로 수행되지 않는다.

## 장애 및 중복 처리

- 최대 6개 호스트를 동시에 처리하며 한 호스트에는 요청 시작 사이에 최소 1초 간격을 둔다. 실행마다 호스트별 `robots.txt`를 한 번 확인한다. 404와 410을 부재로 처리하고 정책 확인이 실패하면 해당 호스트의 목록을 보류한다. 적용 가능한 경로 규칙을 준수하며 파일에 명시된 요청 간격이 더 길면 그 간격을 적용한다. 60초를 넘는 지연은 재검토를 위해 보류한다. [Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309.html)
- 2026-12-12에 기존 원본 57개의 주소를 robots 규칙으로 점검한 결과 52개가 통과했다. 광주과학기술원과 한국영상대학교의 경로는 제한되어 있었다. 경희대학교는 정책 주소에 HTML을 반환했고, 울산대학교는 주소를 리디렉션했다. 제주대학교는 해당 점검 환경에서 TLS 인증서 검증에 실패했다. 아주대학교는 30초 요청 간격을 적용한다. 이 점검에서는 정책 파일만 요청했다. 후속 확인에서 대구가톨릭대학교도 정책 파일 응답이 불안정해 보류했다.
- 한 페이지 목록의 HTTP 304는 기존 목록을 유지하고 성공 시각만 갱신한다. 목록에서 HTTP 403 및 차단 안내를 받으면 해당 소스를 비활성화하고 같은 호스트의 다른 요청도 이번 실행에서 중단한다. HTTP 429 및 `Retry-After` 응답으로 대기 중인 소스가 있으면 그 기간에는 같은 호스트의 다른 목록도 보류한다. 이용 조건과 허용 경로를 확인한 후 재활성화한다.
- 처음 확인하는 목록과 마지막 확인이 오래된 목록부터 읽는다. 실행 7분 후부터 새 목록 요청을 보류하고 발송 대기열 처리를 계속한다. 수집기 전체 제한은 10분이다. 응답이 첨부파일이거나 지원하는 목록 형식이 아니면 본문을 읽기 전에 취소한다.
- 대기열은 공지와 함께 DB 트랜잭션으로 생성한다. 첫 수집 이후 한 목록에서 새로운 원문이 25건을 초과하면 해당 목록의 저장과 발송을 보류한다. 일시에 많은 글이 게시된 경우와 링크 구조가 변경된 경우를 구분한다.
- 구독 변경은 `sync-topics`에서 재시도한다. 미처리 구독 변경이 있는 채널은 DB가 발송 대상에서 제외한다. 하나의 공지가 여러 항목에 해당하면 최대 5개 [FCM 토픽을 조건식으로 결합](https://firebase.google.com/docs/cloud-messaging/send-topic-messages)한다.
- 발송 후 DB 응답이 유실되면 성공 기록만 재시도한다. FCM 접수와 DB 저장 사이에 작업이 중단되면 다시 발송될 수 있다. 앱에 전달하는 데이터는 `notice_id`이며, Android 표시 태그와 APNs 병합 키는 공지별로 고정한다. 오프라인 기기에 전달할 수 있는 시간은 발송 요청부터 최대 1시간으로 설정한다. [FCM 메시지 수명](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan)
