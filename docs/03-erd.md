# ERD 및 데이터베이스 설계

## 1. ERD

```mermaid
erDiagram
    USERS {
        INT id PK
        VARCHAR username UK
        VARCHAR email UK
        VARCHAR password_hash
        ENUM role "USER, ADMIN"
        ENUM status "ACTIVE, SUSPENDED, WITHDRAWN"
        INT token_version "정지·탈퇴·강등 시 증가"
        DATETIME suspended_at
        DATETIME suspended_until "NULL이면 무기한"
        VARCHAR suspend_reason
        INT suspended_by
        DATETIME admin_expires_at "관리자 임기 만료, NULL이면 임기 없음"
        DATETIME created_at
    }

    SESSIONS {
        CHAR token_hash PK "SHA-256, 토큰 원문은 저장하지 않음"
        INT user_id FK
        INT token_version
        CHAR csrf_token
        DATETIME created_at
        DATETIME expires_at
    }

    POSTS {
        INT id PK
        VARCHAR title
        TEXT content
        INT user_id "작성자, NULL 허용 (FK 없음)"
        DATETIME created_at
        DATETIME updated_at
        DATETIME deleted_at "소프트 삭제, NULL이면 정상"
    }

    COMMENTS {
        INT id PK
        INT post_id FK
        TEXT content
        INT user_id "작성자, NULL 허용 (FK 없음)"
        DATETIME created_at
        DATETIME deleted_at "소프트 삭제, NULL이면 정상"
    }

    ADMIN_REQUESTS {
        INT id PK
        ENUM type "NOMINATION, RENEWAL"
        INT target_user_id FK
        INT requested_by FK
        INT decided_by FK "NULL 허용"
        ENUM status "PENDING, ACCEPTED, REJECTED, APPROVED, CANCELLED, EXPIRED"
        VARCHAR reason
        DATETIME expires_at
        VARCHAR pending_key "PENDING일 때만 값, UNIQUE (생성 컬럼)"
        DATETIME created_at
        DATETIME decided_at
    }

    ADMIN_ACTION_LOGS {
        BIGINT id PK
        ENUM actor_type "USER, CLI, SYSTEM"
        INT admin_user_id "FK 없음 (기록 보존)"
        VARCHAR action
        VARCHAR target_type
        INT target_id
        VARCHAR reason
        JSON before_state
        JSON after_state
        DATETIME created_at
    }

    USERS ||--o{ SESSIONS : "로그인 세션"
    USERS ||--o{ POSTS : "작성 (user_id, 논리 관계)"
    USERS ||--o{ COMMENTS : "작성 (user_id, 논리 관계)"
    POSTS ||--o{ COMMENTS : "소속 (post_id, FK)"
    USERS ||--o{ ADMIN_REQUESTS : "대상·요청자·결정자"
    USERS ||--o{ ADMIN_ACTION_LOGS : "행위자 (논리 관계)"
```

## 2. 테이블 설명

### USERS

- 사용자 식별자, 아이디(`username`), 이메일, 비밀번호 해시(`password_hash`), 생성 일시
- `role`: `USER` 또는 `ADMIN`. 공개 가입으로는 `USER`만 된다. 실제 권한은 `ADMIN` + 임기(`admin_expires_at`) + 상태가 모두 맞아야 한다.
- `status`: `ACTIVE`, `SUSPENDED`, `WITHDRAWN`. 정지 기간이 지나면 요청 시점에 `ACTIVE`로 본다.
- `token_version`: 정지·탈퇴·강등·비밀번호 변경 시 증가. 세션의 값과 다르면 세션은 무효다.
- 정지 정보: `suspended_at`, `suspended_until`(NULL이면 무기한), `suspend_reason`, `suspended_by`
- `admin_expires_at`: 관리자 임기 만료 시각. 임기는 6개월이다.

### SESSIONS

- 로그인 세션. 토큰 원문은 저장하지 않고 SHA-256 해시(`token_hash`)만 저장한다.
- `csrf_token`: 세션에 묶인 CSRF 토큰. 상태 변경 요청은 `X-CSRF-Token` 헤더로 보낸다.
- `expires_at`: 7일 뒤. 만료된 행은 요청 시 무시된다.
- `user_id`는 `users`를 참조하며 사용자 삭제 시 함께 삭제된다 (`ON DELETE CASCADE`).

### POSTS

- 게시글 식별자, 제목 및 본문, 생성 및 수정 일시
- `user_id`: 작성자. NULL이면 작성자 정보가 없는 글이다 (4A 이전 데이터). **FK를 두지 않는다**. 탈퇴 회원의 글을 남기기 위해서다.
- `deleted_at`: 소프트 삭제 시각. NULL이면 정상, 값이 있으면 삭제된 글. 삭제된 글은 본문을 DB에 보존하고 API 응답에는 내보내지 않는다 (관리자 화면은 제외).

### COMMENTS

- 댓글 식별자, 소속 게시글 ID, 댓글 본문, 생성 일시
- `user_id`: 작성자. NULL 허용. FK를 두지 않는다 (POSTS와 같은 이유).
- `deleted_at`: 소프트 삭제 시각. 삭제된 댓글은 API에서 `content: null`로 응답한다.

### ADMIN_REQUESTS

- 관리자 지명(`NOMINATION`)과 임기 갱신(`RENEWAL`) 요청 이력.
- `target_user_id`(대상), `requested_by`(요청자), `decided_by`(결정자, 삭제되면 NULL).
- `status`: `PENDING`(대기), `ACCEPTED`(수락), `REJECTED`(거절), `APPROVED`(승인), `CANCELLED`(취소 또는 무효), `EXPIRED`(기한 만료).
- `pending_key`: `PENDING`일 때만 `타입:대상ID`가 들어가는 생성 컬럼. UNIQUE 제약으로 같은 대상에 대기 요청이 두 개 생기지 않게 DB에서 막는다.
- 지명자가 수락 시점에 자격을 잃으면 요청은 `CANCELLED`로 무효 처리하고 되살리지 않는다.

### ADMIN_ACTION_LOGS

- 관리자 작업 감사 로그. 대상과 사유, 변경 전후 상태(JSON)를 남긴다.
- `actor_type`: `USER`(관리자 화면 작업, `admin_user_id` 필수), `CLI`(운영자 CLI), `SYSTEM`(자동 만료). CLI와 SYSTEM은 `admin_user_id`가 NULL일 수 있다 (CHECK 제약).
- 애플리케이션은 INSERT와 SELECT만 쓴다. UPDATE와 DELETE 쿼리는 코드에 없다.
- `admin_user_id`에는 FK를 두지 않는다. 행위자 계정이 사라져도 기록이 남아야 하기 때문이다.
- 대상 변경과 로그 기록은 같은 트랜잭션에서 처리한다.

## 3. 테이블 관계 및 제약조건

- 게시글과 댓글은 1:N 관계다. `comments.post_id`는 FK이며 `ON DELETE CASCADE`로 유지한다. Phase 5 purge용이다. 일반 삭제 API는 소프트 삭제(`deleted_at`)만 쓰므로 게시글을 삭제해도 댓글은 남는다.
- 사용자와 세션은 1:N 관계다. 사용자 행이 삭제되면 세션도 함께 삭제된다.
- 사용자와 지명·갱신 요청은 `target_user_id`, `requested_by`(CASCADE), `decided_by`(SET NULL)로 연결된다.
- `posts.user_id`, `comments.user_id`, `admin_action_logs.admin_user_id`는 FK가 없는 논리 관계다. 탈퇴 회원의 글과 기록을 보존하기 위함이다.
- 사용자명과 이메일은 UNIQUE 제약이다 (`username`, `email`).
- 인덱스:
  - `posts`: `idx_posts_deleted_at_id (deleted_at, id)` (목록 조회, 0001), `idx_posts_user_id` (0002)
  - `comments`: `idx_comments_user_id` (0002), `post_id` FK 인덱스
  - `sessions`: `idx_sessions_user_id`
  - `admin_requests`: `uq_admin_requests_pending (pending_key)`, `idx_admin_requests_target_status`, `idx_admin_requests_status_expires`
  - `admin_action_logs`: `idx_logs_target (target_type, target_id, created_at)`, `idx_logs_admin (admin_user_id, created_at)`, `idx_logs_created (created_at)`

## 4. 마이그레이션 이력

| 파일                                | 내용                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `0000_init.sql`                     | 기존 `users`, `posts`, `comments` 테이블 기준선 (Drizzle 도입)                                  |
| `0001_phase2_soft_delete_index.sql` | `posts.deleted_at`, `comments.deleted_at`, `idx_posts_deleted_at_id`                            |
| `0002_auth_roles.sql`               | `users`의 역할·상태·토큰 버전·정지 컬럼, `sessions` 테이블, `posts.user_id`, `comments.user_id` |
| `0003_admin_term_and_logs.sql`      | `users.admin_expires_at`, `admin_requests`, `admin_action_logs`                                 |

- 스키마 기준은 `backend/src/db/schema.ts`이고, 실제 DDL은 `backend/drizzle/` 마이그레이션 파일이다.
- 서버는 스키마를 만들지 않는다. `npm run db:migrate`로 명시적으로 적용한다.
- 0002·0003은 테스트 DB(`orbit_test`)에서 검증했다. 개발 DB(`orbit`)에는 아직 적용하지 않았다 (승인 대기).
- 사용자 탈퇴가 현재 물리 삭제이므로, 탈퇴 시 `posts.user_id`와 `comments.user_id`는 애플리케이션이 NULL로 바꾼다 (`removeWithContentTx`). 탈퇴 상태(`WITHDRAWN`) 방식은 후속 검토 항목이다.
