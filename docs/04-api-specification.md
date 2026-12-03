# 04. API 명세서

- Base URL: `http://localhost:5000/api` (개발 시 프론트에서는 `/api`로 호출)
- Content-Type: `application/json`
- 인증: 없음
- 날짜 형식: `YYYY-MM-DD HH:MM:SS` 문자열

## 입력 검증 (Phase 1 승인 규칙)

검사 순서는 타입 → 길이 → 형식입니다. 실패 시 400 `{ "error": "메시지" }`를 반환합니다. 문자열 자동 변환은 하지 않습니다.

| 필드 | 규칙 | 실패 시 메시지 |
| --- | --- | --- |
| `title` | 문자열, 200자 이하, 공백만 불가 (게시글) | `title must be a string` / `title must be 200 characters or fewer` / `title must not be blank` (코드 `TITLE_BLANK`) |
| `content` (게시글) | 공백만 불가. 앞뒤 공백을 제거한 결과가 빈 문자열이면 400. 저장 값은 변형하지 않음 | `content must not be blank` (코드 `CONTENT_BLANK`) |
| `content` (게시글, 댓글) | 문자열만 허용 (숫자, boolean, 배열, null, 객체 불가) | `content must be a string` |
| `username` | 50자 이하 | `username must be 50 characters or fewer` |
| `email` | 100자 이하, 형식 검사 | `email must be 100 characters or fewer` / `invalid email` |

> 정상 요청의 응답 형식은 바뀌지 않는다. 위 규칙은 잘못된 입력에 대한 400 응답만 바꾼다. 새 규칙의 오류에는 `code`가 붙는다 (아래 "오류 응답 형식" 참고).
> 누락 메시지는 기존과 같다 (`title and content are required`, `username, email and password are required`, `postId and content are required`, `content is required`).

## 오류 응답 형식

- 기존 오류: `{ "error": "메시지" }` (형식 변경 없음)
- Phase 2에서 새로 추가한 오류: `{ "error": "메시지", "code": "CODE" }`. 기존 클라이언트는 `error`만 읽으면 된다.

| code | HTTP | 발생 조건 |
| --- | --- | --- |
| `TITLE_BLANK` | 400 | 게시글 제목이 공백만 있음 |
| `CONTENT_BLANK` | 400 | 게시글 내용이 공백만 있음 |
| `INVALID_PAGE` | 400 | `page`가 1 이상의 정수가 아님 |
| `INVALID_LIMIT` | 400 | `limit`이 1~100 범위의 정수가 아님 |
| `POST_DELETED` | 409 | 삭제된 게시글을 수정하거나, 삭제된 게시글에 댓글을 달 때 |
| `POST_DELETED` | 404 | 이미 삭제된 게시글을 다시 삭제할 때 (메시지 `Post already deleted`) |
| `COMMENT_DELETED` | 409 | 삭제된 댓글을 수정할 때 |
| `COMMENT_DELETED` | 404 | 이미 삭제된 댓글을 다시 삭제할 때 (메시지 `Comment already deleted`) |

## 공통 응답

| 상태 코드 | 의미 | 본문 예시 |
| --- | --- | --- |
| 200 | 조회·수정·삭제 성공 | 리소스 또는 `{ "message": "..." }` |
| 201 | 생성 성공 | 생성된 리소스 |
| 400 | 필수값 누락, 잘못된 JSON, 입력 검증 실패, 페이지 파라미터 오류 | `{ "error": "title and content are required" }` |
| 404 | 리소스 없음 또는 잘못된 경로 | `{ "error": "Post not found" }` |
| 409 | 중복 (아이디·이메일), 삭제된 대상 수정 또는 댓글 작성 | `{ "error": "Duplicate entry" }`, `{ "error": "Post is deleted", "code": "POST_DELETED" }` |
| 500 | 서버 내부 오류 | `{ "error": "Internal Server Error" }` |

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

// User (password 제외)
{ "id": 1, "username": "gaji", "email": "gaji@example.com", "createdAt": "2026-12-03 09:00:00" }
```

---

## 게시글 (Posts)

### POST /api/posts — 게시글 작성

요청:
```json
{ "title": "첫 글", "content": "내용입니다." }
```

| 결과 | 조건 |
| --- | --- |
| 201 | 생성된 Post 반환 |
| 400 | `title` 또는 `content` 누락, `title`·`content` 타입 오류, `title` 200자 초과 |

### GET /api/posts — 게시글 목록

- 정렬: `id` 내림차순 (최신순)
- 삭제된 게시글은 제외한다
- 페이지네이션: `page`, `limit` (아래 "페이지네이션" 참고). 전체 건수는 `X-Total-Count` 헤더

### GET /api/posts/:postId — 게시글 상세

| 결과 | 조건 |
| --- | --- |
| 200 | Post 반환. 삭제된 글이면 `isDeleted: true`, `title`·`content`는 `null` |
| 404 | `Post not found` |

### PUT /api/posts/:postId — 게시글 수정

요청 (둘 중 일부만 보내도 됨. 보내지 않은 필드는 기존 값 유지):
```json
{ "title": "수정된 제목", "content": "수정된 내용" }
```

| 결과 | 조건 |
| --- | --- |
| 200 | 수정된 Post 반환 |
| 400 | 제목 또는 내용이 공백만 있음 (`TITLE_BLANK`, `CONTENT_BLANK`), 타입 또는 길이 오류 |
| 404 | `Post not found` |
| 409 | 삭제된 게시글 (`POST_DELETED`) |

> 빈 문자열 `""`도 공백만 있는 것으로 보고 400을 반환한다. 보내지 않은 필드는 기존 값을 유지한다.

### DELETE /api/posts/:postId — 게시글 삭제

- 소프트 삭제: 글을 지우지 않고 삭제 상태로 표시한다. 소속 댓글은 보존된다.

| 결과 | 응답 |
| --- | --- |
| 200 | `{ "message": "Post deleted successfully" }` |
| 404 | `{ "error": "Post not found" }` |
| 404 | `{ "error": "Post already deleted", "code": "POST_DELETED" }` (이미 삭제됨) |

---

## 댓글 (Comments)

### POST /api/comments — 댓글 작성

요청:
```json
{ "postId": 1, "content": "댓글 내용" }
```

| 결과 | 조건 |
| --- | --- |
| 201 | 생성된 Comment 반환 |
| 400 | `postId` 또는 `content` 누락, `content`가 문자열이 아님 |
| 404 | `Post not found` (해당 게시글 없음) |
| 409 | 삭제된 게시글 (`POST_DELETED`) |

### GET /api/comments?postId=1 — 댓글 목록

- `postId`를 주면 해당 게시글의 댓글만 조회
- `postId`가 없으면 전체 댓글 조회
- 삭제된 댓글도 포함된다 (`content: null`, `isDeleted: true`)
- 정렬: `id` 오름차순 (작성순)
- 페이지네이션: `page`, `limit`. 전체 건수는 `X-Total-Count` 헤더

### GET /api/comments/:commentId — 댓글 단건

| 결과 | 조건 |
| --- | --- |
| 200 | Comment 반환. 삭제된 댓글이면 `content: null`, `isDeleted: true` |
| 404 | `Comment not found` |

### PUT /api/comments/:commentId — 댓글 수정

요청:
```json
{ "content": "수정된 댓글" }
```

| 결과 | 조건 |
| --- | --- |
| 200 | 수정된 Comment 반환 |
| 400 | `content` 누락 또는 타입 오류 |
| 404 | `Comment not found` |
| 409 | 삭제된 댓글 (`{ "error": "Comment is deleted", "code": "COMMENT_DELETED" }`) |

### DELETE /api/comments/:commentId — 댓글 삭제

| 결과 | 응답 |
| --- | --- |
| 200 | `{ "message": "Comment deleted successfully" }` (소프트 삭제) |
| 404 | `{ "error": "Comment not found" }` |
| 404 | `{ "error": "Comment already deleted", "code": "COMMENT_DELETED" }` (이미 삭제됨) |

---

## 회원 (Users)

### POST /api/users — 회원 가입

요청:
```json
{ "username": "gaji", "email": "gaji@example.com", "password": "plain-text" }
```

| 결과 | 조건 |
| --- | --- |
| 201 | 생성된 User 반환 (password 제외) |
| 400 | `username`, `email`, `password` 중 하나라도 누락, `username` 50자 초과, `email` 100자 초과 또는 형식 오류 |
| 409 | 아이디 또는 이메일 중복 |

### GET /api/users — 회원 목록

- 정렬: `id` 오름차순
- password 제외

### GET /api/users/:userId — 회원 단건

| 결과 | 조건 |
| --- | --- |
| 200 | User 반환 |
| 404 | `User not found` |

### PUT /api/users/:userId — 회원 정보 수정

요청 (일부만 보내도 됨):
```json
{ "username": "new-name", "email": "new@example.com", "password": "new-password" }
```

- `password`를 보내면 bcrypt로 다시 해싱해 저장한다.

| 결과 | 조건 |
| --- | --- |
| 200 | 수정된 User 반환 |
| 404 | `User not found` |
| 409 | 아이디 또는 이메일 중복 |

> 본인 확인 없이 누구나 수정할 수 있다 (인증 미구현).

### DELETE /api/users/:userId — 회원 탈퇴

| 결과 | 응답 |
| --- | --- |
| 200 | `{ "message": "User deleted successfully" }` |
| 404 | `{ "error": "User not found" }` |

---

## 페이지네이션

목록 API (`GET /api/posts`, `GET /api/comments`)에 적용한다. offset 방식.

| 파라미터 | 기본값 | 범위 | 잘못된 값 |
| --- | --- | --- | --- |
| `page` | 1 | 1 이상의 정수 | 400 `INVALID_PAGE` |
| `limit` | 20 | 1~100 정수 | 400 `INVALID_LIMIT` |

- 응답 본문은 기존과 같은 배열이다.
- 전체 건수는 `X-Total-Count` 응답 헤더로 제공한다. 게시글은 삭제되지 않은 글만 센다.
- 정렬은 게시글 `id` 내림차순, 댓글 `id` 오름차순이다. 같은 정렬 기준은 `id`로 고정된다.
- 답글(대댓글)의 페이지네이션은 Phase 4C에서 다룬다.

## 기타

### GET /api/data

- 연결 확인용 샘플 엔드포인트. 응답: `{ "message": "Hello, world!" }`

### 정의되지 않은 /api 경로

- `404 { "error": "Not Found" }`
