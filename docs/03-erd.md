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
    }

    COMMENTS {
        INT id PK
        INT post_id FK
        TEXT content
        DATETIME created_at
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

### COMMENTS

- 댓글 식별자
- 소속 게시글 ID
- 댓글 본문
- 생성 일시

## 3. 테이블 관계 및 제약조건

- 게시글과 댓글은 1:N 관계입니다.
- 게시글 삭제 시 댓글도 함께 삭제되도록 설정합니다.
- 사용자명과 이메일의 UNIQUE 제약조건을 적용합니다.

## 4. 원본 스키마

테이블 정의의 기준은 `server/src/db/schema.ts`(Drizzle)이고, 실제 DDL은 `server/drizzle/` 마이그레이션 파일입니다. 서버는 스키마를 만들지 않으며, `npm run db:migrate`로 적용합니다.
