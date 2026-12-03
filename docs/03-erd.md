# 03. ERD (데이터베이스 구조)

DB 정의 원본: `server/db/schema.sql` (서버 시작 시 자동 실행)

## 관계도

```
┌──────────────────┐         ┌──────────────────────┐
│ posts            │ 1     N │ comments             │
├──────────────────┤─────────├──────────────────────┤
│ id          PK   │         │ id          PK       │
│ title            │         │ post_id     FK       │ → posts.id (ON DELETE CASCADE)
│ content          │         │ content              │
│ created_at       │         │ created_at           │
│ updated_at       │         └──────────────────────┘
└──────────────────┘

┌──────────────────┐
│ users            │   ※ posts / comments 와 연결되지 않음 (작성자 개념 없음)
├──────────────────┤
│ id          PK   │
│ username    UQ   │
│ email       UQ   │
│ password         │   bcrypt 해시
│ created_at       │
└──────────────────┘
```

## 테이블 상세

### users

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, AUTO_INCREMENT | 회원 ID |
| username | VARCHAR(50) | NOT NULL, UNIQUE | 아이디 |
| email | VARCHAR(100) | NOT NULL, UNIQUE | 이메일 |
| password | VARCHAR(255) | NOT NULL | bcrypt 해시 값 |
| created_at | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 가입 시각 |

### posts

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, AUTO_INCREMENT | 게시글 ID |
| title | VARCHAR(200) | NOT NULL | 제목 |
| content | TEXT | NOT NULL | 본문 |
| created_at | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 작성 시각 |
| updated_at | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP | 수정 시각 |

### comments

| 컬럼 | 타입 | 제약 | 설명 |
| --- | --- | --- | --- |
| id | INT | PK, AUTO_INCREMENT | 댓글 ID |
| post_id | INT | NOT NULL, FK → posts.id | 소속 게시글 |
| content | TEXT | NOT NULL | 댓글 내용 |
| created_at | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 작성 시각 |

## 관계 규칙

- 게시글 1개에 댓글 여러 개 (`comments.post_id` → `posts.id`).
- 게시글을 삭제하면 해당 댓글이 모두 삭제된다 (`ON DELETE CASCADE`).
- 댓글 생성 전에 게시글 존재 여부를 컨트롤러에서 확인한다 (404).

## API 응답과의 차이

DB 컬럼명은 snake_case이지만, 모델에서 `AS`로 camelCase 별칭을 붙여 응답합니다.

| DB 컬럼 | API 필드 |
| --- | --- |
| `created_at` | `createdAt` |
| `updated_at` | `updatedAt` |
| `post_id` | `postId` |
| `password` | 응답에 포함되지 않음 |

## 향후 변경 후보

- `posts.user_id`, `comments.user_id` 추가 (작성자 연결)
- 인증용 토큰 저장 구조 (JWT 도입 시에는 별도 테이블 없이 가능)
