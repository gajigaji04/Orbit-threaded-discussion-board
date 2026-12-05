# 09. 개편 계획 v3 (승인 항목 반영본)

- 작성일: 2026-12-03
- 이전 문서: `docs/08-redesign-plan-v2.md` (이 문서로 대체됨)
- 이번 단계: **계획서 갱신만 수행.** 코드 수정, 의존성 삭제, 커밋 없음.
- 상태: 의존성 제거와 프로젝트명, 대댓글 정책, 삭제 정책 **확정**. 회원 API는 **미확정**.

---

## 1. 결정 기록

| 항목 | 결정 | 상태 |
| --- | --- | --- |
| 스타일 | Tailwind CSS | 확정 (v2) |
| ORM | Drizzle | 확정 (v2) |
| About, Contact | 보류 | 확정 (v2) |
| 댓글 단건 API | 보류 | 확정 (v2) |
| 게시글 수정 API | 유지 | 확정 (v2) |
| 회원 API | **A 선택** (공개 프로필과 본인 개인정보 API 분리, 공개 회원 목록·이메일 공개 불허) | 확정 (10번 4절) |
| 의존성 제거 | 승인 목록 5개 (2절) | 승인 완료, 실행은 별도 지시 후 |
| 프로젝트명 | **Orbit** | 확정 (4절) |
| 대댓글 깊이 | **최대 2단계** (댓글 + 대댓글) | 확정 (6절) |
| 게시글 삭제 | **소프트 삭제**, 댓글과 대댓글 유지 | 확정 (6절). 세부 정책은 제안 포함 |

---

## 2. 의존성 제거 계획

### 2-1. 사용처 확인 결과

`client/src` 전체를 대상으로 import와 참조를 다시 검색했습니다 (`node_modules` 제외).

| 패키지 | 소스 내 사용처 | 판단 | 조치 |
| --- | --- | --- | --- |
| `styled-components` | 0건 | 미사용 | `client/package.json`에서 제거 |
| `styled-component` (오타, 2.8.0) | 0건 | 미사용 | 제거 |
| `cors` (client) | 0건 | 미사용. 서버에는 별도로 있음 | `client/package.json`에서만 제거. 루트 `package.json`의 `cors`는 유지 |
| `web-vitals` | `reportWebVitals.js` 한 곳 | 해당 파일과 함께 제거 | 아래 2-2 참고 |
| `reportWebVitals.js` | `index.js`에서 import 후 호출 | 측정 결과를 사용하지 않음 | `index.js`의 import, 호출, 주석 함께 제거 후 파일 삭제 |
| `@fortawesome/*` (3종) | **0건** | 미사용 | 대체 아이콘 불필요. 아래 2-3 참고 |

### 2-2. reportWebVitals 제거 시 함께 바뀌는 코드

`client/src/index.js`에서 아래 세 부분을 제거합니다.
- `import reportWebVitals from './reportWebVitals';`
- `reportWebVitals();` 호출
- 그 위의 안내 주석 (`// If you want to start measuring performance...`)

이 외의 코드는 건드리지 않습니다.

### 2-3. @fortawesome 대체 판단

- 현재 소스에서 `@fortawesome`을 import하는 곳이 없으므로 **대체할 아이콘이 없습니다.**
- 사용 중인 아이콘은 모두 `react-icons`입니다 (Header 3개, Sidebar 4개, Footer 1개).
- 따라서 `react-icons`를 아이콘 라이브러리로 **단일화**하고, `@fortawesome/*` 3종은 대체 없이 제거합니다.
- 나중에 아이콘이 더 필요하면 `react-icons`에서 찾습니다.

### 2-4. styled-components와 Tailwind

- 현재 사용처가 없어서 제거해도 화면에 영향이 없습니다.
- Tailwind 전환(Phase 3)에서 스타일을 옮길 때 styled-components를 다시 쓰지 않습니다.

### 2-5. 실행 순서 (승인 후 진행)

1. 사용처 재검색 (실행 직전에 한 번 더 확인)
2. `client/src/index.js`에서 reportWebVitals 관련 줄 제거
3. `client/src/reportWebVitals.js` 삭제
4. `client/`에서 `npm uninstall styled-components styled-component cors web-vitals @fortawesome/fontawesome-svg-core @fortawesome/free-solid-svg-icons @fortawesome/react-fontawesome` 실행 (`package.json`과 `package-lock.json` 함께 갱신)
5. `npm run build` 성공 확인
6. `npm --prefix client test` 실행 (현재 1건 통과 여부 확인)
7. 헤더, 사이드바, 푸터 아이콘이 그대로 보이는지 화면 확인

> 제거 목록에 없는 패키지는 건드리지 않습니다. `@testing-library/user-event`, `react-scripts` 등은 이번 승인 범위가 아닙니다.

---

## 3. 대상 제외 항목

| 항목 | 상태 |
| --- | --- |
| 회원 API | 확정 (A). 10번 문서 4절 참고 |
| About, Contact | 보류 |
| 댓글 단건 API (`GET/PUT /api/comments/:id`) | 보류. 대댓글 도입 후 재검토 |

---

## 4. 프로젝트명: Orbit

### 4-1. 변경 대상

| 파일 | 현재 값 | 변경 후 |
| --- | --- | --- |
| `package.json` | `"name": "bit-universe"` | `"name": "orbit"` |
| `client/public/index.html` | `<title>Bit-Universe</title>`, description에 `Bit-Universe 커뮤니티 게시판` | `Orbit` |
| `client/src/components/Header.jsx` | `Bit-Universe` | `Orbit` |
| `client/src/pages/Home.js` | `Welcome to Bit-Universe` | `Welcome to Orbit` |
| `client/src/components/Footer.jsx` | `© 2023 Bit-Universe`, GitHub 링크 `…/Bit-Universe` | 이름 변경, 링크는 실제 저장소 주소로 교체 |
| `client/src/App.test.js` | `getByText("Bit-Universe")` | 변경된 이름으로 수정 (테스트와 함께 바꿔야 실패하지 않음) |
| `server/server.js`, `server/db/schema.sql` | 주석 `Bit-Universe` | `Orbit` |
| `server/config/db.js` | `DB_NAME` 기본값 `bit_universe` | `orbit` |
| `.env.example` | `DB_NAME=bit_universe` | `DB_NAME=orbit` |
| `docs/*` | 여러 곳 | 신규 문서부터 Orbit으로 작성, 기존 문서는 Phase 0에서 일괄 정정 |

### 4-2. 주의 사항

- **DB 이름 변경**: 로컬에 이미 `bit_universe` 데이터베이스가 있다면 `orbit`은 새로 만들어집니다. 기존 데이터는 자동으로 옮겨지지 않습니다. 개발용 데이터라면 재시드로 충분하고, 보존이 필요하면 `RENAME DATABASE`는 MySQL 8에서 지원되지 않으므로 덤프 후 복원이 필요합니다.
- **푸터 GitHub 링크**: 현재 `Bit-Universe` 저장소를 가리킵니다. 실제 저장소 주소를 `git remote -v`로 확인한 뒤 맞춥니다. 저장소 이름은 별도 결정 사항입니다.
- **연도 표기** (`© 2023`): 실제 운영 기간에 맞춰 바꿀지 결정이 필요합니다. 이 계획에서는 연도를 바꾸지 않습니다.

---

## 5. 회원 API: A 선택 (확정, 세부는 10번 문서 4절)

> 2026-12-03 결정: A 선택. 프로필 페이지 필요. 공개 회원 목록과 이메일 공개는 허용하지 않음. 아래 비교표는 결정 근거로 남겨 둠.

결정 전에 각 선택지의 차이를 정리했습니다. 세 선택지 모두 **로그인 도입이 전제**입니다. 로그인 없이는 "본인" 판단이 불가능하기 때문입니다.

### 5-1. 엔드포인트 비교

| 기능 | 현재 | A. 최소 구성 | B. 공개 프로필 | C. 현 구조 + 권한 |
| --- | --- | --- | --- | --- |
| 가입 | `POST /api/users` | `POST /api/users` | `POST /api/users` | 동일 |
| 로그인 | 없음 | `POST /api/auth/login` | 동일 | 동일 |
| 로그아웃 | 없음 | `POST /api/auth/logout` | 동일 | 동일 |
| 내 정보 조회 | 없음 | `GET /api/me` | `GET /api/me` | `GET /api/me` (추가 시) |
| 내 정보 수정 | `PUT /api/users/:id` | `PATCH /api/me` | `PATCH /api/me` | `PUT /api/users/:id` (본인만) |
| 탈퇴 | `DELETE /api/users/:id` | `DELETE /api/me` | `DELETE /api/me` | `DELETE /api/users/:id` (본인만) |
| 전체 목록 | `GET /api/users` | **제거** | **제거** | 유지 |
| 단건 조회 | `GET /api/users/:id` | **제거** | `GET /api/users/:id` (닉네임만) | 유지 |

### 5-2. 노출되는 정보 비교

| 정보 | A | B | C |
| --- | --- | --- | --- |
| 이메일 | 본인에게만 | 본인에게만 | **목록과 단건에서 누구에게나 노출** (권한 추가만으로는 해결되지 않음) |
| 아이디 | 게시글 작성자 표시를 위해 공개 | 공개 | 공개 |
| 가입일 | 본인에게만 | 공개 여부 선택 | 목록과 단건에서 노출 |

> **중요한 점**: A를 골라도 아이디는 게시글과 댓글의 작성자 이름으로 어차피 보입니다. A와 B의 실제 차이는 "회원 목록 전체"와 "이메일"을 공개할지에 있습니다.

### 5-3. 구현 난이도와 영향

| 항목 | A | B | C |
| --- | --- | --- | --- |
| 추가 코드 | 인증 미들웨어, `/me` 라우트 | A와 동일 + 공개 프로필 응답 필터 | 권한 확인 로직을 모든 수정·삭제에 추가 |
| 관리자 개념 | 불필요 | 불필요 | **필요** (목록 조회를 관리자에게만 허용하려면) |
| 보안 위험 | 낮음 | 낮음 | 중간 (목록 공개가 남음) |
| 나중에 목록이 필요해질 때 | 다시 추가 | 다시 추가 | 이미 있음 |

### 5-4. 제 의견

- 게시판 서비스에서 회원 목록을 공개할 이유는 많지 않습니다.
- **A**는 이메일 노출을 근본적으로 막고, 구현도 가장 단순합니다.
- 작성자 이름 표시가 필요하므로 B에서 "공개 프로필"을 따로 두는 것과 큰 차이가 없습니다. 차이가 나는 경우는 프로필 페이지를 별도로 만들 때뿐입니다.
- 목록이 꼭 필요하다면 C를 택하되, 이메일은 응답에서 빼는 것을 조건으로 합니다.

결정 시 알려 주실 내용: **A / B / C 중 하나**, 그리고 프로필 페이지가 필요한지 여부.

---

## 6. 게시글과 댓글 정책

### 6-1. 게시글 소프트 삭제

**결정 사항**: 삭제 시 게시글을 물리적으로 지우지 않고, 삭제 상태로 표시합니다. 댓글과 대댓글은 유지합니다.

**데이터 모델 (제안)**

- `posts.deleted_at DATETIME NULL` 추가. `NULL`이면 정상, 값이 있으면 삭제됨.
- 삭제 시 `title`과 `content`는 DB에 남기되, **API 응답에서는 반환하지 않습니다.**
  - 이유: 복구 가능성을 남기고, 응답 실수로 삭제된 본문이 노출되는 것을 막기 위함.
  - 물리적 정리(purge)는 Phase 5에서 보존 기간을 정한 뒤 진행.
- 기존 `posts.title`과 `posts.content`의 `NOT NULL`은 유지합니다.

**API 동작 (제안)**

| 요청 | 삭제 전 | 삭제 후 |
| --- | --- | --- |
| `GET /api/posts` (목록) | 포함 | **제외** (`deleted_at IS NULL`) |
| `GET /api/posts/:id` (상세) | 정상 응답 | **200**, `isDeleted: true`, `title`과 `content`는 `null`, `deletedAt` 포함 |
| `GET /api/comments?postId=` | 정상 응답 | **정상 응답 유지** (댓글은 계속 보임) |
| `PUT /api/posts/:id` (수정) | 정상 | **409** `POST_DELETED` |
| `DELETE /api/posts/:id` | 정상 | 삭제 완료 |
| `DELETE /api/posts/:id` (이미 삭제됨) | - | **404** `POST_NOT_FOUND` |
| `POST /api/comments` (삭제된 글에 댓글) | 정상 | **409** `POST_DELETED` (제안) |

**상세 응답 예시 (삭제된 글)**

```json
{
  "id": 12,
  "title": null,
  "content": null,
  "isDeleted": true,
  "createdAt": "2026-12-01 10:00:00",
  "updatedAt": "2026-12-03 09:00:00",
  "deletedAt": "2026-12-03 09:00:00"
}
```

**화면 동작 (제안)**

- 목록에서는 삭제된 글이 보이지 않습니다.
- 직접 URL로 들어가면 본문 대신 **"삭제된 게시글입니다."**를 표시합니다.
- 수정, 삭제 버튼은 숨기고, 댓글 입력창은 비활성화합니다.
- 댓글과 대댓글은 읽기 전용으로 계속 보입니다.

**정책 확인이 필요한 부분 (제안이라 확정 아님)**

- 삭제된 글에 새 댓글을 막을지 (제안: 막음)
- 삭제된 글의 상세 응답을 `200`으로 줄지, `410 Gone`으로 줄지 (제안: `200`. 댓글을 같은 페이지에 보여야 해서)

### 6-2. 대댓글 (최대 2단계)

**결정 사항**: 댓글과 대댓글까지만 허용합니다. 대댓글에 다시 답글을 달 수 없습니다.

**데이터 모델 (제안)**

- `comments.parent_id INT NULL` 추가, `posts`와 같은 방식으로 `comments`를 가리키는 self FK.
  - `parent_id IS NULL`: 일반 댓글 (1단계)
  - `parent_id`가 있음: 대댓글 (2단계). 값은 반드시 일반 댓글의 ID.
- 2단계를 넘는 구조를 막는 규칙은 **서비스 계층**에서 확인합니다.
  - 부모 댓글이 같은 게시글에 속하는지 확인
  - 부모 댓글의 `parent_id`가 `NULL`인지 확인 (아니면 대댓글에 대한 답글이므로 거부)

**API 동작 (제안)**

| 요청 | 조건 | 응답 |
| --- | --- | --- |
| `POST /api/comments` | `parentId` 없음 | 일반 댓글 생성 |
| `POST /api/comments` | `parentId`가 일반 댓글 | 대댓글 생성 (201) |
| `POST /api/comments` | `parentId`가 대댓글 | **400** `COMMENT_DEPTH_EXCEEDED` |
| `POST /api/comments` | `parentId`가 다른 게시글의 댓글 | **400** `INVALID_PARENT` |
| `GET /api/comments?postId=` | - | **중첩 구조로 반환** (`replies` 배열) |

**응답 예시 (제안)**

```json
[
  {
    "id": 1,
    "postId": 12,
    "content": "좋은 글이네요",
    "createdAt": "2026-12-03 09:10:00",
    "replies": [
      { "id": 2, "postId": 12, "parentId": 1, "content": "동의합니다", "createdAt": "2026-12-03 09:12:00" }
    ]
  }
]
```

- 대댓글 목록은 1단계 중첩이므로 `replies`에는 2단계 댓글만 들어갑니다.
- 평면 목록이 필요하면 `?flat=true` 같은 옵션을 나중에 추가할 수 있습니다. 지금은 필요하지 않습니다.

### 6-3. 댓글 삭제 (확정: Q14, 2026-12-04)

지금까지 결정된 내용에 댓글 삭제 정책은 없어서 아래를 제안합니다.

- **댓글도 소프트 삭제** (`comments.deleted_at`). 게시글 정책과 같은 방식으로 맞춥니다.
- 이유: 일반 댓글을 지우면 달린 대댓글이 고아가 되므로, 둘 중 하나의 처리 방식이 필요합니다.
- 화면: 삭제된 댓글은 **"삭제된 댓글입니다."**로 표시하고, 대댓글은 유지합니다.
- 대댓글 삭제는 그 대댓글만 소프트 삭제합니다.

> 이 정책은 사용자 확인 후 확정합니다.

### 6-4. CASCADE 처리

- 소프트 삭제로 바꾸면 게시글 삭제 시 CASCADE는 발생하지 않습니다.
- `comments.post_id`의 `ON DELETE CASCADE`는 **물리적 정리(purge)를 위해 남겨 둡니다.**
- 마이그레이션 때 `schema.ts`에서 이 관계를 명시적으로 적고, 주석으로 이유를 남깁니다.

### 6-5. 문서 반영 범위

- `docs/03-erd.md`: `posts.deleted_at`, `comments.parent_id`, `comments.deleted_at` 추가
- `docs/04-api-specification.md`: 삭제 동작, 상세 응답 형식, 대댓글 응답 형식, 새 에러 코드 반영
- `docs/01-project-overview.md`: 기능 범위에 대댓글과 삭제 정책 반영

---

## 7. 갱신된 로드맵

### Phase 0 — 기준 정리 (약 1~2일)

- [x] 현재 상태 실행 확인 (`npm run install:all`, `npm run build`, `npm start`, MySQL 필요). 2026-12-03 MySQL 8.0 연결, 게시글 CRUD 확인
- [x] 기준 태그 `v0.1.0-legacy` (d0a0c11, 로컬 태그. 원격 push는 보류)
- [x] 프로젝트명 Orbit 일괄 변경 (4절 목록)
- [x] 의존성 제거 실행 (2절)
- [x] `index.js`에서 reportWebVitals 제거, 파일 삭제
- [x] README 기술 스택·실행 방법 정정, `.env.example` 값 통일
- [x] `docs/01`~`06` 정정 (Orbit, 삭제·대댓글 정책 반영은 Phase 2 이후). 01, 03, 04는 어긋난 내용이 없어 변경 없음

**완료 기준**: 기존 기능이 그대로 동작하고, 이름과 의존성이 정리된 상태.

### Phase 1 — 기반 세팅 (약 3~5일)

- [ ] npm workspaces 모노레포 (`apps/web`, `apps/api`, `packages/shared`)
- [ ] API를 TypeScript + Express 5로 이관 (동작 동일)
- [ ] Drizzle 도입, 현재 스키마를 초기 마이그레이션으로 생성
- [ ] `schema.sql` 자동 실행 제거
- [ ] 환경변수 zod 검증, Docker Compose MySQL
- [ ] ESLint, Prettier, `.nvmrc`, `engines`, CI

**완료 기준**: `npm run dev` 한 번으로 개발 환경이 뜨고, 기존 API가 같은 응답을 반환.

### Phase 2 — 백엔드 품질 + 삭제 정책 (약 1~1.5주)

- [x] service 계층 (posts, comments), `server/src/services/`
- [x] Zod 요청 검증, 새 오류에 `code` 추가 (`{ error, code }`, 기존 오류 형식 유지, docs/13 D5)
- [ ] 숫자 ID 검증 (보류: 승인 범위 밖, 기존 A4 계약 유지). 길이 제한은 Phase 1에서 완료
- [x] **게시글 수정 빈 값 차단** (공백만 있는 제목·내용, D6)
- [x] **게시글 소프트 삭제** (`posts.deleted_at`, 6-1절 API 동작). 댓글도 같은 방식 (`comments.deleted_at`)
- [x] 오프셋 기반 목록 페이지네이션 (D1, D2: cursor에서 offset으로 변경)
- [x] 특성 테스트 확장 (node:test 유지, supertest 미도입, D11)

**완료 기준**: 삭제 후 목록에서 사라지고, 상세에서 "삭제된 게시글" 응답이 나오며, 수정이 거부되는 것이 테스트로 검증됨.

### Phase 3 — 프론트 재구성 (약 1~2주)

- [x] Vite + TypeScript 전환 (CRA 제거). 테스트는 Vitest로 전환 (승인 Q2·Q3)
- [x] Tailwind CSS 도입, 기존 CSS 이관 후 삭제 (승인 Q5, 화면 픽셀 동일 확인)
- [x] TanStack Query (승인 Q4)
- [x] 게시글 수정 UI
- [x] 삭제된 게시글 화면, 댓글 화면 (삭제 댓글 표시, 삭제 글 댓글 입력 제한)
- [x] 목록 페이지네이션 UI
- [ ] 대댓글 화면: **Phase 4로 이관** (`comments.parent_id` 필요, `docs/14` Q1)
- [x] 에러 처리 (댓글 작성·삭제, 게시글 삭제·수정의 실패를 화면에 표시)
- [x] About, Contact 보류 상태 유지

**완료 기준** (Q1 정정 반영): 게시글 수정, 삭제 상태 표시, 페이지 이동이 화면에서 동작. 대댓글 작성은 Phase 4 완료 기준으로 옮김.

### Phase 4 — 대댓글과 인증 (약 2주)

- [ ] `comments.parent_id` 마이그레이션, 2단계 제한 로직
- [ ] `comments.deleted_at` 마이그레이션 (6-3절 확정됨, Q14)
- [ ] `users` 정리 (`password` → `password_hash`)
- [ ] 로그인·로그아웃 (JWT, httpOnly 쿠키)
- [ ] **회원 API 구현** (A 확정, 4A·4C에 분산. 10번 문서 10절)
- [ ] `posts.user_id`, `comments.user_id` 추가, 기존 데이터 처리 정책 결정
- [ ] 작성자 권한 확인 (service 계층)
- [ ] rate-limit (로그인, 작성)

**4B 관리자 임기·지명·갱신**: 설계는 docs/10 2-9절. 구현 순서와 결정 항목(D1~D5)도 2-9절 참고.

**완료 기준**: 대댓글이 2단계까지만 동작하고, 로그인한 사용자만 작성·수정할 수 있음.

### Phase 5 — 운영 준비 (이후)

- [ ] 구조화 로그, 요청 ID
- [ ] 삭제 데이터 보존 기간과 purge 정책
- [ ] 배포 구성, 모니터링

---

## 8. 남은 결정 항목

| 번호 | 항목 | 선택지 |
| --- | --- | --- |
| 1 | 회원 API | **해결됨: A** (10번 4절) |
| 2 | 프로필 페이지 필요 여부 | **해결됨: 필요** (10번 4절) |
| 3 | 삭제된 글에 댓글 허용 여부 | **결정: 막음 (Phase 2 승인)** |
| 4 | 삭제된 글 상세 상태 코드 | **결정: 200 (Phase 2 승인)** |
| 5 | 댓글 삭제 방식 | **결정: 소프트 삭제 (Phase 2 승인)** |
| 6 | GitHub 저장소 이름 | **결정: Orbit으로 변경. 저장소 이전은 별도 진행** (이전 전까지 푸터 링크와 `origin`은 `Bit-Universe` 유지) |
| 7 | 푸터 연도 표기 | **결정: `2023–2026`** |
| 8 | DB 이름 변경 시 기존 로컬 데이터 | **보류: 데이터 확인 후 결정** (재시드 / 덤프 복원) |
| 9 | 정지 중 프로필 수정 차단 (Q15) | **결정: 차단 (4A 승인)** |
| 10 | 관리자 비밀번호 최소 길이 (Q17) | **결정: 12자 (4A 승인)** |

---

## 9. 다음 단계

- 승인된 의존성 제거는 **실행 지시를 받은 뒤** 2절 순서대로 진행합니다.
- 프로젝트명 변경(4절)도 같은 Phase 0 작업으로 묶어서 진행할 수 있습니다. 지시해 주시면 함께 진행합니다.
- 회원 API는 A로 확정되었습니다 (10번 문서 4절).
- 삭제 관련 제안(6-1, 6-3)은 확인 후 확정합니다.
