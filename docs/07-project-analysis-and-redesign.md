# 07. 프로젝트 분석 및 개편 제안

- 작성일: 2026-12-03
- 범위: **분석 및 설계 단계.** 이 문서 작성 중 소스 코드는 수정하거나 삭제하지 않았다.
- 기준 브랜치: `develop` (HEAD `a38fd3a`, 커밋 22개)
- 근거: 저장소 파일 직접 확인, `package.json` 의존성 import 검색(`client/src`), `git ls-files`, `git log`

---

## 1. 현재 프로젝트 구조 및 상태

### 1-1. 구성

```
orbit/
├── server/          Express 4 + mysql2 (CommonJS), 파일 16개
├── client/          CRA(react-scripts 5) + React 18 (JavaScript), 파일 ~25개
├── docs/           (이번에 신규 작성)
├── CLAUDE.md       (신규 작성)
└── package.json    루트: 서버 의존성 + 실행 스크립트
```

- 백엔드: `routes → controllers → models` 3계층. 라우트는 `asyncHandler`로 감쌈.
- 프론트: `App.js`에서 라우팅·레이아웃 구성, 페이지가 `api.js`를 직접 호출. 전역 상태 라이브러리 없음.
- DB: MySQL 3개 테이블(`users`, `posts`, `comments`). 서버 시작 시 `schema.sql`을 `CREATE TABLE IF NOT EXISTS`로 실행.

### 1-2. 구현 상태

| 영역                       | 구현 상태      | 비고                                                  |
| -------------------------- | -------------- | ----------------------------------------------------- |
| 게시글 목록/상세/작성/삭제 | ✅ UI + API    |                                                       |
| 게시글 수정                | ⚠️ API만 존재  | 화면 없음, `api.js`에 `updatePost`만 있고 호출처 없음 |
| 댓글 작성/목록/삭제        | ✅ UI + API    |                                                       |
| 댓글 단건 조회·수정        | ⚠️ API만 존재  | 클라이언트 함수 없음                                  |
| 회원 CRUD                  | ⚠️ API만 존재  | 클라이언트 연동 없음, 로그인 없음                     |
| 인증/인가                  | ❌ 없음        | README의 JWT 항목은 미구현                            |
| 작성자 개념                | ❌ 없음        | posts/comments ↔ users 연결 없음                      |
| About / Contact            | ❌ placeholder | 실제 내용 없음                                        |
| 테스트                     | ❌ 사실상 없음 | 클라 테스트 1건(헤더 렌더링), 서버 테스트 0건         |

### 1-3. 기술 스택 실제 값 (의존성 확인)

| 구분        | 실제 사용                     | README 기재    | 차이       |
| ----------- | ----------------------------- | -------------- | ---------- |
| 프론트 빌드 | CRA `react-scripts 5.0.1`     | Vite           | **불일치** |
| 언어        | JavaScript (`.js`/`.jsx`)     | TypeScript     | **불일치** |
| 서버 언어   | JavaScript (CommonJS)         | TypeScript     | **불일치** |
| 데이터 패칭 | axios 직접 호출 + `useEffect` | TanStack Query | **불일치** |
| 검증        | 수동 `if (!x)`                | Zod            | **불일치** |
| 인증        | 없음                          | JWT            | **불일치** |
| DB 드라이버 | mysql2                        | mysql2         | 일치       |
| 보안        | helmet, cors, bcryptjs        | 동일           | 일치       |

### 1-4. 환경설정 현황

- 실행: 루트 `npm run install:all` → `npm run dev`(서버) + `npm run client`(프론트 :3000, proxy :5000).
- 프로덕션: `npm run build` 후 `npm start` 한 프로세스에서 API와 정적 파일 서빙.
- 환경변수: `.env` (루트). `.env.example`의 `DB_NAME=bit_universe`, README 예시의 `orbit`이 다름.
- 버전 관리: `node --watch`를 쓰므로 Node 18.11 이상 필요. `engines` 필드는 없음.

---

## 2. 주요 문제점 및 개선 필요 사항

심각도: 🔴 즉시 손볼 것 / 🟠 개편 단계에서 해결 / 🟡 정리 항목

### 2-1. 보안

| 심각도 | 문제                                                                  | 근거                                   |
| ------ | --------------------------------------------------------------------- | -------------------------------------- |
| 🔴     | 인증·인가가 없어 누구나 모든 게시글, 댓글, 회원을 수정·삭제할 수 있음 | `postRoutes.js`, `userRoutes.js` 전체  |
| 🔴     | `GET /api/users`가 회원 목록(이메일 포함)을 공개                      | `userController.getUsers`              |
| 🟠     | 회원 수정·탈퇴에 본인 확인 없음                                       | `userController.updateUser/deleteUser` |
| 🟠     | 비밀번호 최소 길이·형식 검증 없음                                     | `createUser`는 존재 여부만 확인        |
| 🟠     | 이메일 형식 검증 없음                                                 | `createUser`                           |
| 🟠     | 요청 속도 제한 없음 (로그인 도입 시 필수)                             | 전역                                   |
| 🟡     | `cors()` 기본값으로 모든 출처 허용                                    | `server.js`                            |

### 2-2. 백엔드 로직

| 심각도 | 문제                                                                                                                    | 근거                                                    |
| ------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 🟠     | **입력 검증 부재**: 게시글 수정(`PUT`)에서 `title: ""`을 보내면 빈 제목이 저장됨 (작성 API는 막고 수정 API는 막지 않음) | `postController.updatePost`, `Post.update`의 `COALESCE` |
| 🟠     | 길이 제한 미검증: `title`은 VARCHAR(200)인데 서버에서 길이를 확인하지 않음. strict 모드에서는 DB 에러가 500으로 떨어짐  | `schema.sql`, 컨트롤러                                  |
| 🟠     | 숫자 ID 검증 없음: `:postId` 등을 그대로 SQL 파라미터로 넘김                                                            | 모든 `:id` 라우트                                       |
| 🟠     | 검증 로직이 컨트롤러마다 수동 반복                                                                                      | `if (!title                                             |     | !content)` 류 |
| 🟠     | 에러 응답 형식은 통일되어 있으나, 에러 코드 체계가 없음 (`{ error: "문자열" }`만 존재)                                  | `server.js`                                             |
| 🟡     | `GET /api/data` 샘플 엔드포인트가 남아 있음                                                                             | `server.js`                                             |
| 🟡     | 댓글 `post_id`를 확인하는 `Post.findById`를 댓글 생성에서만 호출. 게시글 삭제 시 CASCADE는 DB에 의존                    | `commentController.createComment`                       |
| 🟡     | `Post.update`의 `title ?? null`과 `COALESCE` 조합은 "일부 수정" 의도지만, 빈 문자열과 `null`의 의미가 구분되지 않음     | `Post.js`                                               |

### 2-3. 데이터베이스

| 심각도 | 문제                                                                                                      | 근거                              |
| ------ | --------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 🟠     | **마이그레이션 체계 없음**: `CREATE TABLE IF NOT EXISTS`라서 컬럼을 추가·변경해도 기존 DB에 반영되지 않음 | `schema.sql`, `initDatabase()`    |
| 🟠     | 시작 시마다 DB 생성과 스키마 실행을 수행. 운영 DB에서 위험한 구조                                         | `db.js`                           |
| 🟠     | 도메인 모델이 평면적: 댓글에 대댓글(부모 ID)이 없음. "스레드 플랫폼"이라는 이름과 맞지 않음               | `comments` 테이블                 |
| 🟠     | 작성자 개념 없음 (`user_id` 없음)                                                                         | `schema.sql`                      |
| 🟡     | `users.password` 컬럼명이 모호함 (`password_hash`가 더 명확)                                              | `schema.sql`                      |
| 🟡     | 날짜 컬럼이 `DATETIME`, 타임존 정책 없음                                                                  | `schema.sql`                      |
| 🟡     | `dateStrings: true`로 날짜를 문자열로 받음. 프론트마다 포맷이 달라질 수 있음                              | `db.js`                           |
| 🟡     | 목록 조회에 페이지네이션 없음 (`SELECT ... ` 전체)                                                        | `Post.findAll`, `Comment.findAll` |

### 2-4. 프론트엔드

| 심각도 | 문제                                                                                                                           | 근거                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| 🟠     | 서버 상태를 `useEffect` + `useState`로 직접 관리. 로딩·에러·캐시·재요청 로직이 페이지마다 반복                                 | `Posts.js`, `PostDetail.js`                                                   |
| 🟠     | 댓글 작성·삭제는 `try/catch`가 없음. 실패 시 unhandled promise rejection                                                       | `PostDetail.js` `handleAddComment`, `handleDeleteComment`, `handleDeletePost` |
| 🟠     | 게시글 상세 로딩 시 `getPost`와 `getComments`를 `Promise.all`로 묶어 한쪽이 실패하면 둘 다 "찾을 수 없음"으로 표시             | `PostDetail.js`                                                               |
| 🟠     | 라우트 경로 문자열이 `Sidebar`, `App`, `Link`에 흩어져 있음                                                                    | 여러 파일                                                                     |
| 🟠     | TypeScript 없음. API 응답 형태가 코드에 드러나지 않음                                                                          | 전체                                                                          |
| 🟡     | 스타일 방식 혼재: 전역 CSS(`App.css`, `index.css`), 컴포넌트별 CSS(`styles/*.css`), `styled-components`는 의존성만 있고 미사용 | 아래 2-5 참고                                                                 |
| 🟡     | 게시글 수정 화면과 회원 화면이 없음 (API만 존재)                                                                               |                                                                               |
| 🟡     | About/Contact는 내용 없는 placeholder                                                                                          |                                                                               |
| 🟡     | Footer 저작권 `© 2023`, GitHub 링크가 `Bit-Universe` 저장소를 가리킴                                                           | `Footer.jsx`                                                                  |

### 2-5. 불필요 의존성 및 중복

`client/src` 전체에서 import를 검색한 결과입니다.

| 의존성                             | 상태                             | 판단                                                  |
| ---------------------------------- | -------------------------------- | ----------------------------------------------------- |
| `styled-components`                | import 0건                       | 미사용. 제거 후보                                     |
| `styled-component` (오타, v2.8.0)  | import 0건                       | 오타로 잘못 들어간 패키지. 제거 후보                  |
| `@fortawesome/*` (3종)             | import 0건                       | 미사용. `react-icons`와 아이콘 라이브러리가 중복      |
| `react-icons`                      | Header, Footer, Sidebar에서 사용 | 유지 (아이콘 라이브러리를 하나로 통일)                |
| `cors` (client `package.json`)     | import 0건                       | 프론트에서 쓸 일 없음. 제거 후보 (서버에만 있으면 됨) |
| `web-vitals`, `reportWebVitals.js` | CRA 기본 파일                    | 측정을 실제로 보지 않는다면 제거 가능                 |
| `@testing-library/user-event`      | 확인 필요                        | 테스트 작성 시 쓰이는지 판단                          |
| `client/README.md`                 | CRA 기본 템플릿                  | 프로젝트 설명으로 교체 필요                           |

> 중복 구현: 아이콘 라이브러리 3종(`react-icons` 외에 `@fortawesome` 포함), 스타일 방식 3종(전역 CSS, 컴포넌트 CSS, styled-components 의존성).

### 2-6. 기술 부채

- **CRA 의존**: Create React App은 React 팀이 지원 중단(deprecated)을 권장하는 상태입니다. 번들러 교체가 필요한 시점입니다.
- **문서와 코드 불일치**: README 기술 스택, 프로젝트명, DB명, 저장소 주소가 실제와 다름. 이번에 `docs/01`~`06`으로 코드 기준 문서를 작성했음.
- **테스트 부재**: 서버 로직(검증, 404/409 분기)이 검증되지 않은 상태에서 리팩터링하면 회귀를 잡기 어려움.
- **설정 값 분산**: `DB_NAME` 기본값이 `db.js`와 `.env.example`에 중복됨. 환경 설정 검증 로직 없음.
- **Node 버전 미지정**: `engines` 없음.

---

## 3. 유지·제거·보류 판단

원칙: 무조건 유지하거나 폐기하지 않고, 근거를 붙입니다. **아래 항목은 제안이며, 제거는 사용자 확인 후 진행합니다.**

### 3-1. 유지 (근거와 함께)

| 항목                                       | 근거                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| 3계층 구조 (routes/controllers/models)     | 책임 분리가 명확하고 기능 추가 시 위치가 분명함. 방식은 유지하고 TypeScript로 옮긴다 |
| 응답 필드 camelCase 변환 (`AS createdAt`)  | API 소비자 입장에서 일관성 있음. 유지                                                |
| 파라미터 바인딩(`?`)                       | SQL 인젝션 방어가 되어 있음. 유지                                                    |
| bcrypt 해싱 + 응답에서 password 제외       | 올바르게 구현됨. 해시 알고리즘 유지 여부만 검토 (argon2 전환은 선택)                 |
| helmet, dotenv, cors(서버)                 | 기본 보안·설정 도구로 적절. 옵션만 정리                                              |
| `asyncHandler` 패턴                        | Express 4의 한계를 보완하는 역할. **Express 5 도입 시 불필요해지므로 그때 제거**     |
| 게시글 목록·상세·작성·삭제 UI              | 핵심 흐름이 동작함                                                                   |
| React Router 구조, `api.js` 집중 관리 패턴 | 구조가 단순하고 적절함. 유지하고 TanStack Query로 보강                               |
| Git 커밋 컨벤션 (`feat:`, `docs:`)         | 유지                                                                                 |

### 3-2. 제거 후보 (근거와 함께)

| 항목                                          | 제거 근거                          | 제거 전 확인                 |
| --------------------------------------------- | ---------------------------------- | ---------------------------- |
| `styled-component`(오타), `styled-components` | import 0건                         | 향후 CSS-in-JS 계획이 있는지 |
| `@fortawesome/*`                              | import 0건, 아이콘 중복            | 없음                         |
| client의 `cors`                               | 브라우저에서 불필요                | 없음                         |
| `GET /api/data`                               | 연결 확인용 샘플, 서비스 기능 아님 | 헬스체크 용도로 바꿀지 결정  |
| CRA 기본 `client/README.md`                   | 프로젝트 설명 아님                 | 없음                         |
| `reportWebVitals`, `web-vitals`               | 측정 결과를 보지 않음              | 성능 측정 계획 여부          |

### 3-3. 보류 (결정 필요)

| 항목                                    | 이유                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------ |
| About / Contact 페이지                  | 내용 확정 전까지 유지할지, 삭제할지 정해야 함                                        |
| 회원 API                                | 로그인 설계와 같이 결정해야 함. 인증 없이 회원 공개 조회는 위험하므로 설계 후 재정의 |
| 게시글 수정 API                         | 수정 UI를 만들지, 권한 모델을 먼저 정할지에 따라 달라짐                              |
| 댓글 단건 API (`GET/PUT /comments/:id`) | 프론트에서 쓰지 않음. 대댓글 도입 시 구조가 바뀔 가능성 큼                           |

---

## 4. 개편 후 권장 아키텍처

### 4-1. 방향

- **모노레포 + npm workspaces**: 프론트, 백엔드, 공유 타입·검증 스키마를 한 저장소에서 관리.
- **TypeScript 전면 도입**: 서버·클라이언트 모두. 공유 Zod 스키마로 요청·응답 타입을 한곳에서 정의.
- **도메인 중심 폴더 구조**: 기능 단위(posts, comments, users, auth)로 묶음.

### 4-2. 디렉터리 제안

```
orbit/
├── apps/
│   ├── web/                  # React + Vite + TypeScript
│   │   └── src/
│   │       ├── app/          # 라우터, 프로바이더, 레이아웃
│   │       ├── features/     # posts, comments, users, auth (각 api/, components/, hooks/)
│   │       ├── shared/       # ui, api 클라이언트, 유틸
│   │       └── pages/
│   └── api/                  # Express 5 + TypeScript
│       └── src/
│           ├── app.ts        # 앱 조립 (테스트 가능하도록 listen과 분리)
│           ├── server.ts     # 진입점
│           ├── config/       # 환경 변수 검증 (zod)
│           ├── db/           # 커넥션, 마이그레이션, 스키마 정의
│           ├── modules/      # posts, comments, users, auth
│           │   └── posts/
│           │       ├── posts.router.ts
│           │       ├── posts.controller.ts
│           │       ├── posts.service.ts
│           │       ├── posts.repository.ts
│           │       └── posts.schema.ts
│           ├── middlewares/  # auth, validate, error-handler, rate-limit
│           └── lib/          # errors, logger
├── packages/
│   └── shared/               # 공유 Zod 스키마, 타입, 에러 코드
├── docker-compose.yml        # MySQL 로컬 실행
├── .env.example
├── package.json              # workspaces, 공통 스크립트
└── docs/
```

### 4-3. 레이어 책임

| 레이어     | 책임                         | 하지 않는 것   |
| ---------- | ---------------------------- | -------------- |
| router     | 경로, 미들웨어 연결          | 비즈니스 로직  |
| controller | 요청 파싱, 응답 코드 결정    | SQL            |
| service    | 규칙 (권한, 중복, 존재 확인) | HTTP 객체 접근 |
| repository | SQL, 쿼리 빌더 호출          | 권한 판단      |

현재 구조는 controller가 `Post`, `Comment` 모델을 직접 호출하고 있어서 service 계층이 없습니다. 규칙이 늘어나면 controller가 비대해지므로 service를 추가합니다.

### 4-4. 데이터베이스 및 도메인 개선안

**핵심 변경**

1. **마이그레이션 도입**: `drizzle-kit` (또는 Prisma Migrate)로 버전 관리된 마이그레이션 파일 생성. `schema.sql`의 자동 실행은 제거하고, 마이그레이션은 명시적 명령(`npm run db:migrate`)으로 실행.
2. **작성자 연결**: `posts.user_id`, `comments.user_id` (FK, `ON DELETE SET NULL` 또는 탈퇴 정책 결정 후 확정).
3. **댓글 트리 구조**: `comments.parent_id` 추가 (self FK). "스레드"라는 프로젝트 목적에 맞는 핵심 변경.
4. **users 정리**: `password` → `password_hash`, `email`은 `VARCHAR(255)`로 확장, 인덱스 명확화.
5. **인덱스**: `posts(created_at)`, `comments(post_id, created_at)`.
6. **삭제 정책 명시**: 게시글 삭제 시 댓글 CASCADE 유지 여부 결정. 소프트 삭제(`deleted_at`) 도입 여부 결정.
7. **타임존**: `DATETIME`을 UTC로 저장하고 응답은 ISO 8601로 통일.

**예상 ERD (제안)**

```
users ──1:N── posts ──1:N── comments ──(parent_id)── comments
  │                             │
  └──────────1:N────────────────┘
```

**결정이 필요한 질문**

- 대댓글 깊이 제한이 있는가? (예: 1단계 또는 무제한)
- 게시글 삭제 시 댓글을 지울지, "삭제된 글입니다"로 남길지?
- 회원 탈퇴 시 작성한 글을 어떻게 할지?

### 4-5. 인증 설계 (제안)

- 로그인 후 **httpOnly 쿠키**에 짧은 수명의 access token 저장. 프론트에서 토큰을 `localStorage`에 두지 않음 (XSS 노출 방지).
- refresh token은 2차 단계에서 도입 (rotation 방식).
- 권한 확인은 **서비스 계층**에서 수행 (예: `post.userId === currentUser.id`).
- 비밀번호 해싱은 bcrypt 유지 (argon2 전환은 선택 사항).
- 응답 본문에는 토큰을 넣지 않음.

### 4-6. API 개선

- 응답 envelope 통일 여부 결정: 현재는 리소스를 그대로 반환. 목록은 `{ items, nextCursor }` 형태로 감쌀 것을 제안 (페이지네이션과 함께).
- 에러 응답에 **코드** 추가: `{ "error": { "code": "POST_NOT_FOUND", "message": "..." } }`. 프론트가 메시지 문자열 대신 코드로 분기 가능.
- 검증 실패는 422 또는 400 중 하나로 고정 (현재는 400만 사용).
- 목록 API: 커서 기반 페이지네이션 (`?cursor=&limit=`).
- 버전 prefix(`/api/v1`) 도입 여부는 공개 API 계획에 따라 결정.

---

## 5. 기술 스택 제안

| 영역            | 현재                      | 제안                                         | 이유                                                                                                 |
| --------------- | ------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 프론트 빌드     | CRA                       | **Vite**                                     | CRA 지원 중단, 개발 서버 속도                                                                        |
| 프론트 언어     | JavaScript                | **TypeScript**                               | API 타입 공유, 리팩터링 안전성                                                                       |
| 서버 프레임워크 | Express 4                 | **Express 5** (또는 Fastify)                 | `async` 에러 자동 전달로 `asyncHandler` 제거 가능. 기존 지식 재사용                                  |
| 서버 언어       | JavaScript                | **TypeScript**                               | 동일                                                                                                 |
| 검증            | 수동                      | **Zod** (공유 패키지)                        | 요청·응답·환경변수 검증을 한곳에서                                                                   |
| 서버 상태       | useEffect                 | **TanStack Query**                           | 캐시, 재요청, 로딩·에러 상태 표준화                                                                  |
| 라우팅          | react-router-dom 6        | react-router 7 또는 유지                     | 현재 사용 방식은 그대로 옮겨도 됨                                                                    |
| DB 접근         | mysql2 raw SQL            | **Drizzle ORM** (mysql2 드라이버)            | 타입 안전 쿼리, 마이그레이션 내장. SQL에 가까워 학습 부담이 작음. Prisma도 가능하나 엔진 의존성이 큼 |
| 마이그레이션    | 자동 CREATE               | **drizzle-kit**                              | 버전 관리되는 스키마 변경                                                                            |
| 인증            | 없음                      | JWT(httpOnly 쿠키) + bcrypt                  | README 계획과 일치                                                                                   |
| 보안            | helmet, cors              | helmet, cors(화이트리스트), rate-limit       | 로그인 도입 시 필요                                                                                  |
| 로깅            | console                   | **pino**                                     | 구조화 로그, 요청 ID                                                                                 |
| 테스트          | Jest(CRA) 1건             | **Vitest**(web), **Vitest + supertest**(api) | 서버 API 통합 테스트                                                                                 |
| 린트·포맷       | 없음                      | **ESLint (flat config) + Prettier**          | 규칙 자동화                                                                                          |
| 로컬 DB         | 수동 MySQL 설치           | **Docker Compose (MySQL 8)**                 | 환경 재현성, 팀원 온보딩                                                                             |
| 아이콘          | react-icons + fontawesome | react-icons 하나로 통일                      | 중복 제거                                                                                            |
| 스타일          | 전역 CSS + 컴포넌트 CSS   | CSS Modules 또는 Tailwind 중 하나 선택       | 방식 하나로 통일                                                                                     |

> 스타일 방식과 ORM은 취향 차이가 큰 영역입니다. 제안은 근거를 붙였지만 **최종 선택은 사용자 판단**입니다.

---

## 6. 환경설정 재구성 계획

### 6-1. 현재 문제

- 실행 명령이 루트 `package.json`과 `client/package.json`에 나뉘어 있음.
- 서버와 클라이언트를 두 터미널에서 따로 실행.
- DB를 수동으로 설치해야 함.
- `.env.example`과 README와 코드의 기본값이 다름.
- Node 버전 미지정.
- 프로덕션 실행 전 `npm run build`를 잊기 쉬움.

### 6-2. 재구성 항목

| 항목          | 계획                                                                     |
| ------------- | ------------------------------------------------------------------------ |
| Node 버전     | `.nvmrc` + `package.json`의 `engines` (Node 22 LTS 권장)                 |
| 패키지 매니저 | npm workspaces 유지 (기존 `package-lock.json` 흐름 보존). pnpm은 필요 시 |
| 공통 스크립트 | `npm run dev` 하나로 api와 web을 동시에 실행 (`concurrently` 또는 turbo) |
| DB            | `docker-compose.yml`로 MySQL 8 실행, 볼륨 분리                           |
| 환경변수      | `apps/api/src/config/env.ts`에서 zod로 검증. 누락 시 기동 실패           |
| 환경변수 파일 | `.env.example`을 단일 원본으로 두고 README와 값 일치                     |
| 마이그레이션  | `npm run db:migrate` (앱 기동 시 자동 실행하지 않음)                     |
| 시드 데이터   | `npm run db:seed` (개발용 샘플 글, 회원)                                 |
| 빌드          | `npm run build` = web 빌드 + api 타입체크·빌드                           |
| 린트·테스트   | `npm run lint`, `npm run test` 루트에서 실행                             |
| CI            | GitHub Actions: install → lint → typecheck → test → build                |
| 환경 분리     | `development`, `test`(별도 DB), `production`                             |

### 6-3. 테스트용 DB 분리

- `DB_NAME=orbit_test`를 별도로 두고 통합 테스트 전에 마이그레이션을 실행.
- 테스트마다 테이블을 비우는 `truncate` 헬퍼 제공.

---

## 7. 단계별 개발 로드맵

각 단계는 **동작하는 상태로 끝나야** 다음 단계로 넘어갑니다.

### Phase 0 — 정리와 기준 확정 (약 1~2일)

- [ ] 이 문서와 `CLAUDE.md` 검토 및 확정
- [ ] README를 실제 상태에 맞게 수정 (스택, 프로젝트명, DB명)
- [ ] 미사용 의존성 제거 여부 결정 후 제거 (3-2절 기준)
- [ ] 프로젝트명 통일 (Orbit / Bit-Universe 중 택1)
- [ ] 기준 스냅샷 태그 생성 (`v0.1.0-legacy`) — 개편 전 비교용

**완료 기준**: 현재 기능이 그대로 동작하고, 문서와 코드가 일치한다.

### Phase 1 — 기반 세팅 (약 3~5일)

- [ ] 모노레포 구조 생성 (`apps/web`, `apps/api`, `packages/shared`)
- [ ] API를 TypeScript + Express 5로 이관 (동작 동일 유지)
- [ ] 환경변수 zod 검증
- [ ] Docker Compose로 MySQL 실행
- [ ] Drizzle 도입, 현재 스키마를 초기 마이그레이션으로 생성
- [ ] `schema.sql` 자동 실행 제거
- [ ] ESLint, Prettier, `.nvmrc`, `engines` 설정
- [ ] CI에 lint, typecheck, build 추가

**완료 기준**: `npm run dev` 하나로 개발 환경이 올라가고, 기존 API가 같은 응답을 준다.

### Phase 2 — 백엔드 품질 (약 1주)

- [ ] service 계층 도입 (posts, comments, users)
- [ ] Zod 기반 요청 검증 미들웨어
- [ ] 에러 코드 체계 도입 (`{ error: { code, message } }`)
- [ ] 숫자 ID 검증, 길이 제한 검증
- [ ] 게시글 수정 빈 값 버그 수정 (`title: ""` 차단)
- [ ] 목록 커서 페이지네이션
- [ ] API 통합 테스트 (supertest + 테스트 DB)

**완료 기준**: 주요 API의 성공·실패 케이스가 테스트로 검증된다.

### Phase 3 — 프론트 재구성 (약 1~2주)

- [ ] Vite + TypeScript 전환 (CRA 제거)
- [ ] TanStack Query로 서버 상태 전환
- [ ] 공유 스키마 타입을 프론트에서 사용
- [ ] 페이지별 로딩·에러 처리 표준화 (try/catch 누락 해소)
- [ ] 아이콘·스타일 방식 통일
- [ ] Posts / PostDetail 기능 동등성 검증

**완료 기준**: 기존 화면이 같은 기능으로 동작하고, API 타입 오류가 빌드 단계에서 잡힌다.

### Phase 4 — 도메인 확장 (약 2주)

- [ ] `users` 스키마 정리 (`password_hash`) 마이그레이션
- [ ] 회원가입·로그인 (JWT, httpOnly 쿠키)
- [ ] 인증 미들웨어, 작성자 권한 확인
- [ ] `posts.user_id`, `comments.user_id` 추가 및 기존 데이터 처리 정책 결정
- [ ] 댓글 대댓글 (`parent_id`)
- [ ] rate-limit 적용 (로그인, 작성)
- [ ] 게시글 수정 UI

**완료 기준**: 로그인한 사용자만 작성하고, 본인 글만 수정·삭제할 수 있다.

### Phase 5 — 운영 준비 (이후)

- [ ] 구조화 로그, 요청 ID
- [ ] 목록 캐시 전략 검토
- [ ] 소프트 삭제, 탈퇴 정책 구현
- [ ] 배포 구성 (프론트 정적 호스팅 + API 컨테이너)
- [ ] 모니터링, 에러 추적

---

## 8. 가장 먼저 진행할 작업과 권장 브랜치명

### 8-1. 첫 작업

**Phase 0의 "문서와 코드 일치" + "미사용 의존성 정리"를 먼저 진행합니다.**

이유:

1. 이후 모든 리팩터링의 기준선이 필요합니다. 기준이 흔들린 상태에서 구조를 바꾸면 "무엇이 바뀌었는지"를 검증할 수 없습니다.
2. 미사용 의존성 제거는 동작 변화가 없어서 위험이 가장 낮습니다.
3. README와 `.env.example`의 불일치는 새 팀원이 가장 먼저 부딪히는 문제입니다.

구체적 첫 작업 순서:

1. 현재 상태에서 `npm run install:all`, `npm run build`, `npm start`가 실제로 되는지 확인 (MySQL 필요)
2. 기준 태그 `v0.1.0-legacy` 생성
3. 미사용 의존성 제거 (3-2절 목록 중 사용자 승인 항목)
4. README 기술 스택·실행 방법 수정, `.env.example`과 값 통일
5. 프로젝트명 결정 후 일괄 반영

### 8-2. 권장 브랜치명

현재 브랜치는 `develop`이고, 기존 PR은 `frontend`, `backend`, `beakend`, `BackUp` 같은 이름을 썼습니다. 커밋 메시지는 `feat:`, `docs:` 규칙입니다.

| 용도                       | 브랜치명                     | 기준      |
| -------------------------- | ---------------------------- | --------- |
| 첫 작업 (Phase 0)          | `chore/project-baseline`     | `develop` |
| 모노레포·TS 전환 (Phase 1) | `refactor/monorepo-setup`    | `develop` |
| 백엔드 품질 (Phase 2)      | `refactor/api-service-layer` | `develop` |
| 프론트 재구성 (Phase 3)    | `refactor/web-vite-query`    | `develop` |
| 인증·도메인 확장 (Phase 4) | `feat/auth-and-threads`      | `develop` |

> 브랜치 이름을 `refactor/...`로 시작하면 기능 변화가 없는 작업임을 드러냅니다. Phase 0에 `chore/`를 쓰는 이유는 문서와 설정 정리이기 때문입니다.

---

## 부록 A. 검증 항목 체크리스트 (다음 단계 시작 전)

- [ ] `npm run install:all` 성공
- [ ] MySQL 연결 후 `npm run dev`, `npm run client` 기동
- [ ] `/api/posts` CRUD 수동 확인
- [ ] `/api/comments` CRUD 수동 확인
- [ ] `npm run build` 후 `npm start`로 SPA 접속 확인
- [ ] 게시글 상세에서 댓글 작성·삭제 확인
- [ ] 위 결과를 기록해 두고 Phase 1 이후 같은 시나리오로 비교

## 부록 B. 확인한 근거 목록

- `client/src` 전체 import 검색 (styled, fortawesome, react-icons, cors, web-vitals)
- `server/controllers/postController.js`의 `updatePost`에서 빈 문자열 허용 여부
- `server/db/schema.sql`의 테이블 정의
- `server/config/db.js`의 `initDatabase()` 실행 방식
- `client/src/pages/PostDetail.js`의 댓글 작성·삭제 핸들러
- `git log` 22개 커밋, 브랜치 `develop`
