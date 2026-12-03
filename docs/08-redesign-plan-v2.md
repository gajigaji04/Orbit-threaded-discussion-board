# 08. 개편 계획 v2 (결정 반영본)

- 작성일: 2026-12-03
- 기준 문서: `docs/07-project-analysis-and-redesign.md` (분석 근거와 문제점 목록)
- 상태: **스택과 기능 범위 확정** (회원 API, 의존성 제거는 보류)
- 이번 단계에서 코드 변경, 파일 삭제, 의존성 제거는 **하지 않음**

---

## 1. 확정된 결정

| 항목 | 결정 | 비고 |
| --- | --- | --- |
| 스타일 | **Tailwind CSS** | 기존 전역 CSS와 `styles/*.css`는 Tailwind 전환 시 제거 대상. 제거는 3절 승인 후 진행 |
| ORM | **Drizzle ORM** (mysql2 드라이버) + drizzle-kit 마이그레이션 | 007 문서의 Drizzle 제안 채택 |
| About 페이지 | **보류** | 내용 확정 전까지 라우트와 파일 유지 |
| Contact 페이지 | **보류** | 동일 |
| 회원 API | **보류** (아래 4절 질문에 답하면 결정) | 현재 상태 유지, 신규 작업 대상 아님 |
| 게시글 수정 API | **유지** | 단, 빈 값 검증 추가와 수정 UI 구현을 함께 진행 |
| 댓글 단건 API (`GET/PUT /comments/:id`) | **보류** | 대댓글 구조 확정 후 재결정 |
| 의존성 제거 | **보류** (07 문서 3-2절 목록을 검토 후 별도 승인) | 승인 전까지 어떤 패키지도 삭제하지 않음 |

---

## 2. 최종 기술 스택

확정 항목은 굵게 표시하고, 나머지는 07 문서 제안을 그대로 따릅니다.

| 영역 | 스택 | 상태 |
| --- | --- | --- |
| 프론트 빌드 | **Vite** | 제안 (Phase 3) |
| 프론트 언어 | **TypeScript** | 제안 (Phase 1·3) |
| 프론트 스타일 | **Tailwind CSS** | **확정** |
| 서버 프레임워크 | Express 5 | 제안 (Phase 1) |
| 서버 언어 | TypeScript | 제안 (Phase 1) |
| ORM | **Drizzle ORM** + mysql2 | **확정** |
| 마이그레이션 | drizzle-kit | **확정** (Drizzle과 함께) |
| 검증 | Zod (공유 패키지 `packages/shared`) | 제안 (Phase 1) |
| 서버 상태 | TanStack Query | 제안 (Phase 3) |
| 인증 | JWT (httpOnly 쿠키) + bcrypt | 제안 (Phase 4) |
| 로깅 | pino | 제안 (Phase 5) |
| 테스트 | Vitest (web), Vitest + supertest (api) | 제안 (Phase 2·3) |
| 린트·포맷 | ESLint (flat config) + Prettier | 제안 (Phase 1) |
| 로컬 DB | Docker Compose (MySQL 8) | 제안 (Phase 1) |
| 아이콘 | react-icons 단일 사용 | 제안 (3절 승인 후 반영) |

### 2-1. Tailwind 도입 시 주의

- Tailwind 도입과 Vite 전환을 **같은 단계(Phase 3)에서** 한다. CRA에서 Tailwind를 붙이면 설정이 두 번 바뀝니다.
- 기존 `App.css`, `index.css`, `styles/*.css`의 클래스를 옮긴 뒤 삭제합니다. 옮기기 전에 삭제하지 않습니다.
- `styled-components`는 Tailwind와 역할이 겹치므로 3절 목록에서 제거 후보로 확정 표시합니다. 제거 승인은 별도로 받습니다.
- Tailwind 클래스는 긴 문자열이 되기 쉬우므로 반복되는 UI는 `shared/ui` 컴포넌트로 묶습니다.

### 2-2. Drizzle 도입 시 주의

- 스키마는 `apps/api/src/db/schema.ts`에 TypeScript로 정의합니다. 기존 `schema.sql`은 초기 마이그레이션의 기준 자료로만 씁니다.
- 마이그레이션은 `npm run db:generate`로 파일을 만들고 `npm run db:migrate`로 적용합니다. 앱 기동 시 자동 실행하지 않습니다.
- raw SQL이 필요한 경우 Drizzle의 `sql` 템플릿을 사용하고, 파라미터는 항상 바인딩합니다.
- 기존 `mysql2` 직접 호출 코드는 Phase 1에서 repository 계층으로 옮깁니다.

---

## 3. 기능 범위

### 3-1. 유지 및 개발 대상

| 기능 | 범위 | 단계 |
| --- | --- | --- |
| 게시글 목록 | 조회, 페이지네이션(커서) 추가 | Phase 2, 3 |
| 게시글 상세 | 조회 | 유지 |
| 게시글 작성 | 작성, 검증 강화 | Phase 2 |
| 게시글 **수정** | API 유지 + 빈 값 차단 + 수정 UI 구현 | Phase 2 (API), Phase 3 (UI) |
| 게시글 삭제 | 삭제, 댓글 함께 삭제 정책 유지 | 유지 |
| 댓글 작성·목록·삭제 | 유지, 프론트 에러 처리 보강 | Phase 3 |
| 댓글 대댓글 | 신규 (`parent_id`) | Phase 4 (깊이 정책은 확정 후) |
| 로그인·인증 | 신규 | Phase 4 |
| 작성자 연결 | 신규 (`posts.user_id`, `comments.user_id`) | Phase 4 |

### 3-2. 보류 항목

| 항목 | 보류 사유 | 재결정 조건 |
| --- | --- | --- |
| About 페이지 | 내용 미정 | 소개 문구 또는 제거 방침 확정 시 |
| Contact 페이지 | 내용 미정 | 연락 수단 확정 시 |
| 회원 API 전체 | 4절 질문에 대한 답변 필요 | 4절 답변 후 |
| 댓글 단건 API (`GET/PUT /comments/:id`) | 대댓글 구조에 따라 바뀔 수 있음 | Phase 4 설계 시 |

---

## 4. 회원 API 검토 자료

요청하신 대로 현재 회원 API의 목록과 용도를 정리했습니다. 각 항목 옆에 확인이 필요한 질문을 적었습니다.

| 메서드 | 경로 | 현재 용도 | 현재 상태 | 확인 질문 |
| --- | --- | --- | --- | --- |
| POST | `/api/users` | 회원 가입 | 중복 시 409, bcrypt 해싱 | 가입 API는 유지하는지 |
| GET | `/api/users` | 전체 회원 목록 | **이메일 포함 공개**, 인증 없음 | 목록이 실제로 필요한지. 필요하다면 관리자 전용인지, 공개 닉네임 목록인지 |
| GET | `/api/users/:userId` | 회원 단건 조회 | 누구나 조회 가능 | 공개 프로필이 필요한지. 필요하다면 이메일을 빼는지 |
| PUT | `/api/users/:userId` | 아이디·이메일·비밀번호 수정 | **본인 확인 없음** | 로그인 도입 후 "내 정보 수정"으로 바꿀지 |
| DELETE | `/api/users/:userId` | 회원 탈퇴 | **본인 확인 없음**, 작성 글 처리 정책 없음 | 탈퇴 기능을 둘지. 둔다면 글은 남길지 지울지 |

### 4-1. 설계 방향 (선택지)

회원 API는 로그인 설계와 맞물리므로, 아래 세 가지 중 하나를 고르면 됩니다.

- **A. 최소 구성**: 가입, 로그인, 내 정보 조회(`GET /api/me`), 내 정보 수정(`PATCH /api/me`). 목록과 단건 조회는 제거. 공개 정보 노출을 가장 줄임.
- **B. 공개 프로필 유지**: A에 더해 `GET /api/users/:id`를 닉네임만 반환하는 공개 프로필로 둠. 목록은 제거.
- **C. 현재 구조 유지 후 권한만 추가**: 기존 엔드포인트를 그대로 두고 본인 또는 관리자만 수정·삭제하도록 권한 확인을 추가. 목록 공개 문제는 여전히 남음.

> 추천: **A**. 게시판 서비스에서 회원 목록을 공개할 이유가 적고, 이메일 노출을 근본적으로 막을 수 있습니다. 다만 목록이 기능으로 필요하다면 B를 선택하세요.

---

## 5. 갱신된 단계별 로드맵

의존성 제거는 3-2절 승인 후에만 진행합니다. 따라서 Phase 0의 의존성 항목은 "승인 대기"로 표시합니다.

### Phase 0 — 기준 정리 (약 1~2일)

- [ ] 현재 상태 점검: `npm run install:all`, `npm run build`, `npm start` (MySQL 필요)
- [ ] 기준 태그 `v0.1.0-legacy` 생성
- [ ] README 기술 스택·실행 방법을 실제 상태에 맞게 수정 (**최종 스택 방향도 함께 명시**)
- [ ] `.env.example`과 README의 `DB_NAME` 값 통일
- [ ] 프로젝트명 결정 (Orbit / Bit-Universe)
- [ ] **승인 대기**: 07 문서 3-2절 의존성 제거 목록
- [ ] **승인 대기**: 회원 API 방향 (4-1절 A/B/C)

**완료 기준**: 현재 기능이 그대로 동작하고, 문서와 코드가 일치한다.

### Phase 1 — 기반 세팅 (약 3~5일)

- [ ] npm workspaces 모노레포 구성 (`apps/web`, `apps/api`, `packages/shared`)
- [ ] API를 TypeScript + Express 5로 이관 (동작 동일 유지)
- [ ] Drizzle 도입, 현재 스키마를 초기 마이그레이션으로 생성
- [ ] `schema.sql` 자동 실행 제거
- [ ] 환경변수 zod 검증
- [ ] Docker Compose로 MySQL 실행
- [ ] ESLint, Prettier, `.nvmrc`, `engines`
- [ ] CI: lint, typecheck, build

**완료 기준**: `npm run dev` 하나로 개발 환경이 올라가고, 기존 API가 같은 응답을 반환한다.

### Phase 2 — 백엔드 품질 (약 1주)

- [ ] service 계층 도입 (posts, comments)
- [ ] Zod 기반 요청 검증
- [ ] 에러 코드 체계 (`{ error: { code, message } }`)
- [ ] 숫자 ID 검증, 길이 제한 검증
- [ ] **게시글 수정 빈 값 차단** (`title: ""` 거부)
- [ ] 게시글 목록 커서 페이지네이션
- [ ] 게시글 API 통합 테스트 (supertest + 테스트 DB)
- [ ] 회원 API는 4절 결정 후 해당 범위만 구현

**완료 기준**: 게시글·댓글 API의 성공·실패 케이스가 테스트로 검증된다.

### Phase 3 — 프론트 재구성 (약 1~2주)

- [ ] Vite + TypeScript 전환 (CRA 제거)
- [ ] **Tailwind CSS 도입**, 기존 CSS를 Tailwind로 옮긴 뒤 제거
- [ ] TanStack Query로 서버 상태 전환
- [ ] 공유 타입을 프론트에서 사용
- [ ] 댓글 작성·삭제, 게시글 삭제의 에러 처리 (try/catch 누락 해소)
- [ ] **게시글 수정 UI** 구현
- [ ] 아이콘 라이브러리 단일화 (3절 승인 후)
- [ ] About·Contact는 보류 상태 유지 (라우트만 두고 내용 없음 표시, 또는 현 상태 유지)

**완료 기준**: 기존 화면이 같은 기능으로 동작하고, 게시글 수정이 화면에서 가능하다.

### Phase 4 — 인증과 도메인 확장 (약 2주)

- [ ] `users` 스키마 정리 (`password` → `password_hash`)
- [ ] 로그인, 로그아웃 (JWT, httpOnly 쿠키)
- [ ] 인증 미들웨어, 작성자 권한 확인 (service 계층)
- [ ] `posts.user_id`, `comments.user_id` 추가 및 기존 데이터 처리 정책 결정
- [ ] 회원 API 확정 범위 구현 (4절 결정 기준)
- [ ] 대댓글 (`parent_id`), 깊이 정책 확정 후 구현
- [ ] 댓글 단건 API 재결정 (보류 해제 여부)
- [ ] rate-limit (로그인, 작성)

**완료 기준**: 로그인한 사용자만 작성할 수 있고, 본인 글만 수정·삭제할 수 있다.

### Phase 5 — 운영 준비 (이후)

- [ ] 구조화 로그, 요청 ID (pino)
- [ ] 소프트 삭제, 탈퇴 정책
- [ ] 배포 구성 (정적 호스팅 + API 컨테이너)
- [ ] 모니터링, 에러 추적

---

## 6. 가장 먼저 진행할 작업과 브랜치

### 6-1. 첫 작업

**Phase 0의 기준 정리**입니다. 다만 의존성 제거와 회원 API 결정이 승인 대기 상태이므로, 승인과 무관하게 진행할 수 있는 항목부터 시작합니다.

1. 현재 상태 실행 확인 (MySQL 필요)
2. 기준 태그 `v0.1.0-legacy`
3. README 수정 (스택 방향 명시, 실행 방법 정확화)
4. `.env.example`과 README 값 통일
5. 프로젝트명 결정 후 일괄 반영

### 6-2. 브랜치

| 용도 | 브랜치명 | 기준 |
| --- | --- | --- |
| 기준 정리 (Phase 0) | `chore/project-baseline` | `develop` |
| 모노레포·TS·Drizzle (Phase 1) | `refactor/monorepo-setup` | `develop` |
| 백엔드 품질 (Phase 2) | `refactor/api-service-layer` | `develop` |
| 프론트 재구성·Tailwind (Phase 3) | `refactor/web-vite-tailwind` | `develop` |
| 인증·도메인 확장 (Phase 4) | `feat/auth-and-threads` | `develop` |

---

## 7. 남은 승인 항목 체크리스트

- [ ] 회원 API 방향 선택 (4-1절 A / B / C)
- [ ] 의존성 제거 목록 승인 (07 문서 3-2절)
  - [ ] `styled-components`, `styled-component`(오타) — Tailwind 도입으로 역할 중복
  - [ ] `@fortawesome/*` — react-icons와 중복
  - [ ] 클라이언트 `cors` — 브라우저에서 불필요
  - [ ] `reportWebVitals`, `web-vitals` — 측정 계획 여부 확인 후
- [ ] 프로젝트명 (Orbit / Bit-Universe)
- [ ] 대댓글 깊이 정책 (Phase 4 전에)
- [ ] 게시글 삭제 시 댓글 정책 (CASCADE 유지 / 삭제된 글로 표시)

위 항목 중 회원 API 방향과 의존성 제거 목록이 정해지면 Phase 0을 마무리하고 Phase 1 브랜치를 엽니다.
