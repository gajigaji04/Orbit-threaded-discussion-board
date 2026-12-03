# ERD 및 데이터베이스 설계

## 1. ERD

```mermaid
erDiagram
    USERS {
        INT id PK
        VARCHAR username UK
        VARCHAR email UK
        VARCHAR password
        DATETIME created_at
    }

    POSTS {
        INT id PK
        VARCHAR title
        TEXT content
        DATETIME created_at
        DATETIME updated_at
        DATETIME deleted_at "소프트 삭제, NULL이면 정상"
    }

    COMMENTS {
        INT id PK
        INT post_id FK
        TEXT content
        DATETIME created_at
        DATETIME deleted_at "소프트 삭제, NULL이면 정상"
    }

    POSTS ||--o{ COMMENTS : has
```

## 2. 테이블 설명

### USERS

- 사용자 식별자
- 사용자명
- 이메일
- 비밀번호 해시
- 생성 일시

### POSTS

- 게시글 식별자
- 제목 및 본문
- 생성 및 수정 일시
- 삭제 일시 (`deleted_at`). NULL이면 정상, 값이 있으면 삭제된 글. 삭제된 글은 본문을 DB에 보존하고 API 응답에는 내보내지 않는다

### COMMENTS

- 댓글 식별자
- 소속 게시글 ID
- 댓글 본문
- 생성 일시
- 삭제 일시 (`deleted_at`). 삭제된 댓글은 API에서 `content: null`로 응답한다

## 3. 테이블 관계 및 제약조건

- 게시글과 댓글은 1:N 관계입니다.
- `comments.post_id`의 `ON DELETE CASCADE`는 Phase 5 purge용으로 유지합니다. 일반 삭제 API는 소프트 삭제(`deleted_at`)만 사용하므로, 게시글을 삭제해도 댓글은 남습니다.
- 목록 조회용 인덱스 `idx_posts_deleted_at_id (deleted_at, id)`를 posts에 둡니다 (Phase 2, 마이그레이션 0001).
- 사용자명과 이메일의 UNIQUE 제약조건을 적용합니다.

## 4. 원본 스키마

테이블 정의의 기준은 `server/src/db/schema.ts`(Drizzle)이고, 실제 DDL은 `server/drizzle/` 마이그레이션 파일입니다. 서버는 스키마를 만들지 않으며, `npm run db:migrate`로 적용합니다.
