# 13. Phase 2 구현 계획 (백엔드 품질 + 삭제 정책)

- 작성일: 2026-12-03
- 상태: **D1~D11 승인 완료. 구현 완료 (특성 테스트 61건 통과). 커밋·푸시·PR·머지·태그 없음.** 숫자 ID 검증은 보류 (8절)
- 근거: `docs/09-redesign-plan-v3.md` Phase 2, `docs/10-admin-extension-plan.md` 6절과 11절, `docs/12-phase1-stack-plan.md`
- 승인 범위 (사용자 승인 완료): **소프트 삭제(N4)**, **페이지네이션(offset)**
- 제약: 커밋·푸시·PR·머지·태그 금지. `bit_universe` DB는 DDL과 데이터 변경 금지

---

## 1. 현재 상태 (기준선)

| 항목                       | 현재                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `posts`, `comments` 테이블 | `deleted_at` 없음 (`server/src/db/schema.ts`)                                                         |
| `DELETE /api/posts/:id`    | 물리 DELETE. FK `ON DELETE CASCADE`로 댓글도 사라짐                                                   |
| `DELETE /api/comments/:id` | 물리 DELETE                                                                                           |
| 목록 API                   | `GET /api/posts`, `GET /api/comments?postId=`: 전체를 배열로 반환. 페이지 파라미터 없음               |
| 에러 응답                  | `{ error: "메시지" }` (문자열)                                                                        |
| 계층                       | `routes/ → controllers/ → models/`. service 계층 없음                                                 |
| 특성 테스트                | 42건. 물리 삭제 후 댓글 CASCADE 확인 케이스 1건 포함 (`DELETE /posts/:id 물리 삭제 후 댓글도 사라짐`) |
| 클라이언트                 | `client/src/api.js`가 목록을 배열로 받음. 에러 본문은 읽지 않음                                       |
| 데이터                     | `orbit`: 0건 (baseline 기록만 있음). `bit_universe`: 게시글 1건 (변경 금지)                           |

---

## 2. 소프트 삭제 설계

### 2-1. DB 변경 (마이그레이션 0001)

- `posts.deleted_at DATETIME NULL` 추가
- `comments.deleted_at DATETIME NULL` 추가
- 기존 `NOT NULL` 제약과 `title`, `content` 컬럼은 유지 (삭제된 본문도 DB에 보존)
- 인덱스: 목록 쿼리는 `deleted_at IS NULL`과 `id` 정렬을 사용하므로 `(deleted_at, id)` 복합 인덱스를 검토 (결정 D9)
- `ON DELETE CASCADE`는 유지. 소프트 삭제 경로에서는 발생하지 않으며, 물리 삭제 정리는 Phase 5 purge에서 다룸
- 적용: `npm run db:migrate`로만 실행. 서버 시작 시 DDL 없음

### 2-2. API 동작

| 요청                                  | 삭제 전   | 삭제 후                                                                  |
| ------------------------------------- | --------- | ------------------------------------------------------------------------ |
| `GET /api/posts`                      | 포함      | **제외** (`deleted_at IS NULL`)                                          |
| `GET /api/posts/:id`                  | 정상      | **200**, `isDeleted: true`, `title`·`content`는 `null`, `deletedAt` 포함 |
| `PUT /api/posts/:id`                  | 정상      | **409** `POST_DELETED` (결정 D4)                                         |
| `DELETE /api/posts/:id`               | 정상      | 소프트 삭제, **200** `{ message }` (기존 응답과 같음)                    |
| `DELETE /api/posts/:id` (이미 삭제)   | -         | **404** `POST_NOT_FOUND` (제안, 결정 D8)                                 |
| `GET /api/comments?postId=`           | 정상      | 정상 유지. 단 삭제된 댓글은 `content: null`, `isDeleted: true` (결정 D3) |
| `POST /api/comments` (삭제된 글)      | 정상      | **409** `POST_DELETED` (승인 내용)                                       |
| `PUT /api/comments/:id` (삭제된 댓글) | 정상      | **409** `COMMENT_DELETED` (결정 D4)                                      |
| `DELETE /api/comments/:id`            | 물리 삭제 | 소프트 삭제                                                              |

### 2-3. 승인 내용과 맞추는 방법

- "삭제된 댓글입니다." 문구는 **API가 아니라 화면이 표시**한다. API는 `isDeleted: true`와 `content: null`만 준다 (결정 D3)
- 답글(대댓글)과 관련된 규칙은 **Phase 4C 기능**이다. 현재 답글 테이블과 API가 없으므로 Phase 2에서는 코드를 만들지 않고, 규칙만 문서에 남긴다
- 관리자 삭제 필드(`deleted_by`, `deleted_by_role`, `deleted_reason`)는 Phase 4B 범위다. Phase 2에는 `deleted_at`만 추가한다

---

## 3. 페이지네이션 설계

- 방식: **offset**, 기본 `page=1`, 기본 `limit=20`, 최대 `limit=100`
- 적용 대상: `GET /api/posts`, `GET /api/comments?postId=` (답글 페이지네이션은 범위 밖)
- 정렬: 게시글은 `created_at DESC, id DESC`, 댓글은 `created_at ASC, id ASC` (동률은 `id`로 보조 정렬)
- 검증: `page`, `limit`은 양의 정수. 잘못된 값은 400 (`page must be a positive integer`, `limit must be between 1 and 100`)
- 응답 형식은 **결정 D1**에 따라 정함

> 주의: 게시글 목록의 현재 정렬은 `id DESC`다. `created_at`을 정렬 기준으로 쓰면 같은 초에 만든 글의 순서가 바뀔 수 있으므로, 기존 순서(`id DESC`)를 유지하는 쪽을 제안한다.

---

## 4. 구현 단계 (작은 단위, 단계마다 테스트)

| 단계 | 내용                                                                                                         | 의존     | 테스트                                    |
| ---- | ------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------- |
| 2-0  | 이 계획 확정, `docs/09` 6-1, 6-3 및 페이지네이션 표현 정정                                                   | 6절 결정 | 없음 (문서)                               |
| 2-1  | 마이그레이션 0001 (`deleted_at` 추가). 로컬 `orbit_test`에서만 적용 확인                                     | 2-0      | 기존 42건 통과                            |
| 2-2  | models: 소프트 삭제, 삭제 상태 조회, 목록 필터 (페이지네이션 제외)                                           | 2-1      | 기존 중 DELETE 관련 케이스만 CHANGE 표시  |
| 2-3  | service 계층 (`server/src/services/posts.ts`, `comments.ts`) 추가. 규칙(409, 404) 이동                       | 2-2      | 기존 42건 통과                            |
| 2-4  | 에러 코드 체계 `{ error: { code, message } }` 전환 (공통 핸들러)                                             | 2-3      | 에러 응답 케이스 CHANGE 표시              |
| 2-5  | 빈 값 차단 (`PUT /api/posts/:id` 제목·내용 빈 문자열), 숫자 ID 검증                                          | 2-4      | 기존 "빈 문자열 기준선 200" 케이스 CHANGE |
| 2-6  | 페이지네이션 (models, 라우트 query 검증, 응답 형식)                                                          | 2-2      | 신규 케이스                               |
| 2-7  | 특성 테스트 갱신: 물리 삭제 케이스를 소프트 삭제 케이스로 교체, 기준선·목표 기록                             | 2-1~2-6  | 전체                                      |
| 2-8  | 문서 갱신: `docs/04` (API 명세), `docs/03` (ERD), `CLAUDE.md` 계층 규칙 (service 추가), `TODO.md`, `docs/09` | 2-7      | 없음                                      |
| 2-9  | 최종 검증: lint, typecheck, build:server, build, client test, test:server. `orbit`, `bit_universe` 건수 확인 | 2-8      | 전체                                      |

**변경 가능성이 큰 것**: `CLAUDE.md`의 계층 규칙(`routes/ → controllers/ → models/`)에 `services/`를 추가해야 한다. 이 변경은 2-3 전에 승인 범위에 포함되는지 확인이 필요하다 (D10).

---

## 5. 기존 API 계약과의 차이 (예상)

| 엔드포인트                       | 정상 요청 응답                                   | 잘못된 입력                   | 비고                            |
| -------------------------------- | ------------------------------------------------ | ----------------------------- | ------------------------------- |
| `DELETE /api/posts/:id`          | 200 `{ message }` 유지, 실제 동작은 소프트 삭제  | 이미 삭제되면 404             | 동작 변경 (N4 승인)             |
| `GET /api/posts/:id` (삭제됨)    | 200, `isDeleted: true`, `title`·`content` `null` | -                             | 승인 내용                       |
| `GET /api/posts`                 | 삭제된 글 제외                                   | -                             | 승인 내용                       |
| `GET /api/posts` (페이지)        | D1에 따라 결정                                   | `page`, `limit` 범위 오류 400 | 페이지네이션 승인               |
| 모든 에러 응답                   | `{ error: { code, message } }`                   | -                             | **계약 변경**, 결정 D5          |
| `PUT /api/posts/:id` 빈 제목     | -                                                | 400 (제안)                    | 현재 200. 특성 테스트 기록 필요 |
| `POST /api/comments` (삭제된 글) | -                                                | 409 `POST_DELETED`            | 승인 내용                       |

클라이언트(`client/src/api.js`)는 에러 본문을 읽지 않으므로 2-4의 형식 변경으로 바로 깨지지는 않는다. 목록은 배열을 기대하므로, 페이지네이션 적용 시 화면에 최대 20건만 보이게 된다. 이 영향은 Phase 3 (프론트 재구성)에서 다룬다.

---

## 6. 결정 사항 (코드 수정 전 확정 필요)

| 번호    | 항목                                               | 제안                                                               | 이유                                                                                                                                                                           |
| ------- | -------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **D1**  | 페이지네이션 응답 형식                             | **(A) 배열 유지 + 기본 limit 20 적용 + 응답 헤더 `X-Total-Count`** | 배열 형식을 유지하면 클라이언트가 바로 깨지지 않는다. 헤더는 추가 정보라 계약을 깨지 않는다. (B) `{ items, page, limit, total }`은 형식 변경이 크고 클라이언트 수정이 필요하다 |
| **D2**  | offset과 cursor                                    | offset (승인 내용 그대로)                                          | `docs/09`의 "커서 기반"과 다르다. `docs/09`를 offset으로 정정 필요                                                                                                             |
| **D3**  | 삭제된 댓글 표현                                   | `content: null`, `isDeleted: true` (API), 문구는 화면이 표시       | API에 UI 문구를 넣지 않음                                                                                                                                                      |
| **D4**  | 삭제된 대상 수정 시 상태 코드                      | 409 (`POST_DELETED`, `COMMENT_DELETED`)                            | `docs/09` 6-1 제안과 같음. 댓글 수정은 `docs/09`에 명시되지 않아 확인 필요                                                                                                     |
| **D5**  | 에러 코드 체계 전환                                | 모든 에러를 `{ error: { code, message } }`로 전환                  | `CLAUDE.md`에 Phase 2에서 바꾼다고 되어 있음. 승인 내용에는 없으므로 확인 필요                                                                                                 |
| **D6**  | 빈 값 차단 (`PUT` 제목·내용 빈 문자열)             | 차단, 400                                                          | `docs/09` Phase 2 목록. 승인 내용에는 없음                                                                                                                                     |
| **D7**  | 삭제된 글의 댓글 목록                              | 정상 응답 유지 (댓글 계속 표시)                                    | `docs/09` 6-1 표                                                                                                                                                               |
| **D8**  | 이미 삭제된 대상 다시 DELETE                       | 404                                                                | `docs/09` 6-1 제안                                                                                                                                                             |
| **D9**  | 인덱스 추가                                        | `(deleted_at, id)` 복합 인덱스 추가                                | 목록 쿼리 성능. 데이터가 적으면 생략 가능                                                                                                                                      |
| **D10** | `services/` 계층 추가와 `CLAUDE.md` 계층 규칙 변경 | 승인 후 `CLAUDE.md`에 `services/` 추가                             | `CLAUDE.md`의 계층 규칙 변경이 필요함                                                                                                                                          |
| **D11** | 테스트 라이브러리                                  | `node:test` 유지                                                   | `docs/09`의 `supertest`는 CLAUDE.md 승인 스택에 없음. 추가하려면 별도 승인 필요                                                                                                |

---

## 7. 완료 기준

- 삭제한 글이 목록에서 사라지고, 상세에서 `isDeleted: true`로 응답함
- 삭제한 글에 댓글 작성과 수정이 409로 거부됨
- 댓글 삭제 후 목록에서 `content: null`, `isDeleted: true`로 표시됨
- 페이지네이션 기본값, 최대값, 잘못된 값이 테스트로 검증됨
- 특성 테스트에서 바뀐 계약이 모두 "CHANGE" 기준선·목표와 함께 기록됨
- `orbit_test`에서 전체 테스트 통과, `bit_universe` 건수 변화 없음

---

## 8. 변경 이력

| 일자       | 내용                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-03 | 최초 작성. 소프트 삭제·페이지네이션 승인 내용 반영. D1~D11 결정 대기                                                                |
| 2026-12-03 | D1~D11 승인 반영. 구현 완료: 마이그레이션 0001, 소프트 삭제, 페이지네이션, 빈 값 차단, `code` 필드, services 계층, 특성 테스트 61건 |

---

## 9. 구현 결과 (2026-12-03)

- 마이그레이션 `server/drizzle/0001_phase2_soft_delete_index.sql`: `posts.deleted_at`, `comments.deleted_at`, `idx_posts_deleted_at_id (deleted_at, id)`. `orbit`에만 적용 (`DB_NAME=orbit npm run db:migrate`). `bit_universe`는 변경 없음.
- 응답 계약: 정상 응답 필드는 그대로. 삭제된 항목만 `isDeleted: true`가 추가되고 본문이 `null`이 된다.
- 기존 오류 `{ error }`는 그대로. 새 오류만 `code`를 함께 준다 (D5).
- 특성 테스트: 기존 42건 중 계약 변경 케이스는 `CHANGE`로 표시, 신규 케이스는 `PHASE2`로 표시. 총 61건 통과.
- 보류: 숫자 ID 검증 (승인 목록에 없음. 기존 A4 계약인 `/posts/abc` → 404 유지).
  - 후속 (2026-12-18): 숫자 ID 검증은 승인되어 구현됐다. 숫자가 아닌 ID는 400 `INVALID_ID` (docs/04 오류 코드 표, `backend/test/id-validation.test.js`).
- 클라이언트 영향: 목록은 기본 20건만 보인다 (Phase 3에서 페이지 UI 처리). 삭제된 댓글은 `content`가 `null`이므로 화면 문구 처리가 필요하다 (Phase 3).
