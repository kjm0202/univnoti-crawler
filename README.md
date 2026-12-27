# 대학 공지 수집기

학교 목록을 읽어 제목·게시일·공식 원문 링크와 구독 연결용 키를 Supabase에 전달한다. 검증된 KBoard·IGSE 목록에 전체 게시일이 없을 때만 해당 공개 원문에서 제목과 게시일을 대조한다. 원본 하나의 수집 전체에서 최대 8개 원문을 확인하며 첨부파일은 요청하지 않는다. 새 학교의 원문 경로는 별도 검토 도구로 확인한다. 피드에 포함된 본문·요약·첨부 정보는 저장하거나 발송하지 않는다. 앱은 푸시의 `notice_id`로 원문 링크를 조회한다.

청주대학교는 2026년 12월 19일 [일반 공지](https://www.cju.ac.kr/www/2736/subview.do)와 [교수](https://www.cju.ac.kr/www/2868/subview.do)·[직원](https://www.cju.ac.kr/www/2869/subview.do)·[조교](https://www.cju.ac.kr/www/2870/subview.do) 채용 탭을 확인했다. 기존 구독 ID 두 개를 유지한다. [전용 파서](src/cheongju.js)는 공개 글만 남기고 세 채용 목록 중 한 곳이라도 실패하면 해당 수집을 보류한다. 이전 HTML 주소와 파싱 결과는 조사 당시 기록을 검증하는 테스트에서만 쓴다.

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

- [학교 조사표](data/universities.csv)의 비교 기준 명단 359곳 중 162개교(17개 시도), 별도 대학원대학 44곳 중 17개교에 [수집 설정](sources.json)이 있다. 총 179개교·202원본(HTML 178, 가천대 RSS 8, 공개 JSON 16)·263구독 항목이다. 기준 명단은 폐교 1곳을 포함해 197곳, 대학원은 27곳이 미설정이다. **신규 원본의 기본 상태는 비활성**이며 실제 운영 수는 `public.boards`에서 확인한다.
- 이전 라운드의 검증 기록을 보존하고 3차에서 48개교·61원본의 공지 995건과 게시일 995건, 대표 원문 66건을 추가로 확인했다. 누적 주소별 최신 성공 기록은 196원본·3,443건이며 이전 2개 정책 제한과 4개 정책 파일 미확인 기록은 그대로다. 기존 날짜 미제공 31건도 유지한다. 실제 제목·본문·첨부를 증거 파일에 저장하지 않으며 [테스트용 예시](examples/notices.json)와 fixture는 가상 데이터를 사용한다.
- `npm run catalog -- fixtures`는 등록된 202원본·263구독 항목을 확인한다. 3차에서 변경 영향이 있는 Node 검사 134개를 실행했다. 새 전국 모의 수집은 403개교·405원본을 대상으로 공개 POST, 서로 다른 학교·게시판, 원문 날짜 보강, 최초 수집 억제, 부분 실패·복구와 중복 키를 함께 검증한다. 원문 meta 제한의 `blocked`는 비활성화와 기준선 초기화를 수행하고 모의 운영자 재승인 뒤 첫 수집도 무알림으로 처리한다. `robots_disallowed`는 비활성화와 구분해 요청 중단·재시도 대기로 처리한다. 기존 359개교 규모 회귀는 유지하며 학교 서버·운영 DB·실제 푸시에는 연결하지 않는다.
- `gnu_main`, `knu_main`, `hanbat_main`, `khu_main`, `jbnu_main`, `handong_main`, `wise_general`, `dongguk_main` 등은 페이지 버튼의 식별자로 원문 주소를 재구성한다. `ok_general`은 임시 Java 세션 식별자를 제거한다. 2차 확장에서는 공개 폼·JSON이 제공한 원문 GET 진입도 별도 대조했다. 신구대와 서울디지털대 일반공지는 새 GET이 발급한 익명 세션에서 공식 읽기 API를 호출한다. 실제 기기에서 올바른 글이 열리는지 확인한 뒤 활성화하며, 원문에 로그인이나 접근 권한이 필요한 게시판은 보류한다.
- 현재 지원하는 형식은 RSS 2.0, 제목 열이 있는 HTML 표, 학교별 카드·위젯 목록과 검증된 공개 JSON 목록이다. JSON 16개 중 7개는 공개 폼 POST로 목록을 읽는다. 기본은 첫 페이지이며, 검증한 HTML과 청주교대 JSON 목록은 다음 절차로 페이지 이동을 설정한다. 3차의 새 61원본은 첫 페이지를 실측한 범위다.

학교명과 홈페이지 후보는 [대학알리미 공시대상학교목록](https://m.academyinfo.go.kr/intro/intro0350/intro.do)과 [전국대학및전문대학정보표준데이터](https://www.data.go.kr/data/15107736/standard.do)를 바탕으로 정리했다. 359곳은 선행 조사와 비교하기 위한 명단이다. [2026년 10월 공식 공시 자료](https://kcue.or.kr/_upload/news/2026/10/29/application_ce3a901acf599d1f905132f7477d5a3c.pdf)는 광양보건대 폐교와 대학 222개·전문대학 136개·대학원대학 44개를 명시한다. 별도 대학원 44개 이름은 [건신대 공식 2023년 자체평가보고서](https://www.alu.ac.kr/UserData/alu/files/attach/%EC%9E%90%EC%B2%B4%ED%8F%89%EA%B0%80%EB%B3%B4%EA%B3%A0%EC%84%9C.pdf)를 기준으로 확보했고 현재 공식 홈페이지 근거는 43개다. 두 연도 총수가 같다는 이유로 2026년 전체 구성까지 같다고 확정하지 않는다.

## 한 학교 추가

1. `npm run catalog -- regions`로 지역별 현황을 확인하고 `npm run catalog -- missing`으로 학교명을 확인한다. 두 명령 모두 조사표만 읽는다. 동일한 주소를 여러 학교가 쓰면 캠퍼스를 확인한다. 조사표의 차단·거부 경로는 쿼리만 바꿔도 등록할 수 없다. 대학의 공개 목록 주소, 자동 수집 및 상업적 표시 조건, 원문 연결 허용 도메인을 검토한다. 분류 열이 있는 하나의 목록은 한 번만 등록한다.
2. `draft`로 로컬 초안을 만든다. 아래의 학교명·주소·식별자·파일명은 실제 값으로 교체한다. 기존 파일은 덮어쓰지 않는다.

```sh
npm run catalog -- draft '학교명' school_main 'https://www.school.ac.kr/notices' school.json
npm run catalog -- draft '학교명' school_feed 'https://www.school.ac.kr/rss' feed.json rss 'https://www.school.ac.kr/notices'
```

3. `id`와 `channels[].id`에는 각각 고유한 영문 소문자·숫자·밑줄·하이픈을 사용한다. 항목 ID는 구독과 FCM 토픽에 사용되므로 학교명이나 URL이 바뀌어도 유지한다. 카테고리가 있는 경우 `group`을 `category`로 설정하고 학교의 실제 분류명에 맞춰 `channels[].label`을 작성한다. 분류 미일치 시 받을 ‘기타’ 채널도 넣는다. 캠퍼스 방식은 `campus` 그룹과 별도의 ‘공통’ 채널을 사용한다. 학내 명칭과 앱의 공통 카테고리는 각각 `label`과 `category`에 지정한다.
4. 실제 HTML·JSON 응답, 첨부·개인정보를 복사하지 말고 [모의 목록](test/fixtures/)처럼 검증할 행과 링크만 작성한다. 파일명은 원본 ID와 형식에 맞는 확장자 `.html`, `.xml`, `.json`을 사용한다. 모든 구독 항목의 예시를 포함한다. `test`는 매핑된 항목과 누락 항목을 출력한다. `add`는 미검증 항목, 미등록 학교, 중복 ID·목록 주소, 학교의 홈페이지와 다른 도메인을 거부한다. 승인된 별도 도메인이 필요한 경우 조사표 및 검증 규칙부터 검토한다.

```sh
npm run catalog -- test school.json test/fixtures/school_main.html
npm run catalog -- add school.json test/fixtures/school_main.html
npm test
```

5. 위 과정은 로컬 설정만 갱신한다. 운영 중인 별도 서버에 동일한 원본과 구독 항목 설정을 반영하고, 운영 전 학교별 검토를 마친 소스에만 `crawl_sources.active`를 지정한다. 최초 수집과 비활성화 후 재시작은 기존 글을 등록하고 알림을 보내지 않는다. 목록 규칙을 크게 변경할 때도 비활성화 후 재시작한다.
6. 허용된 목록을 별도로 시험할 때는 검증한 로컬 Tailscale HTTP 프록시를 설정한 뒤 저장소 루트에서 `SCHOOL_PROXY_URL=http://127.0.0.1:1055 npm start -- --preview school_main`을 실행한다. 해당 대학의 목록과 검증된 날짜 보강 대상 원문을 조회하고 응답 바이트와 건수만 출력한다. 실제 DB나 FCM은 사용하지 않는다.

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

첫 수집에서는 첫 페이지만 조용히 등록한다. 이후에는 정상적으로 마지막 페이지에 닿거나, 해당 페이지에서 처음 등장한 글이 모두 마지막 성공일보다 이전일 때까지 최대 5페이지·고유 공지 500건을 읽는다. 반복되는 고정 공지는 날짜 경계를 판단하는 새 행에서 제외한다. 성공일은 한국 날짜로 계산한다. 페이지별로 게시판 주소와 페이지 값, robots 규칙을 확인한다. 모든 글이 반복되는 페이지나 중간 실패는 부분 결과를 저장하지 않고 재검토용 오류를 남긴다. 페이지별 ETag에 의존하지 않도록 이 설정이 있는 목록은 전체 스냅샷을 다시 확인한다.

2026-12-12에 예수대학교와 신라대학교의 공개 목록을 첫 페이지부터 둘째 페이지까지 읽어 각각 고유 공지 20건과 30건을 확인했다. 12월 14일에는 충남도립대, 대경대 교내·교외공지, 청주교대의 둘째 페이지도 확인했다. 둘째 페이지에서 추가된 고유 ID는 각각 10개·20개·15개·7개다. HTML 번호 링크의 숨은 접근성 문구는 제외한다. 청주교대 JSON은 정확한 학교·메뉴에 한해 `pagingInfoVO`와 `currentPage`를 검사하며 `pagination: {"parameter":"currentPage","first":1,"step":1}`을 사용한다. 다른 JSON의 임의 페이지 이동은 허용하지 않는다. `--preview`는 첫 페이지만 요청하며, 누락 방지와 오류 시 저장 보류는 합성 응답으로도 검사한다.

## 여러 학교 추가

학교별 원본 설정을 JSON 배열로 모은다. `verify`는 전체 후보와 각 [모의 목록](test/fixtures/)을 대조하고 병합 이후의 학교·원본·항목·지역 수를 표시한다. `merge`는 같은 검사를 모두 통과한 경우에만 로컬 `sources.json`을 갱신한다. 이미 적용된 동일 설정은 건너뛰고 기존 ID와 충돌하면 전체 병합을 중단한다. 아래 예시 묶음은 이미 포함되어 있어 다시 합쳐도 추가 수가 0이다.

```sh
npm run catalog -- verify examples/additional-sources.json examples/form-sources.json
npm run catalog -- merge examples/additional-sources.json examples/form-sources.json
npm run catalog -- verify examples/embedded-sources.json
npm run catalog -- fixtures
npm test
```

검증 결과는 모의 목록에서 지원되는 구독 항목 수다. 현재 학교 사이트의 변경 여부, 원문 링크의 동작, 운영 승인 여부는 따로 확인한다. 새 목록에서 예상한 날짜·게시판·링크가 하나라도 다르면 비활성으로 유지한다.

## 공개 JSON 목록

[검증한 API·동적 목록 묶음](examples/embedded-sources.json)에는 수원과학대, 서울기독대, 태재대의 JSON 원본과 광주대·동양미래대 HTML 원본이 있다. JSON 설정은 `adapter: "json"`과 브라우저에서 여는 `board_url`을 함께 지정한다. `url`에는 실제 공개 목록 API를 넣으며, API 응답을 게시판 화면 주소로 노출하지 않는다.

[전용 파서](src/embedded-layouts.js)와 [공개 폼](src/form-layouts.js)·[전송 형식](src/transport-layouts.js)·[공개 메뉴](src/directory-layouts.js) 파서는 정확한 엔드포인트·게시판·성공 구조·글 번호·게시일을 검사하고 공지 메타데이터만 반환한다. 알려지지 않은 JSON 구조나 빈 목록은 수집 실패다. 본문·작성자·첨부 정보는 결과에 포함하지 않는다. 기본 MIME은 `application/json` 또는 `application/hal+json`이다. 실제 FR 계열 7개 원본만 정확한 설정과 공개 필드가 일치하면 JSON을 `text/html`로 잘못 표시한 응답을 허용하며, 학교가 사용하는 jQuery Accept 값을 전송한다. 본문은 계속 엄격한 JSON으로 해석한다.

POST는 [source-request.js](src/source-request.js)의 `request: {"method":"POST","encoding":"form","fields":{...}}` 형식만 사용한다. 검증된 공개 목록 엔드포인트에서 1~32개 문자열 필드를 받으며 인코딩된 폼과 DB JSON 크기 모두 8,192바이트 이하여야 한다. 계정·인증·쿠키·임의 헤더·변경 작업 필드는 허용하지 않는다. `Origin`·`Referer`는 같은 origin의 `board_url`에서 만들고 나머지 AJAX 헤더도 고정한다. POST는 조건부 요청과 ETag를 사용하지 않는다. 같은 API라도 POST 필드가 다른 고려사이버대의 일반·학사공지는 별도 원본으로 유지한다.

POST 원본은 DB 승인 정보의 `request_config`와 `board_url`까지 대조한 뒤 요청한다. 공개 폼 필드가 바뀌면 시드는 원본을 비활성화하고 재개 시 기존 기준선 초기화 절차가 적용된다. 운영 DB에는 앱 저장소의 `20261214100456_public_list_requests.sql`이 필요하다. 운영 이력과 일치하는 파일명을 기준으로 확인한다.

2차 확장의 원문 중복 키 정규화는 실제 검증한 학교·경로에만 적용한다. 대경대의 `identity: "gnuboard"`는 표시·검색·페이지 값을 키에서 제외하고 기존 원본은 바꾸지 않는다. 을지대는 제한된 공개 위젯 문자열만 해석하며 필요한 `ztag`는 원문 주소에 유지한다. 학교별 두 자리 연도는 검증한 하한과 현재 서울 연도 + 1 안에서 유일하게 정해질 때만 허용한다. 총신대의 새 공식 호스트는 [도메인 별칭 증명](data/domain-aliases.json)에 정확한 학교·이전 도메인·이동 근거를 기록해 허용했다. 원본별 응답 상한은 기본 2MB이고 서울예술대만 실측에 따라 4MB로 지정했다.

3차의 [access layouts](src/access-layouts.js), [공개 메뉴](src/round3-layouts.js), [정책 재검토 목록](src/round3-transport-layouts.js), [대학원 목록](src/graduate-layouts.js)은 새 원본 ID·공식 호스트·게시판에 한정된다. 구미의 인코딩된 목록 위치, KBoard pageid, IGSE no/p, 영남대 달력 복귀 월 등은 검증된 범위에서만 중복 키에서 제외한다. 실제 원문 URL은 그대로 보존한다. 중앙대·한일장신의 POST와 김해의 공개 JSON도 고정 필드·게시판값·공개 상태를 검증한다. 수원여대·중앙승가의 공식 도메인 이동 근거는 같은 별칭 파일에 있다.

[원문 날짜 보강](src/detail-metadata.js)은 검토된 KBoard·IGSE 목록에 전체 날짜가 없는 경우에만 실행한다. 목록 제목과 원문 제목이 일치하고 전체 연월일이 명시되어야 한다. 원본 하나의 모든 페이지가 원문 8건 예산과 검증 날짜 캐시를 공유하며 반복 고정글은 다시 요청하지 않는다. 캐시와 다른 제목, 정책 제한, 날짜 누락, 한도 초과 또는 중간 페이지 오류가 있으면 전체 수집을 실패 처리하며 부분 결과를 ingest하지 않는다. 일시적인 실패에서는 DB의 성공 기준선과 조건부 요청 값을 보존한다. `blocked`는 기존 SQL의 비활성화 트리거가 이 값을 초기화하므로, 운영자 재승인 뒤 첫 목록을 무알림 기준선으로 다시 저장한다. `robots_disallowed`는 활성 상태와 기존 기준선을 유지하고 재시도 대기한다.

## 수집기 실행과 배포

[cron-job.org](https://console.cron-job.org/jobs)에서 UnivNoti 전용 작업의 시간대를 `Asia/Seoul`, 주기를 `17,37,57 * * * *`로 설정한다. 매시 17·37·57분에 [GitHub API](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)로 [수집 워크플로](.github/workflows/notices.yml)를 호출한다. GitHub 자체 예약은 사용하지 않는다. 운영 조건과 사용량은 [GitHub Actions 이용 조건](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features)과 [Tailscale 요금제](https://tailscale.com/pricing)를 기준으로 점검한다.

| 설정 | 용도 |
|---|---|
| GitHub Secrets `TS_OAUTH_CLIENT_ID`, `TS_AUDIENCE` | [GitHub OIDC](https://tailscale.com/docs/integrations/github/github-action) 연결, 전용 태그 `tag:univnoti` |
| GitHub Secret `TS_EXIT_NODE` | 허용된 출구 노드의 Tailscale IP 주소 |
| GitHub Secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | UnivNoti 전용 프로젝트 URL과 서버 전용 키, `sync-topics` 함수 인증 |
| GitHub Secrets `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | UnivNoti 앱과 동일한 Firebase 프로젝트의 FCM 발송 자격 증명 |
| GitHub Actions 변수 `CRAWLER_ENABLED` | `true`일 때만 운영 DB·FCM·학교에 연결한다. 끄면 일반 호출은 오프라인 검사만 실행한다. 정기 호출 자체를 멈추려면 cron-job.org에서 작업을 일시중지한다. |

1. 오프라인 점검만 하려면 `CRAWLER_ENABLED`를 끈 상태에서 수동 실행한다. Tailscale 출구 노드 사용 권한은 전용 태그에 부여한다. 비밀 키는 모바일 앱과 설정 파일에 넣지 않는다.
2. 서버와 소스 준비가 끝난 뒤 `CRAWLER_ENABLED`를 켜고 처음 실행한다. 학교 요청만 로컬 프록시를 거치며 Supabase와 FCM은 러너에서 직접 연결한다. 출구 노드 확인이 실패하면 학교 요청을 건너뛰고 기존 대기열만 처리한 후 실패로 종료한다.
3. cron-job.org에서 `POST https://api.github.com/repos/kjm0202/univnoti-crawler/actions/workflows/notices.yml/dispatches`에 JSON 본문 `{"ref":"main"}`을 보낸다. 이 저장소 한 개에 Actions 읽기·쓰기만 추가한 [전용 토큰](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)을 사용한다. 인증 정보는 요청 헤더에만 넣는다. `X-GitHub-Api-Version`은 `2026-03-10`으로 설정한다. 테스트 실행 버튼도 운영 수집과 FCM 발송을 시작할 수 있다.
4. cron-job.org의 성공 응답은 GitHub의 실행 요청 접수를 뜻한다. 외부 호출과 수동 실행은 모두 [Actions 실행 목록](https://github.com/kjm0202/univnoti-crawler/actions/workflows/notices.yml)에 `workflow_dispatch`로 기록된다. 요청 시각과 실행 번호를 대조하고 작업 요약에서 학교 수집과 발송 결과를 나눠 확인한다. 후속 실행은 진행 중인 발송을 취소하지 않는다. DB에서는 `public.crawl_sources`의 `last_checked_at`, `last_success_at`, `last_error`, `retry_at`과 서버 전용 `private.notification_outbox`를 점검한다.

## 장애 및 중복 처리

- 최대 6개 호스트를 동시에 처리하며 한 호스트에는 요청 시작 사이에 최소 1초 간격을 둔다. 실행마다 호스트별 `robots.txt`를 한 번 확인한다. 404와 410을 부재로 처리하고 정책 확인이 실패하면 해당 호스트의 목록을 보류한다. 적용 가능한 경로 규칙을 준수하며 파일에 명시된 요청 간격이 더 길면 그 간격을 적용한다. 60초를 넘는 지연은 재검토를 위해 보류한다. [Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309.html)
- 화성의과학대처럼 정상적인 robots 텍스트를 `text/html`로 표시하는 서버는 본문이 명확한 정책 지시문으로만 구성된 경우에 한해 해석한다. `User-agent`와 `Allow` 또는 `Disallow`를 요구하며, HTML·오류 페이지·알 수 없는 행은 보류한다. 경로 금지와 요청 간격은 그대로 적용한다.
- 2026-12-12에 기존 원본 57개의 주소를 robots 규칙으로 점검한 결과 52개가 통과했다. 광주과학기술원과 한국영상대학교의 경로는 제한되어 있었다. 경희대학교는 정책 주소에 HTML을 반환했고, 울산대학교는 주소를 리디렉션했다. 제주대학교는 해당 점검 환경에서 TLS 인증서 검증에 실패했다. 아주대학교는 30초 요청 간격을 적용한다. 이 점검에서는 정책 파일만 요청했다. 후속 확인에서 대구가톨릭대학교도 정책 파일 응답이 불안정해 보류했다.
- 한 페이지 목록의 HTTP 304는 기존 목록을 유지하고 성공 시각만 갱신한다. 목록에서 HTTP 403 및 차단 안내를 받으면 해당 소스를 비활성화하고 같은 호스트의 다른 요청도 이번 실행에서 중단한다. HTTP 429 및 `Retry-After` 응답으로 대기 중인 소스가 있으면 그 기간에는 같은 호스트의 다른 목록도 보류한다. 이용 조건과 허용 경로를 확인한 후 재활성화한다.
- 처음 확인하거나 마지막 확인이 오래된 목록부터 읽는다. 시작 후 10분이 되면 새 학교 요청을 중단한다. 첨부파일과 지원하지 않는 목록 형식은 본문을 읽기 전에 취소한다. 뒤이어 구독 동기화와 FCM 발송을 마칠 때까지 대기한다. 후속 실행은 진행 중인 작업을 취소하지 않는다. [GitHub 호스팅 작업의 상한](https://docs.github.com/en/actions/reference/limits)은 6시간이다.
- 발송 대상은 200건씩 처음부터 다시 읽고 25건씩 발송한다. 결과는 5건씩 병렬로 기록한다. 마지막 페이지 뒤에도 대기열이 비었는지 다시 확인한다. 일시 오류는 DB에서 정한 시각까지 기다린 뒤 실패한 항목만 재시도한다. 최초 발견 후 24시간, 최대 10회가 기준이다. 인증이나 대상이 잘못된 경우, 완료 기록이 불확실하거나 잠금이 만료된 경우에는 실패를 보고한다.
- 서버에 수집기 마이그레이션 `20261219072620_crawler_delivery_lease`를 먼저 적용한다. `heartbeat_crawler_lease`는 기존 소유자만 20분 잠금을 연장할 수 있다. 발송 중에는 4분 간격으로 갱신하고, 대기열 확인과 진행 상황은 `retry_wait`, `page_recorded` 로그에서 확인한다. FCM 접수와 휴대폰 도착은 별도로 점검한다.
- 대기열은 공지와 함께 DB 트랜잭션으로 생성한다. 첫 수집 이후 한 목록에서 새로운 원문이 25건을 초과하면 해당 목록의 저장과 발송을 보류한다. 일시에 많은 글이 게시된 경우와 링크 구조가 변경된 경우를 구분한다.
- 구독 변경은 `sync-topics`에서 재시도한다. 한 번에 500건을 처리하면 다음 묶음도 확인한다. Actions 요약에는 수집 오류, 토픽 변경 재시도, FCM 접수 후 DB 기록 건수를 따로 표시한다. 기기 도착 여부는 별도 확인 대상이다. 미처리 구독 변경이 있는 채널은 DB가 발송 대상에서 제외한다. 하나의 공지가 여러 항목에 해당하면 최대 5개 [FCM 토픽을 조건식으로 결합](https://firebase.google.com/docs/cloud-messaging/send-topic-messages)한다.
- 발송 후 DB 응답이 유실되면 완료 기록만 재시도한다. 수락된 25건 중 한 기록이 계속 실패해도 나머지 모든 기록 그룹을 끝까지 시도한 뒤 다음 발송 배치를 중단한다. FCM 접수와 DB 저장 사이에 작업이 중단되면 다시 발송될 수 있다는 근본적인 구간은 남는다. 앱에 전달하는 데이터는 `notice_id`이며, Android 표시 태그와 APNs 병합 키는 공지별로 고정한다. 오프라인 기기에 전달할 수 있는 시간은 발송 요청부터 최대 1시간으로 설정한다. [FCM 메시지 수명](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan)
