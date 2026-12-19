# 04. API 명세서

- Base URL: `http://localhost:5000/api` (기본 포트 5000, 루트 `.env`의 `PORT`로 바꾼다. 개발 시 프론트에서는 `/api`로 호출)
- Content-Type: `application/json`
- 날짜 형식: `YYYY-MM-DD HH:MM:SS` 문자열
- 인증: 세션 쿠키(`orbit_sid`) 기반. JWT는 쓰지 않는다 (아래 "인증과 세션" 참고)

## 인증과 세션

- 로그인하면 서버가 세션 쿠키 `orbit_sid`를 발급한다. 쿠키는 `HttpOnly`, `SameSite=Lax`이며, `NODE_ENV`가 `development`·`test`가 아니면 `Secure`가 붙는다.
- 세션은 7일 동안 유효하다. 토큰 원문은 저장하지 않고 SHA-256 해시만 DB(`sessions`)에 둔다.
- 역할(`role`)과 상태(`status`)는 토큰에 담지 않고 **요청마다 DB에서 읽는다**. 정지·탈퇴·강등 시 `token_version`이 올라가 기존 세션은 즉시 무효가 된다.
- **CSRF**: 로그인하면 응답으로 `csrfToken`을 받는다. 세션이 있는 상태에서 `POST`·`PUT`·`PATCH`·`DELETE` 요청에는 `X-CSRF-Token` 헤더를 붙인다. 없거나 틀리면 403 `CSRF_INVALID`.
- 로그인 시도는 IP와 계정 기준으로 제한한다 (메모리 기반). 초과하면 429 `LOGIN_RATE_LIMITED`와 `Retry-After` 헤더가 온다.

### 접근 규칙 요약

| 구분                                               | 접근 조건                                                                                     |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 공개 조회                                          | 로그인 없이 가능 (게시글·댓글 목록과 상세, 회원 공개 프로필, 회원 가입, 로그인)               |
| 작성·수정·삭제 (게시글, 댓글, 회원 정보)           | 로그인 + 정지되지 않음 (`requireAuth` + `requireActive`). 게시글·댓글 수정·삭제는 작성자 본인 |
| 지명 응답 (`/admin-nominations/:id/accept·reject`) | 로그인만 필요. 지명 대상 본인만 가능 (정지 여부는 서비스가 판정)                              |
| `/api/admin/*`                                     | 로그인 + 정지되지 않음 + 역할 `ADMIN` + 임기 유효                                             |

- 정지 계정은 로그인이 막히고, 쓰기 요청은 403 `ACCOUNT_SUSPENDED`로 막힌다. 기존 글과 댓글은 공개 상태를 유지한다.
- 탈퇴 계정은 403 `ACCOUNT_WITHDRAWN`. 현재 본인 탈퇴는 물리 삭제이므로 이 상태가 되는 경로는 아직 없다.

## 입력 검증 (Phase 1 승인 규칙)

검사 순서는 타입 → 길이 → 형식입니다. 실패 시 400 `{ "error": "메시지" }`를 반환합니다. 문자열 자동 변환은 하지 않습니다.

| 필드                     | 규칙                                                                              | 실패 시 메시지                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `title`                  | 문자열, 200자 이하, 공백만 불가 (게시글)                                          | `title must be a string` / `title must be 200 characters or fewer` / `title must not be blank` (코드 `TITLE_BLANK`)          |
| `content` (게시글)       | 공백만 불가. 앞뒤 공백을 제거한 결과가 빈 문자열이면 400. 저장 값은 변형하지 않음 | `content must not be blank` (코드 `CONTENT_BLANK`)                                                                           |
| `content` (게시글, 댓글) | 문자열만 허용 (숫자, boolean, 배열, null, 객체 불가)                              | `content must be a string`                                                                                                   |
| `username`               | 50자 이하, 보이지 않는 문자 불가 (아래 주)                                        | `username must be 50 characters or fewer` / `username contains invalid characters` (코드 `USERNAME_INVALID_CHARS`)           |
| `email`                  | 100자 이하, 보이지 않는 문자 불가, 형식 검사                                      | `email must be 100 characters or fewer` / `email contains invalid characters` (코드 `EMAIL_INVALID_CHARS`) / `invalid email` |

> 정상 요청의 응답 형식은 바뀌지 않는다. 위 규칙은 잘못된 입력에 대한 400 응답만 바꾼다.
> **[2026-12-18]** 아이디·이메일(가입 `POST /api/users`, 수정 `PUT /api/users/:userId`)은 제어 문자(Cc), 서식 문자(Cf), 기본 무시 문자(Default_Ignorable_Code_Point)를 허용하지 않는다. 제로폭 공백, ZWJ·ZWNJ, BOM, 이모지 표시 선택자(U+FE0F 등), 한글 채움 문자(U+3164 등)가 해당한다. 검사 순서는 길이 → 허용 문자 → 이메일 형식. 중간 공백과 비ASCII 문자(한글, 악센트, 국제화 이메일)는 허용한다. 로그인에는 적용하지 않는다.
> 누락 메시지는 기존과 같다 (`title and content are required`, `username, email and password are required`, `postId and content are required`, `content is required`).

## 오류 응답 형식

- 기존 오류: `{ "error": "메시지" }`
- Phase 2 이후 새로 추가한 오류: `{ "error": "메시지", "code": "CODE" }`. 클라이언트는 `error`만 읽어도 된다.
- 일부 오류는 추가 필드를 포함한다 (예: `LOGIN_RATE_LIMITED`의 `retryAfterSec`).

### 오류 코드

| code                               | HTTP | 발생 조건                                                                                                                                 |
| ---------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `INVALID_ID`                       | 400  | 경로의 글·댓글·회원 번호(`postId`, `commentId`, `userId`)가 양의 정수가 아님 또는 INT 범위 초과 (2026-12-18 승인. 기존 404 계약을 바꿨다) |
| `AUTH_REQUIRED`                    | 401  | 로그인이 필요한 요청인데 세션이 없거나 만료됨                                                                                             |
| `INVALID_CREDENTIALS`              | 401  | 로그인 이메일 또는 비밀번호가 틀림                                                                                                        |
| `CSRF_INVALID`                     | 403  | `X-CSRF-Token`이 없거나 세션과 맞지 않음                                                                                                  |
| `ACCOUNT_SUSPENDED`                | 403  | 정지 계정의 쓰기 요청 (추가 필드: 정지 사유와 기간)                                                                                       |
| `ACCOUNT_WITHDRAWN`                | 403  | 탈퇴 계정                                                                                                                                 |
| `FORBIDDEN_ROLE`                   | 403  | 역할이 부족함 (관리자 API에 USER가 접근)                                                                                                  |
| `NOT_AUTHOR`                       | 403  | 작성자가 아닌 사람이 게시글·댓글을 수정·삭제함. 작성자가 없는 글은 관리자만 가능                                                          |
| `NOT_SELF`                         | 403  | 다른 회원의 정보를 수정·탈퇴하려 함                                                                                                       |
| `SELF_TARGET_FORBIDDEN`            | 403  | 관리자가 본인을 정지·강등·지명 대상으로 지정함                                                                                            |
| `SELF_APPROVAL_FORBIDDEN`          | 403  | 관리자가 본인의 갱신 요청을 승인하려 함                                                                                                   |
| `NOT_NOMINATED`                    | 403  | 지명 대상이 아닌 사람이 지명에 응답함                                                                                                     |
| `NOT_REQUESTER`                    | 403  | 요청자가 아닌 사람이 요청을 취소함                                                                                                        |
| `TITLE_BLANK`                      | 400  | 게시글 제목이 공백만 있음                                                                                                                 |
| `CONTENT_BLANK`                    | 400  | 게시글 내용이 공백만 있음                                                                                                                 |
| `INVALID_PAGE`                     | 400  | `page`가 1 이상의 정수가 아님                                                                                                             |
| `INVALID_LIMIT`                    | 400  | `limit`이 1~100 범위의 정수가 아님                                                                                                        |
| `LOGIN_RATE_LIMITED`               | 429  | 로그인 시도 횟수 초과 (`retryAfterSec`, `Retry-After` 헤더)                                                                               |
| `POST_DELETED`                     | 409  | 삭제된 게시글을 수정하거나, 삭제된 게시글에 댓글을 달 때                                                                                  |
| `COMMENT_DELETED`                  | 409  | 삭제된 댓글을 수정할 때                                                                                                                   |
| `ALREADY_DELETED`                  | 409  | 이미 삭제된 게시글·댓글을 관리자 화면에서 다시 삭제할 때                                                                                  |
| `NOT_DELETED`                      | 409  | 삭제되지 않은 게시글·댓글을 복구하려 할 때 (2026-12-19)                                                                                   |
| `RESTORE_EXPIRED`                  | 409  | 삭제 후 30일이 지난 게시글·댓글을 복구하려 할 때 (Q2·Q4, 2026-12-19)                                                                      |
| `GUEST_CONTENT_LOCKED`             | 403  | 비밀번호 해시가 없는 비회원 글·댓글(삭제 후 복구된 경우 등)을 일반 수정·삭제 API로 바꾸려 할 때. 관리자도 같다 (2026-12-19)               |
| `ALREADY_SUSPENDED`                | 409  | 이미 정지된 회원을 다시 정지할 때                                                                                                         |
| `NOT_SUSPENDED`                    | 409  | 정지되지 않은 회원을 해제하려 할 때                                                                                                       |
| `INVALID_UNTIL`                    | 400  | 정지 종료 시각(`until`)이 DB 시각 기준으로 과거임 (형식 오류는 코드 없이 400)                                                             |
| `TARGET_NOT_ELIGIBLE`              | 409  | 대상 회원이 지명·정지 등의 조건을 만족하지 않음 (탈퇴 계정 정지 포함)                                                                     |
| `TARGET_NOT_ADMIN`                 | 409  | 활성 관리자가 아닌 대상에게 강등·갱신을 요청함                                                                                            |
| `LAST_ADMIN`                       | 409  | 활성 관리자가 0명이 되는 요청                                                                                                             |
| `REQUEST_ALREADY_PENDING`          | 409  | 같은 대상의 대기 중인 지명·갱신 요청이 이미 있음                                                                                          |
| `REQUEST_ALREADY_PROCESSED`        | 409  | 이미 처리된 요청에 다시 응답함                                                                                                            |
| `REQUEST_EXPIRED`                  | 409  | 기한(지명 수락 14일 등)이 지난 요청                                                                                                       |
| `RENEWAL_WINDOW_CLOSED`            | 409  | 임기 만료 30일 전부터만 갱신 요청 가능                                                                                                    |
| `NOMINATOR_NOT_ELIGIBLE`           | 409  | 지명자가 수락 시점에 관리자 자격을 잃음. 요청은 `CANCELLED`로 무효 처리                                                                   |
| `CLI_NOT_ALLOWED`                  | 409  | 운영자 CLI 조건 위반 (활성 관리자가 있음, 정지 상태와 `--unsuspend` 불일치 등). CLI 전용                                                  |
| `USERNAME_INVALID_CHARS`           | 400  | 아이디에 보이지 않는 문자(제어·서식·기본 무시 문자)가 있음 (2026-12-18)                                                                   |
| `EMAIL_INVALID_CHARS`              | 400  | 이메일에 보이지 않는 문자(제어·서식·기본 무시 문자)가 있음 (2026-12-18)                                                                   |
| `ER_DUP_ENTRY` → `Duplicate entry` | 409  | 아이디 또는 이메일 중복 (코드 없음)                                                                                                       |

### 4C 오류 처리 (구현됨)

| 상황                                         | HTTP·코드                         | 비고                                                  |
| -------------------------------------------- | --------------------------------- | ----------------------------------------------------- |
| 탈퇴한 이메일 또는 아이디로 가입·이메일 변경 | 409 `Duplicate entry` (코드 없음) | 일반 중복과 같은 응답이라 차단 여부를 드러내지 않는다 |
| 정지 중인 계정의 탈퇴 요청                   | 403 `ACCOUNT_SUSPENDED`           | 기존 코드 재사용                                      |
| 마지막 활성 관리자의 탈퇴 요청               | 409 `LAST_ADMIN`                  | 기존 코드 재사용                                      |
| HMAC 키 무효 또는 누락                       | 서버가 기동하지 않음              | 시작 시 검증 (fail-closed). 요청 단계의 503은 없다    |
| 깊이 2 대댓글에 답글                         | 400 `REPLY_DEPTH_EXCEEDED`        |                                                       |
| 삭제된 부모에 대댓글                         | 409 `PARENT_DELETED`              |                                                       |

## 공통 응답

| 상태 코드 | 의미                                                           | 본문 예시                                                                                   |
| --------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 200       | 조회·수정·삭제 성공                                            | 리소스 또는 `{ "message": "..." }`                                                          |
| 201       | 생성 성공                                                      | 생성된 리소스                                                                               |
| 400       | 필수값 누락, 잘못된 JSON, 입력 검증 실패, 페이지 파라미터 오류 | `{ "error": "title and content are required" }`                                             |
| 401       | 로그인 필요 또는 로그인 실패                                   | `{ "error": "Authentication required", "code": "AUTH_REQUIRED" }`                           |
| 403       | 권한 없음, 정지·탈퇴, CSRF 실패                                | `{ "error": "Insufficient role", "code": "FORBIDDEN_ROLE" }`                                |
| 404       | 리소스 없음 또는 잘못된 경로                                   | `{ "error": "Post not found" }`                                                             |
| 409       | 중복, 상태 충돌 (삭제된 대상, 마지막 관리자 등)                | `{ "error": "Post is deleted", "code": "POST_DELETED" }`                                    |
| 429       | 로그인 시도 제한                                               | `{ "error": "Too many login attempts", "code": "LOGIN_RATE_LIMITED", "retryAfterSec": 60 }` |
| 500       | 서버 내부 오류                                                 | `{ "error": "Internal Server Error" }`                                                      |

## 데이터 모델 (응답)

```json
// Post
{ "id": 1, "title": "제목", "content": "본문", "createdAt": "2026-12-03 10:00:00", "updatedAt": "2026-12-03 10:00:00" }

// Post (삭제됨): 본문은 null, isDeleted와 deletedAt이 추가됨
{ "id": 1, "title": null, "content": null, "createdAt": "...", "updatedAt": "...", "isDeleted": true, "deletedAt": "2026-12-03 11:00:00" }

// Comment
{ "id": 1, "postId": 1, "content": "댓글", "createdAt": "2026-12-03 10:05:00" }

// Comment (삭제됨): 내용은 null, isDeleted가 추가됨. "삭제된 댓글입니다." 문구는 화면에서 표시
{ "id": 1, "postId": 1, "content": null, "createdAt": "2026-12-03 10:05:00", "isDeleted": true }

// 공개 회원 (GET /api/users/:userId). 이메일과 비밀번호 해시는 포함하지 않는다 (현재 응답)
{ "id": 1, "username": "gaji", "createdAt": "2026-12-03 09:00:00" }
// [구현 4C-2] 가입일 비공개 (createdAt 제거), nickname·bio 추가
// { "id": 1, "username": "gaji", "nickname": "가지", "bio": "..." }

// 본인 회원 (POST /api/users 응답, 로그인 사용자 정보). 이메일 포함, 비밀번호 해시는 제외
{ "id": 1, "username": "gaji", "email": "gaji@example.com", "createdAt": "2026-12-03 09:00:00" }
```

---

## 상태 확인 (Health)

### GET /health — 프로세스 생존 (인증 없음)

DB를 건드리지 않는다. 프로세스가 응답하면 항상 200이다. 로드밸런서·프로세스 감시용.

- 200: `{ "status": "ok", "uptimeSec": 120, "checkedAt": "2026-12-07T00:00:00.000Z" }`

### GET /ready — DB 연결과 필수 스키마 (인증 없음)

요청마다 DB에 `SELECT 1`을 보내고, 필수 테이블·컬럼(`schema.ts` 기준, 9개 테이블 전부)이 있는지 `information_schema`로 확인한다. 데이터는 읽지 않는다. DB가 끊겼다가 복구되면 다음 요청부터 다시 200이 된다.

- 200: `{ "status": "ok", "checks": { "database": "ok", "schema": "ok" }, "dbLatencyMs": 3, "checkedAt": "..." }`
- 503: `{ "status": "unavailable", "checks": { "database": "unreachable", "schema": "skipped" }, "dbLatencyMs": null, "checkedAt": "..." }`
- `checks.database`: `ok` · `unreachable`(연결 실패) · `timeout`(2초 안에 응답 없음)
- `checks.schema`: `ok` · `missing`(테이블 또는 컬럼 누락) · `error`(스키마 조회 실패) · `skipped`(DB가 안 되어 건너뜀)
- 응답에는 SQL, 접속 정보, 호스트, 계정, 내부 오류 메시지, 누락된 이름을 넣지 않는다. 원인은 서버 로그(`[ready] 503: ...`)에만 남는다.
- 서버는 DB가 안 되어도 시작한다. 시작 시 확인 결과는 한 번만 로그에 남기며 재시도하지 않는다.

(`GET /health/api`는 2026-12-18에 제거했다. 사용처가 없었다.)

> 프런트엔드 개발 서버(:3000)는 `/api`만 백엔드로 넘긴다. `/health`, `/ready`는 백엔드 포트(기본 5000)에서 직접 확인한다.

## 인증 (Auth)

### POST /api/auth/login — 로그인

요청:

```json
{ "email": "gaji@example.com", "password": "plain-text" }
```

| 결과 | 조건                                                                                                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------- |
| 200  | `{ "user": { id, username, email, role, status }, "csrfToken": "...", "adminTerm": { ... } }`. `orbit_sid` 쿠키를 발급 |
| 400  | `email`, `password` 누락 또는 형식 오류                                                                                |
| 401  | `INVALID_CREDENTIALS`                                                                                                  |
| 403  | 정지 계정 (`ACCOUNT_SUSPENDED`), 탈퇴 계정 (`ACCOUNT_WITHDRAWN`)                                                       |
| 429  | `LOGIN_RATE_LIMITED`                                                                                                   |

> **[2026-12-18]** 계정 시도 제한(15분에 5회 실패)의 키는 이메일의 DB 콜레이션 가중치 기준이다. 대소문자·전각·악센트·제로폭 공백 변형은 같은 제한을 받으며, 계정이 없는 이메일도 같은 방식이다. IP 제한(15분에 100회)과 성공 시 초기화는 그대로다.

### POST /api/auth/logout — 로그아웃

- 로그인 필요. 세션을 지우고 쿠키를 만료시킨다. 200 `{ "message": "Logged out" }`.

### GET /api/auth/me — 현재 로그인 사용자

- 로그인 상태면 로그인 응답과 같은 형식(`user`, `csrfToken`, `adminTerm`)을 200으로 반환한다. 새로고침 후 세션 복원에 쓴다.
- 세션이 없거나 만료·무효화되었으면 **204 (본문 없음)**. 로그인 여부를 묻는 요청이므로 401을 쓰지 않는다 (2026-12-18 변경, 승인: 사용자). 브라우저 콘솔에 401 오류가 남지 않는다.
- 다른 로그인 필요 API(예: `POST /api/auth/logout`)는 세션이 없으면 여전히 401 `AUTH_REQUIRED`.

---

## 게시글 (Posts)

### GET /api/posts — 게시글 목록 (공개)

- 정렬: `id` 내림차순 (최신순)
- 삭제된 게시글은 제외한다
- 페이지네이션: `page`, `limit` (아래 "페이지네이션" 참고). 전체 건수는 `X-Total-Count` 헤더
- **[구현 2026-12-05]** 작성자 필터 `authorId`(양의 정수)를 추가한다 (프로필의 최근 글용). 잘못된 값은 400 `INVALID_AUTHOR_ID`, 없거나 탈퇴한 회원이면 빈 목록이다. 응답 항목에 `author`(`{ id, username, nickname }` 또는 `null`)와 `authorStatus`(`ACTIVE` / `WITHDRAWN` / `NONE`)를 추가한다. 탈퇴 회원 글은 `author: null`, `authorStatus: "WITHDRAWN"`.

### POST /api/posts — 게시글 작성 (회원 또는 비회원)

[구현 2026-12-05] 로그인하지 않은 요청은 비회원 글로 저장한다 (docs/10 3-10절). 로그인 상태면 회원 글이며 `password`는 무시한다.

회원 요청:

```json
{ "title": "첫 글", "content": "내용입니다." }
```

비회원 요청 (`password` 필수, `nickname` 선택):

```json
{ "title": "첫 글", "content": "내용입니다.", "password": "abcd1234", "nickname": "익명이" }
```

| 결과 | 조건                                                                                                                                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 201  | 생성된 Post 반환 (회원 글은 `user_id`가 로그인 사용자, 비회원 글은 `authorStatus: "GUEST"`)                                                                                                                                                            |
| 400  | `title` 또는 `content` 누락, 타입·길이 오류, 공백만 있음. 비회원: `password` 누락·빈 값 `PASSWORD_REQUIRED`, 타입·길이 오류 `PASSWORD_INVALID` (4자 이상, UTF-8 72바이트 이하), `nickname` 타입 오류 `NICKNAME_INVALID`, 50자 초과 `NICKNAME_TOO_LONG` |
| 401  | 로그인 필요 (`AUTH_REQUIRED`). 비회원 작성에는 해당하지 않는다                                                                                                                                                                                         |
| 403  | 정지 계정 (`ACCOUNT_SUSPENDED`), CSRF 실패 (`CSRF_INVALID`)                                                                                                                                                                                            |
| 429  | 비회원 도배 방지 (IP 기준 1분 3회, `GUEST_WRITE_RATE_LIMITED`). `Retry-After` 헤더를 준다. 한도는 `GUEST_WRITE_LIMIT_MAX`로 바꿀 수 있다 (기본 3, 제안값)                                                                                              |

비회원 글 응답: `author: null`, `authorStatus: "GUEST"`, `guestNickname` (닉네임, 비우면 `ㅇㅇ`). (2026-12-18 개정: 공개 응답에는 `guestIpMasked`를 넣지 않는다. 관리자 응답에만 있다). 비밀번호·비밀번호 해시·원본 IP 값과 부분 IP는 응답에 없다. 작성자 표시는 닉네임만 쓴다.

**[계약 변경 2026-12-18, docs/10 3-14절]** 삭제된 비회원 글은 `author: null`, `authorStatus: "GUEST_DELETED"`이며 `guestNickname` 키가 없다. 화면은 "삭제된 비회원 글"로 표시한다. 비회원 판별 기준은 `guest_nickname IS NOT NULL AND user_id IS NULL`이고, 작성자 연결도 닉네임도 없는 기존 글은 계속 `NONE`이다.

### GET /api/posts/:postId — 게시글 상세 (공개)

| 결과 | 조건                                                                   |
| ---- | ---------------------------------------------------------------------- |
| 200  | Post 반환. 삭제된 글이면 `isDeleted: true`, `title`·`content`는 `null` |
| 404  | `Post not found`                                                       |

### PUT /api/posts/:postId — 게시글 수정 (작성자 본인)

요청 (둘 중 일부만 보내도 됨. 보내지 않은 필드는 기존 값 유지):

```json
{ "title": "수정된 제목", "content": "수정된 내용" }
```

| 결과 | 조건                                                                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 200  | 수정된 Post 반환                                                                                                                              |
| 400  | 제목 또는 내용이 공백만 있음 (`TITLE_BLANK`, `CONTENT_BLANK`), 타입 또는 길이 오류. 비회원 글에 `password` 누락·빈 값이면 `PASSWORD_REQUIRED` |
| 401  | 로그인 필요 (회원 글만. 비회원 글은 `password`로 판정한다)                                                                                    |
| 403  | 작성자가 아님 (`NOT_AUTHOR`), 정지 계정, 비회원 글의 `password` 불일치 (`INVALID_PASSWORD`), 비밀번호 없는 비회원 글 (`GUEST_CONTENT_LOCKED`) |
| 404  | `Post not found`                                                                                                                              |
| 409  | 삭제된 게시글 (`POST_DELETED`)                                                                                                                |

> 비회원 글(`authorStatus: "GUEST"`)은 요청 본문의 `password`로만 판정한다. 로그인 여부와 관계없다.
> 작성자 정보가 없는 기존 글(`user_id` NULL이고 비밀번호 해시도 없음)은 작성자 본인이 없으므로 관리자만 바꿀 수 있다 (관리자 화면의 삭제는 아래 "관리자" 참고).
> 빈 문자열 `""`도 공백만 있는 것으로 보고 400을 반환한다.

### DELETE /api/posts/:postId — 게시글 삭제 (작성자 본인, 소프트 삭제)

- 글을 지우지 않고 삭제 상태로 표시한다. 소속 댓글은 보존된다.
- 비회원 글은 요청 본문에 `{ "password": "..." }`를 준다. 삭제되면 비밀번호 해시와 IP 해시를 지운다 (닉네임은 남긴다).

| 결과      | 응답                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 200       | `{ "message": "Post deleted successfully" }`                                                                                                                             |
| 400       | 비회원 글인데 `password` 누락·빈 값 (`PASSWORD_REQUIRED`)                                                                                                                |
| 401 / 403 | 로그인 필요 (회원 글) / 작성자가 아님 (`NOT_AUTHOR`) / 정지 계정 / 비회원 글의 `password` 불일치 (`INVALID_PASSWORD`) / 비밀번호 없는 비회원 글 (`GUEST_CONTENT_LOCKED`) |
| 404       | `{ "error": "Post not found" }`                                                                                                                                          |
| 404       | `{ "error": "Post already deleted", "code": "POST_DELETED" }` (이미 삭제됨)                                                                                              |

---

## 댓글 (Comments)

### POST /api/comments — 댓글 작성 (로그인 회원 또는 비회원)

로그인한 요청은 회원 댓글로 저장한다. 로그인하지 않은 요청은 비회원 댓글이며 `nickname`과 `password`가 필요하다 (docs/10 3-11절, 2026-12-05).

요청 (회원):

```json
{ "postId": 1, "content": "댓글 내용", "parentId": null }
```

요청 (비회원):

```json
{ "postId": 1, "content": "댓글 내용", "nickname": "손님", "password": "1234", "parentId": null }
```

| 결과 | 조건                                                                                                                                                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 201  | 생성된 Comment 반환 (비밀번호, IP 값은 응답에 없음. 2026-12-18 개정)                                                                                                                                              |
| 400  | `postId` 또는 `content` 누락, `content`가 문자열이 아님. 비회원: 비밀번호 누락 (`PASSWORD_REQUIRED`), 4자 미만 또는 72바이트 초과 (`PASSWORD_INVALID`). 닉네임은 선택이며 비우면 `ㅇㅇ`으로 저장한다 (2026-12-17) |
| 401  | 비회원 요청이 아님. 로그인 상태가 아니면 비회원 경로를 탄다 (401 없음)                                                                                                                                            |
| 403  | 정지 계정 (로그인 상태에서는 비회원 경로를 타지 않음). CSRF 실패                                                                                                                                                  |
| 404  | `Post not found` (해당 게시글 없음)                                                                                                                                                                               |
| 409  | 삭제된 게시글 (`POST_DELETED`)                                                                                                                                                                                    |
| 429  | 비회원 도배 제한 (1분 3회, 댓글 전용 카운터, `GUEST_WRITE_RATE_LIMITED`, `Retry-After`)                                                                                                                           |

### GET /api/comments?postId=1 — 댓글 목록 (공개)

- `postId`를 주면 해당 게시글의 댓글만 조회
- `postId`가 없으면 전체 댓글 조회
- 삭제된 댓글도 포함된다 (`content: null`, `isDeleted: true`)
- 비회원 댓글은 `author: null`, `authorStatus: "GUEST"`, `guestNickname`으로 표시한다. 비밀번호, 해시, 원본 IP 값과 부분 IP는 포함하지 않는다 (2026-12-18 개정: 부분 IP 공개 중지, docs/10 3-13절)
- 삭제된 비회원 댓글은 `authorStatus: "GUEST_DELETED"`이며 `guestNickname`이 없다 (2026-12-18 계약 변경, docs/10 3-14절)
- 정렬: `id` 오름차순 (작성순)
- 페이지네이션: `page`, `limit`. 전체 건수는 `X-Total-Count` 헤더

### GET /api/comments/:commentId — 댓글 단건 (공개)

| 결과 | 조건                                                             |
| ---- | ---------------------------------------------------------------- |
| 200  | Comment 반환. 삭제된 댓글이면 `content: null`, `isDeleted: true` |
| 404  | `Comment not found`                                              |

### PUT /api/comments/:commentId — 댓글 수정 (회원 댓글: 작성자 본인 / 비회원 댓글: 작성 때 비밀번호)

요청 (회원 댓글):

```json
{ "content": "수정된 댓글" }
```

요청 (비회원 댓글, docs/10 3-11절):

```json
{ "content": "수정된 댓글", "password": "1234" }
```

| 결과      | 조건                                                                                                                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200       | 수정된 Comment 반환                                                                                                                                                                             |
| 400       | `content` 누락 또는 타입 오류. 비회원 댓글에 `password` 누락 (`PASSWORD_REQUIRED`)                                                                                                              |
| 401 / 403 | 회원 댓글을 로그인 없이 수정 (401) / 작성자가 아님 (`NOT_AUTHOR`) / 비회원 댓글의 비밀번호 불일치 (403 `INVALID_PASSWORD`) / 비밀번호 없는 비회원 댓글 (403 `GUEST_CONTENT_LOCKED`) / 정지 계정 |
| 404       | `Comment not found`                                                                                                                                                                             |
| 409       | 삭제된 댓글 (`COMMENT_DELETED`)                                                                                                                                                                 |

> 비회원 댓글은 로그인 여부와 관계없이 `password`로만 판정한다. 회원 댓글에 `password`를 보내도 비회원 댓글이 되지 않는다.

### DELETE /api/comments/:commentId — 댓글 삭제 (회원 댓글: 작성자 본인 / 비회원 댓글: 비밀번호, 소프트 삭제)

비회원 댓글은 본문에 `{ "password": "1234" }`를 보낸다.

| 결과      | 응답                                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------- |
| 200       | `{ "message": "Comment deleted successfully" }`. 비회원 댓글이면 해시와 IP 값은 지우고 닉네임은 남긴다            |
| 400       | 비회원 댓글에 `password` 누락 (`PASSWORD_REQUIRED`)                                                               |
| 401 / 403 | 회원 댓글을 로그인 없이 삭제 (401) / 작성자가 아님 / 비회원 댓글 비밀번호 불일치 (`INVALID_PASSWORD`) / 정지 계정 |
| 404       | `{ "error": "Comment not found" }`                                                                                |
| 404       | `{ "error": "Comment already deleted", "code": "COMMENT_DELETED" }` (이미 삭제됨)                                 |

> 답글(대댓글)은 4C-3에서 추가했다 (아래 참고).
>
> **[구현 2026-12-05, 4C-3]** `parentId`(선택)를 받는다. 없음 또는 null이면 최상위 댓글이다. 양의 정수만 허용한다 (400 `INVALID_PARENT_ID`). 같은 글의 최상위 댓글만 부모가 될 수 있다 (400 `PARENT_POST_MISMATCH`, 부모 없음 404). 대댓글에는 답글을 달 수 없다 (400 `REPLY_DEPTH_EXCEEDED`). **삭제된 부모 댓글에는 새 대댓글을 달 수 없다** (409 `PARENT_DELETED`, 2026-12-05 확정). 이미 달린 대댓글은 유지한다. 응답에 `parentId`가 추가된다.

---

## 회원 (Users)

### POST /api/users — 회원 가입 (공개)

요청:

```json
{ "username": "gaji", "email": "gaji@example.com", "password": "plain-text" }
```

| 결과 | 조건                                                                                                      |
| ---- | --------------------------------------------------------------------------------------------------------- |
| 201  | 생성된 본인 회원 반환 (이메일 포함, 비밀번호 제외)                                                        |
| 400  | `username`, `email`, `password` 중 하나라도 누락, `username` 50자 초과, `email` 100자 초과 또는 형식 오류 |
| 409  | 아이디 또는 이메일 중복                                                                                   |

> 공개 가입으로는 `USER` 역할만 만들어진다. `ADMIN`은 지명 또는 운영자 CLI로만 지정된다.
>
> **[구현 2026-12-05, 4C-1·4C-2]** `nickname`(선택, 50자 이하는 구현 기본값)을 받는다. 미입력 시 아이디가 기본값이다. 닉네임 중복은 허용한다. 탈퇴 후 30일 안의 이메일 또는 아이디로는 가입할 수 없다 (차단 시 일반 409 `Duplicate entry`). 입력은 앞뒤 공백을 제거한 뒤 검사한다. 2026-12-18부터 차단 판정은 DB 콜레이션(`utf8mb4_0900_ai_ci`) 기준이라 대소문자·전각·악센트 변형도 409다. 보이지 않는 문자가 든 아이디·이메일은 400 `USERNAME_INVALID_CHARS`/`EMAIL_INVALID_CHARS`.

### GET /api/users/:userId — 공개 회원 프로필 (공개)

| 결과 | 조건                                                                               |
| ---- | ---------------------------------------------------------------------------------- |
| 200  | `{ "id", "username", "createdAt" }`만 반환. 이메일과 비밀번호 해시는 포함하지 않음 |
| 404  | `User not found`                                                                   |

> **[구현 2026-12-05, 4C-2]** 공개 프로필 응답은 `id`, `username`, `nickname`, `bio`만 포함한다 (`createdAt` 제거, 가입일 비공개 확정). 탈퇴 회원의 공개 프로필은 404다. 본인 응답에는 `nickname`, `bio`가 추가되고 `createdAt`은 유지한다.

> 회원 목록 API(`GET /api/users`)는 만들지 않는다 (공개 범위 정책, docs/10 3절). 관리자 회원 목록은 `/api/admin/users`에서만 제공한다.

### PUT /api/users/:userId — 회원 정보 수정 (본인만)

요청 (일부만 보내도 됨):

```json
{ "username": "new-name", "email": "new@example.com", "password": "new-password" }
```

- `password`를 보내면 bcrypt로 다시 해싱해 저장하고, `token_version`을 올려 기존 세션을 무효화한다.

| 결과 | 조건                                   |
| ---- | -------------------------------------- |
| 200  | 수정된 본인 회원 반환                  |
| 401  | 로그인 필요                            |
| 403  | 다른 회원 대상 (`NOT_SELF`), 정지 계정 |
| 404  | `User not found`                       |
| 409  | 아이디 또는 이메일 중복                |

> **[구현 2026-12-05]** `nickname`, `bio`를 받는다. 이메일과 아이디를 바꿀 때 탈퇴 차단 기록을 검사한다 (차단 시 일반 409 `Duplicate entry`). 본인 정보 조회는 기존 `GET /api/auth/me`를 쓴다. `/api/me`는 만들지 않는다.

### DELETE /api/users/:userId — 회원 탈퇴 (본인만)

| 결과      | 응답                                                                            |
| --------- | ------------------------------------------------------------------------------- |
| 200       | `{ "message": "User deleted successfully" }`                                    |
| 401 / 403 | 로그인 필요 / 다른 회원 대상 (`NOT_SELF`), 정지 중인 계정 (`ACCOUNT_SUSPENDED`) |
| 404       | `{ "error": "User not found" }`                                                 |
| 409       | 마지막 활성 관리자 (`LAST_ADMIN`)                                               |

> **[구현 2026-12-05, 4C-1]** 행을 물리 삭제하지 않고 `WITHDRAWN` 상태로 바꾼다. 응답 본문과 상태 코드(200)는 이전과 같다.
>
> - `status = WITHDRAWN`, `withdrawn_at` 기록, `token_version` 증가, 세션 삭제
> - 아이디·이메일·비밀번호 해시를 NULL로 비운다
> - 탈퇴한 이메일과 아이디를 HMAC 값으로 30일간 차단한다 (`identifier_blocks`). 차단된 값으로 가입하거나 이메일·아이디를 바꾸면 일반 409 `Duplicate entry`. 2026-12-18부터 차단 판정은 DB 콜레이션 기준이다 (docs/10 3-9절)
> - 관리자였다면 역할을 `USER`로 내리고 임기를 지운다. 대기 중인 지명·갱신 요청은 취소한다
> - 글과 댓글은 `user_id`를 유지하고, 응답에는 `author: null`, `authorStatus: "WITHDRAWN"`("탈퇴한 회원")으로 표시한다
> - 탈퇴 회원의 공개 프로필은 404

---

## 관리자 (Admin)

모든 `/api/admin/*` 요청은 로그인, 정지되지 않은 상태, 역할 `ADMIN`, 임기 유효를 요구한다. 변경 요청은 `reason`(사유)을 필수로 받고, 대상 변경과 감사 로그 기록은 같은 트랜잭션에서 처리한다. 응답의 목록 형식은 `{ items, total }`(페이지형) 또는 `{ items }`이다.

### 대시보드·회원

| 메서드·경로                            | 요청                                            | 응답                                                 |
| -------------------------------------- | ----------------------------------------------- | ---------------------------------------------------- |
| GET `/api/admin/dashboard`             | —                                               | 집계, 본인 임기(`adminTerm`), 서버 시각(`serverNow`) |
| GET `/api/admin/users`                 | 쿼리 `status`, `role`, `q`, `page`, `limit`     | `{ items, total }`                                   |
| GET `/api/admin/users/:id`             | —                                               | 회원 상세 (관리용 필드 포함, 이메일 포함)            |
| POST `/api/admin/users/:id/suspend`    | `{ reason, duration }` 또는 `{ reason, until }` | 갱신된 회원 상세. `duration`이 없으면 무기한         |
| POST `/api/admin/users/:id/unsuspend`  | `{ reason }`                                    | 갱신된 회원 상세                                     |
| POST `/api/admin/users/:id/demote`     | `{ reason }`                                    | 갱신된 회원 상세 (`ADMIN` → `USER`)                  |
| GET `/api/admin/nomination-candidates` | 쿼리 `q`                                        | `{ items }` (최대 20명)                              |

- 정지 기간 `until`은 DB 시각(`NOW()`) 기준으로 미래여야 한다 (400 `until must be in the future`, `code`: `INVALID_UNTIL`). 서버 앱 시각과 DB 시각의 차이는 무시한다.
- 대시보드 응답의 `serverNow`는 DB 시각이며, 관리자 화면의 "정지 종료 시각" 판단과 임기 경고는 이 값과 서버 응답만 기준으로 한다.
- 본인 정지·강등은 403 `SELF_TARGET_FORBIDDEN`. 활성 관리자가 0명이 되면 409 `LAST_ADMIN`.

### 게시글·댓글 관리

| 메서드·경로                            | 요청                                                          | 응답                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET `/api/admin/posts`                 | 쿼리 `status`(`ALL`·`ACTIVE`·`DELETED`), `q`, `page`, `limit` | `{ items, total }`. 삭제된 글도 본문을 보여 준다. 비회원 글 항목은 `isGuest: true`, `guestNickname`, `guestIpMasked`(부분 IP, 예: `203.0.*.*`)를 추가로 준다. 이 값은 관리자 응답에만 있다 (docs/10 3-10절). `isGuest`는 3-14절 기준이라 삭제된 비회원 글도 `true`다. 모든 항목에 `deleteLog`(삭제된 글의 가장 최근 `POST_DELETE` 감사 로그 `{ actorType, adminUserId, adminUsername, reason, createdAt }`, 로그가 없거나 삭제되지 않은 글은 `null`)를 준다 (2026-12-18 추가, docs/10 3-15절). `restorable`(삭제 후 30일 이내면 `true`, 삭제되지 않은 글은 `false`, 2026-12-19 추가) |
| POST `/api/admin/posts/:id/delete`     | `{ reason }`                                                  | 소프트 삭제 결과 (이미 삭제됐으면 409 `ALREADY_DELETED`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| POST `/api/admin/posts/:id/restore`    | `{ reason }`                                                  | `{ id, isDeleted: false }`. 관리자만, 삭제 후 30일 이내 (docs/10 6-2절). 404 없음, 409 `NOT_DELETED`, 409 `RESTORE_EXPIRED`. 로그 `POST_RESTORE`                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| GET `/api/admin/comments`              | 쿼리 `status`, `postId`, `page`, `limit`                      | `{ items, total }`. 항목에 `isGuest`, `guestNickname`, `guestIpMasked`(부분 IP, 관리자 전용), `deleteLog`(`COMMENT_DELETE` 기준, 글과 같은 형식), `restorable`을 포함한다                                                                                                                                                                                                                                                                                                                                                                                                            |
| POST `/api/admin/comments/:id/delete`  | `{ reason }`                                                  | 소프트 삭제 결과 (이미 삭제됐으면 409 `ALREADY_DELETED`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| POST `/api/admin/comments/:id/restore` | `{ reason }`                                                  | `{ id, isDeleted: false }`. 게시글 복구와 같은 규칙. 글이 삭제돼 있으면 409 `POST_DELETED` (글을 먼저 복구). 로그 `COMMENT_RESTORE`                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

- 관리자 화면에서는 소프트 삭제만 한다. 물리 삭제 경로는 없다.

### 지명·갱신 요청

| 메서드·경로                                  | 요청                                          | 설명                                                                                                                                                                                                                                                |
| -------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/api/admin/admin-nominations`          | `{ userId, reason }`                          | 대상 회원을 관리자로 지명. 대상은 14일 안에 수락해야 한다                                                                                                                                                                                           |
| GET `/api/admin/admin-requests`              | 쿼리 `type`(`NOMINATION`·`RENEWAL`), `status` | `{ items, total }`. 쿼리 `page`, `limit`(1~100)으로 나눠 받는다. `limit`을 주지 않으면 기존처럼 최대 100건 (2026-12-18 추가). 각 항목에 `targetUser`, `requestedByUser`(`{ id, username }`) 포함. 탈퇴 회원은 `username`이 `null` (2026-12-05 추가) |
| POST `/api/admin/admin-requests/:id/cancel`  | `{ reason }`                                  | 요청자가 대기 중인 요청을 취소 (`NOT_REQUESTER` 가능)                                                                                                                                                                                               |
| POST `/api/admin/admin-renewals`             | `{ reason }`                                  | 본인 임기 갱신 요청. 만료 30일 전부터 가능 (`RENEWAL_WINDOW_CLOSED`)                                                                                                                                                                                |
| POST `/api/admin/admin-requests/:id/approve` | `{ reason }`                                  | 다른 관리자가 갱신을 승인. 승인 후 6개월 연장                                                                                                                                                                                                       |
| POST `/api/admin/admin-requests/:id/reject`  | `{ reason }`                                  | 다른 관리자가 갱신을 거절                                                                                                                                                                                                                           |

### 지명 대상자의 응답 (관리자 라우터 밖)

| 메서드·경로                              | 요청                | 권한                                            |
| ---------------------------------------- | ------------------- | ----------------------------------------------- |
| POST `/api/admin-nominations/:id/accept` | —                   | 로그인 필요. 지명 대상 본인만 (`NOT_NOMINATED`) |
| POST `/api/admin-nominations/:id/reject` | `{ reason }` (선택) | 로그인 필요. 지명 대상 본인만                   |

- 수락 시점에 지명자가 관리자 자격을 잃었으면 409 `NOMINATOR_NOT_ELIGIBLE`이며, 요청은 `CANCELLED`로 무효 처리된다 (되살리지 않는다).
- 요청 상태: `PENDING`, `ACCEPTED`, `REJECTED`, `APPROVED`, `CANCELLED`, `EXPIRED`.

### 감사 로그 (조회 전용)

| 메서드·경로                  | 요청                                                                       | 응답                                          |
| ---------------------------- | -------------------------------------------------------------------------- | --------------------------------------------- |
| GET `/api/admin/action-logs` | 쿼리 `adminId`, `targetType`, `targetId`, `action`, `from`, `to`, `cursor` | `{ items, nextCursor }` (cursor 페이지네이션) |

- `admin_action_logs`는 INSERT와 SELECT만 쓴다. 수정·삭제 API는 없다. IP 주소는 수집하지 않는다.

---

## 페이지네이션

목록 API (`GET /api/posts`, `GET /api/comments`, `GET /api/admin/users`, `GET /api/admin/posts`, `GET /api/admin/comments`)에 적용한다. offset 방식이다.

| 파라미터 | 기본값 | 범위          | 잘못된 값           |
| -------- | ------ | ------------- | ------------------- |
| `page`   | 1      | 1 이상의 정수 | 400 `INVALID_PAGE`  |
| `limit`  | 20     | 1~100 정수    | 400 `INVALID_LIMIT` |

- 공개 목록(`/api/posts`, `/api/comments`)의 응답 본문은 기존과 같은 배열이다. 전체 건수는 `X-Total-Count` 응답 헤더로 제공한다. 게시글은 삭제되지 않은 글만 센다.
- 관리자 목록은 `{ items, total }` 형식이다.
- 정렬은 게시글 `id` 내림차순, 댓글 `id` 오름차순이다.
- 지명 요청 목록(`/api/admin/admin-requests`)은 `page`·`limit`을 받는다. `limit`을 생략하면 하위 호환을 위해 기본 100건이다 (다른 목록의 기본값 20과 다르다, 2026-12-18).

## 기타

### 정의되지 않은 /api 경로

- `404 { "error": "Not Found" }`

## 좋아요, 정렬, 검색 (2026-12-05 승인)

### POST /api/posts/:postId/like, DELETE /api/posts/:postId/like — 좋아요 추가·취소 (활성 회원만)

- 응답 200: `{ "liked": true | false, "likeCount": 3 }`. 같은 요청을 다시 보내도 같은 결과다 (중복 방지, 없는 좋아요 취소는 무시).
- 본인 글에도 누를 수 있다.
- 오류: 비로그인 401 `AUTH_REQUIRED`, 정지·탈퇴 403 (`ACCOUNT_SUSPENDED`, `ACCOUNT_WITHDRAWN`, 추가와 취소 모두), 없는 글 404, 삭제된 글 409 `POST_DELETED`.
- 마이그레이션 0011 (`post_likes`). 기본키 (글, 회원)으로 중복을 막는다.

### GET /api/posts, GET /api/posts/:postId — 좋아요 필드 (추가)

- 모든 요청자에게 `likeCount`가 있다.
- 로그인 회원 요청에만 `likedByMe`가 있다. 비회원 응답에는 키가 없다.
- 생성·수정 응답에는 아직 `likeCount`가 없다.

### GET /api/posts?sort= — 정렬

- `latest` (기본, 최신순) 또는 `popular` (좋아요 수 내림차순, 같으면 최신순).
- 다른 값이나 같은 파라미터 중복은 400 `INVALID_SORT`.

### GET /api/posts?q= — 검색

- 제목 또는 본문에 검색어가 들어간 글 (삭제된 글 제외). 닉네임은 검색하지 않는다.
- 앞뒤 공백을 뺀 뒤 2자 이상 100자 이하. 아니면 400 `INVALID_QUERY`.
- `%`, `_`, 백슬래시는 글자로 찾는다. 검색어는 바인딩 인자로만 넘긴다.
- `X-Total-Count`와 페이지네이션은 검색 결과 기준이다. `sort`, `authorId`와 함께 쓸 수 있다.
- 구현: LIKE 전체 검색. 규모가 커지면 한글 n-gram FULLTEXT를 검토한다.

## 게시판 (마이그레이션 0010·0013·0015)

- `boards` 테이블과 `posts.board_id` (기본값 1 = `free` 자유 게시판). 기존 글은 모두 자유 게시판이다. 공지 게시판(`notice`, id 2)은 쓰기 권한이 `ADMIN`이다 (0013).
- 쓰기 권한 `write_role`: `ANY`(비회원 포함), `MEMBER`(활성 회원), `ADMIN`(관리자). 권한이 없으면 403 `BOARD_WRITE_FORBIDDEN`, 비회원이 회원 전용 게시판에 쓰면 401 `AUTH_REQUIRED`, 없는 게시판이면 404 `BOARD_NOT_FOUND`.

### GET /api/boards — 게시판 목록 (공개)

- 정렬 순서(`sort_order`, id)대로 배열을 준다. 항목: `{ id, slug, name, description, writeRole }`.

### POST /api/boards — 게시판 만들기 (회원 또는 비회원)

- 요청: `{ name, description?, nickname? }`. `name` 필수, 공백만 불가, 50자 이하. `description` 200자 이하. `nickname` 50자 이하 (비회원만 쓰며, 비우면 `ㅇㅇ`).
- 응답 201: `{ id, slug, name, description, writeRole }`. 만든 게시판의 `writeRole`은 `ANY`다. IP 값은 응답에 없다.
- 회원은 세션으로 만들고 정지 회원은 403이다. 비회원은 글쓰기와 같은 IP 도배 제한(1분 3회)을 받으며, DB에는 IP 해시와 부분 IP만 남는다 (0015).
- 슬러그 충돌은 409 `BOARD_SLUG_TAKEN`.

### 작성 시 게시판 지정

- `POST /api/posts` 요청의 `boardId`(양의 정수, 선택)로 게시판을 고른다. 없으면 자유 게시판(1)이다. 쓰기 권한은 위 규칙을 따른다.
- `GET /api/posts?boardId=` 로 게시판별 목록을 본다 (양의 정수가 아니면 400).

## 신고 (Reports, 마이그레이션 0012)

### POST /api/reports — 신고 (활성 회원만)

- 요청: `{ targetType: "POST" | "COMMENT", targetId, reason: "SPAM" | "ABUSE" | "ILLEGAL" | "OTHER", detail? }`. `detail`은 300자 이하이며, `reason`이 `OTHER`이면 필수다.
- 응답 201. 같은 대상을 같은 사람이 두 번 신고하면 409 `DUPLICATE_REPORT` (`uq_reports_target_reporter`).
- 본인 글·댓글 신고는 403 `SELF_REPORT`. 없거나 삭제된 대상은 404.
- 비회원 401, 정지·탈퇴 회원 403. 자동 숨김은 하지 않는다.

### 관리자 신고 처리 (관리자 라우터)

- `GET /api/admin/reports?status=OPEN|RESOLVED|DISMISSED|ALL&page=&limit=` 목록 (최신순, `X-Total-Count`). 기본은 전체(`ALL`)다.
- `POST /api/admin/reports/:id/resolve` 요청 `{ action: "DELETE_CONTENT" | "DISMISS", reason }`. `reason`은 필수이며 감사 로그에 남는다. `DELETE_CONTENT`는 대상 글·댓글을 소프트 삭제하고 신고를 `RESOLVED`로, `DISMISS`는 `DISMISSED`로 바꾼다. 이미 처리된 신고는 409 `ALREADY_RESOLVED`.

## 알림 (Notifications, 마이그레이션 0014)

- 생성 시점: 내 글에 댓글이 달리면 `COMMENT_ON_POST`, 내 댓글에 답글이 달리면 `REPLY_TO_COMMENT`. 댓글 작성과 같은 트랜잭션에서 만든다 (댓글이 실패하면 알림도 없다).

### GET /api/notifications?page=&limit= — 내 알림 목록 (로그인 필요)

- 최신순. 전체 건수는 `X-Total-Count`. 정지 회원도 목록은 볼 수 있다.

### GET /api/notifications/unread-count — 읽지 않은 수 (로그인 필요)

- 응답: `{ count }`.

### POST /api/notifications/read-all — 전체 읽음 (활성 회원만)

- 응답: `{ updated }`. 정지 회원은 403.
