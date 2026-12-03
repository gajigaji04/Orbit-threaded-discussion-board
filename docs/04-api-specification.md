# 04. API 명세서

- Base URL: `http://localhost:5000/api` (개발 시 프론트에서는 `/api`로 호출)
- Content-Type: `application/json`
- 인증: 없음
- 날짜 형식: `YYYY-MM-DD HH:MM:SS` 문자열

## 입력 검증 (Phase 1 승인 규칙)

검사 순서는 타입 → 길이 → 형식입니다. 실패 시 400 `{ "error": "메시지" }`를 반환합니다. 문자열 자동 변환은 하지 않습니다.

| 필드 | 규칙 | 실패 시 메시지 |
| --- | --- | --- |
| `title` | 문자열, 200자 이하 | `title must be a string` / `title must be 200 characters or fewer` |
| `content` (게시글, 댓글) | 문자열만 허용 (숫자, boolean, 배열, null, 객체 불가) | `content must be a string` |
| `username` | 50자 이하 | `username must be 50 characters or fewer` |
| `email` | 100자 이하, 형식 검사 | `email must be 100 characters or fewer` / `invalid email` |

> 정상 요청의 응답 형식은 바뀌지 않는다. 위 규칙은 잘못된 입력에 대한 400 응답만 바꾼다.
> 누락 메시지는 기존과 같다 (`title and content are required`, `username, email and password are required`, `postId and content are required`, `content is required`).

## 공통 응답

| 상태 코드 | 의미 | 본문 예시 |
| --- | --- | --- |
| 200 | 조회·수정·삭제 성공 | 리소스 또는 `{ "message": "..." }` |
| 201 | 생성 성공 | 생성된 리소스 |
| 400 | 필수값 누락, 잘못된 JSON, 입력 검증 실패 | `{ "error": "title and content are required" }` |
| 404 | 리소스 없음 또는 잘못된 경로 | `{ "error": "Post not found" }` |
| 409 | 중복 (아이디·이메일) | `{ "error": "Duplicate entry" }` |
| 500 | 서버 내부 오류 | `{ "error": "Internal Server Error" }` |

## 데이터 모델 (응답)

```json
// Post
{ "id": 1, "title": "제목", "content": "본문", "createdAt": "2026-12-03 10:00:00", "updatedAt": "2026-12-03 10:00:00" }

// Comment
{ "id": 1, "postId": 1, "content": "댓글", "createdAt": "2026-12-03 10:05:00" }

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
- 페이지네이션: 없음

### GET /api/posts/:postId — 게시글 상세

| 결과 | 조건 |
| --- | --- |
| 200 | Post 반환 |
| 404 | `Post not found` |

### PUT /api/posts/:postId — 게시글 수정

요청 (둘 중 일부만 보내도 됨. 보내지 않은 필드는 기존 값 유지):
```json
{ "title": "수정된 제목", "content": "수정된 내용" }
```

| 결과 | 조건 |
| --- | --- |
| 200 | 수정된 Post 반환 |
| 404 | `Post not found` |

> 필수값 검증이 없다. 빈 본문으로 요청해도 기존 값이 유지되고 200이 반환된다.

### DELETE /api/posts/:postId — 게시글 삭제

- 소속 댓글도 함께 삭제된다 (CASCADE).

| 결과 | 응답 |
| --- | --- |
| 200 | `{ "message": "Post deleted successfully" }` |
| 404 | `{ "error": "Post not found" }` |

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

### GET /api/comments?postId=1 — 댓글 목록

- `postId`를 주면 해당 게시글의 댓글만 조회
- `postId`가 없으면 전체 댓글 조회
- 정렬: `id` 오름차순 (작성순)

### GET /api/comments/:commentId — 댓글 단건

| 결과 | 조건 |
| --- | --- |
| 200 | Comment 반환 |
| 404 | `Comment not found` |

### PUT /api/comments/:commentId — 댓글 수정

요청:
```json
{ "content": "수정된 댓글" }
```

| 결과 | 조건 |
| --- | --- |
| 200 | 수정된 Comment 반환 |
| 400 | `content` 누락 |
| 404 | `Comment not found` |

### DELETE /api/comments/:commentId — 댓글 삭제

| 결과 | 응답 |
| --- | --- |
| 200 | `{ "message": "Comment deleted successfully" }` |
| 404 | `{ "error": "Comment not found" }` |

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

## 기타

### GET /api/data

- 연결 확인용 샘플 엔드포인트. 응답: `{ "message": "Hello, world!" }`

### 정의되지 않은 /api 경로

- `404 { "error": "Not Found" }`
