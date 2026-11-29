# StudyLog 개발 안내

## 로컬에서 열기

Node.js 22.13 이상과 npm을 사용한다. 프로젝트 폴더에서 다음 명령을 실행한 뒤 표시된 로컬 주소를 연다.

```sh
npm ci
npm run dev:local -- --port 3017
```

이 모드는 이 컴퓨터의 루프백 인터페이스에만 바인딩한다. 단일 사용자 데이터는 `.studylog/study.sqlite`에 저장된다. 서버를 다시 실행해도 기록이 이어진다. 최초 상태는 ‘2단계’ 카테고리, 하루 120분 목표, 빈 과목·공부 기록이다. 테스트용 SQLite 경로는 `STUDYLOG_LOCAL_DB`로 별도 지정한다.

## 계정 모드와 배포

Next.js App Router, React, TypeScript, Tailwind CSS와 CSS Modules를 사용한다. Clerk가 계정을 식별하고, 서버는 Drizzle의 Neon HTTP 드라이버를 통해 PostgreSQL에 접근한다. 계정 모드의 환경 변수 이름은 `.env.example`에 있다. 로컬에서 계정 모드를 사용하려면 변수들을 설정하고 `npm run dev`를 실행한다. 개발 SQLite와 계정용 PostgreSQL은 별도의 저장소다. 두 실행 모드 사이에 데이터를 자동 전송하는 동작은 없다.

- 대상 DB를 확인한 후 `npm run db:migrate`로 `drizzle/`의 초기 마이그레이션을 적용한다. 마이그레이션 도구는 `DATABASE_URL_UNPOOLED`가 있으면 그 값을 사용하고, 없으면 `DATABASE_URL`을 사용한다.
- Clerk 키를 제공한 환경에서는 로그인 후 서버가 확인한 사용자 ID로만 데이터를 읽고 쓴다. 프로덕션이나 Vercel 환경은 로컬 모드를 사용할 수 없다.
- GitHub 저장소 `SpiritFlag/StudyLog`의 기본 브랜치는 `develop`이다. Vercel 프로젝트 `spiritflag-universe/study-log`는 GitHub의 `main`을 Production으로, `develop`을 Preview로 배포한다. 상용 배포는 사용자 승인이 필요하다.
- 두 사이트는 같은 Clerk Production 인스턴스로 로그인한다. Vercel Production의 `DATABASE_URL`은 Neon `production`을, GitHub `develop` Preview의 `DATABASE_URL`은 Neon `develop`을 가리킨다. 각 DB에서 같은 Clerk 사용자 ID로 그 환경의 기록을 읽는다.
- 운영 주소는 `studylog.spiritflag.work`, 개발 주소는 `dev.studylog.spiritflag.work`다. 실제 공부는 운영 주소에서 기록한다. 두 환경에서 사용하는 공개 키와 서버 키는 각 배포 범위에 따로 설정한다.

## 기록과 동시성

`src/lib/study.ts`가 카테고리·과목·공부·목표·휴식의 입력 규칙과 상태 변경을 담당한다. 계정별 기록 규모를 고려해 PostgreSQL의 `studylog_accounts`에 사용자별 JSONB 상태와 버전 한 행을 둔다. SQLite도 동일한 도메인 함수를 사용한다.

`GET /api/study`는 계정의 상태와 버전을 반환한다. `POST`는 액션과 클라이언트가 읽은 버전을 받는다. 서버는 같은 버전에 대해서만 변경을 저장한다. 충돌하면 409와 최신 상태를 돌려준다. 다른 기기에서 새로 연 페이지, 포커스를 되찾은 페이지, 열려 있는 페이지의 주기적인 조회가 같은 진행 중 기록을 읽는다. 타이머 표시는 서버가 저장한 시작 시각을 기준으로 브라우저에서 갱신한다.

한 번에 한 과목만 진행한다. 전환은 한 번의 저장으로 이전 기록의 종료와 다음 기록의 시작에 같은 시각을 쓴다. 시각을 가진 공부 구간은 겹칠 수 없다. 총시간만 아는 기록은 시각 필드를 비워 둔다. 메모는 세션에 속한다. 공부 기록을 가진 과목의 삭제를 제한해 과거 통계를 보존하며, 과목의 소속 카테고리를 변경하면 해당 과목의 통계도 새 소속에 합산된다.

## 날짜와 분석

`src/lib/dates.ts`와 `analytics.ts`가 화면 간 날짜 계산을 공유한다. 학습일은 한국 시각 05:00부터 다음 날 05:00 직전까지이고 주의 시작은 월요일이다. 시각 기록은 각 학습일과 겹치는 만큼, 총시간 기록은 지정 학습일에 전량 합산한다. 진행 중인 구간은 조회 시각까지 포함한다.

목표 변경에는 적용 시작일이 있다. 오늘 이후의 목표를 바꿔도 이전 학습일의 값은 보존한다. 휴식 기간은 양 끝 날짜를 포함하고 기존 목표 위에 적용된다. 기간이 겹치더라도 그날의 목표는 한 번만 0으로 적용한다. 휴식 삭제 또는 수정 후에는 남은 휴식과 목표 이력으로 다시 산정한다. 누적 목표 비교는 2026-11-29부터, 과목별 전체 통계는 첫 공부부터 계산한다.

`src/components/session/`은 타이머, Canvas 픽셀 트랙, 종료 확인, 수동 입력과 메모를 맡는다. 트랙은 숨겨진 탭과 동작 줄이기 설정에서 애니메이션을 멈춘다. `Stats.tsx`는 기간 비교, 누적선, 과목·카테고리 비중과 히트맵을 그린다. 히트맵의 날짜를 선택하면 해당 학습일의 기록을 연다. 분석의 이전 기간 값은 이전 일·주·월 전체 합계다.

## 검증

- `npm test` — 학습일 경계, 목표·휴식 소급 반영, 기록 변경, 계정별 격리, 동시 저장 충돌과 재시작 후 복원을 검사한다. 서버 테스트에는 임시 SQLite DB를 사용한다.
- `npm run test:e2e` — Playwright로 테스트 전용 개발 서버에서 PC와 모바일 크기의 브라우저 흐름을 확인한다.
- `npm run typecheck`와 `npm run build` — 타입 검사와 프로덕션 빌드를 수행한다.
