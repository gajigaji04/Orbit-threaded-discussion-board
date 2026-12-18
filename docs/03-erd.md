# ERD 및 데이터베이스 설계

> 기준: `backend/src/db/schema.ts`와 마이그레이션 `0000`~`0015` (2026-12-18 갱신). 코드와 다르면 코드가 기준이다.

## 1. ERD

```mermaid
erDiagram
    USERS {
        INT id PK
        VARCHAR username UK "탈퇴 시 NULL"
        VARCHAR email UK "탈퇴 시 NULL"
        VARCHAR password_hash "탈퇴 시 NULL"
        ENUM role "USER, ADMIN"
        ENUM status "ACTIVE, SUSPENDED, WITHDRAWN"
        DATETIME withdrawn_at
        VARCHAR nickname "중복 허용"
        VARCHAR bio "300자 이하"
        INT token_version "정지·탈퇴·강등 시 증가"
        DATETIME suspended_at
        DATETIME suspended_until "NULL이면 무기한"
        VARCHAR suspend_reason
        INT suspended_by
        DATETIME admin_expires_at "관리자 임기 만료, NULL이면 임기 없음"
        DATETIME created_at
    }

    IDENTIFIER_BLOCKS {
        ENUM kind PK "EMAIL, USERNAME"
        CHAR value_hmac PK "HMAC 값만, 원본 없음"
        DATETIME expires_at "탈퇴 후 30일"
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

    BOARDS {
        INT id PK
        VARCHAR slug UK
        VARCHAR name
        VARCHAR description
        INT sort_order
        ENUM write_role "ANY, MEMBER, ADMIN"
        INT creator_user_id "만든 회원 (FK 없음)"
        VARCHAR guest_nickname "비회원이 만든 경우"
        CHAR guest_ip_hmac
        VARCHAR guest_ip_masked
        DATETIME created_at
    }

    POSTS {
        INT id PK
        INT board_id FK "기본 1 (자유 게시판)"
        VARCHAR title
        TEXT content
        INT user_id "회원 작성자, FK 없음"
        VARCHAR guest_nickname "비회원 글"
        VARCHAR guest_password_hash
        CHAR guest_ip_hmac
        VARCHAR guest_ip_masked "부분 IP"
        DATETIME created_at
        DATETIME updated_at
        DATETIME deleted_at "소프트 삭제, NULL이면 정상"
    }

    POST_LIKES {
        INT post_id PK,FK
        INT user_id PK,FK
        DATETIME created_at
    }

    COMMENTS {
        INT id PK
        INT post_id FK
        INT parent_id FK "대댓글의 부모, NULL이면 최상위"
        TEXT content
        INT user_id "회원 작성자, FK 없음"
        VARCHAR guest_nickname "비회원 댓글"
        VARCHAR guest_password_hash
        CHAR guest_ip_hmac
        VARCHAR guest_ip_masked
        DATETIME created_at
        DATETIME deleted_at "소프트 삭제"
    }

    NOTIFICATIONS {
        INT id PK
        INT user_id FK "받는 회원"
        ENUM type "COMMENT_ON_POST, REPLY_TO_COMMENT"
        INT post_id FK
        INT comment_id FK
        DATETIME read_at
        DATETIME created_at
    }

    REPORTS {
        INT id PK
        ENUM target_type "POST, COMMENT"
        INT target_id "FK 없음"
        INT reporter_id FK
        ENUM reason "SPAM, ABUSE, ILLEGAL, OTHER"
        VARCHAR detail
        ENUM status "OPEN, RESOLVED, DISMISSED"
        DATETIME created_at
        DATETIME resolved_at
        INT resolved_by FK
        VARCHAR resolution_reason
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
    USERS ||--o{ POST_LIKES : "좋아요"
    USERS ||--o{ NOTIFICATIONS : "받는 사람"
    USERS ||--o{ REPORTS : "신고자·처리자"
    USERS ||--o{ ADMIN_REQUESTS : "대상·요청자·결정자"
    USERS ||--o{ ADMIN_ACTION_LOGS : "행위자 (논리 관계)"
    BOARDS ||--o{ POSTS : "소속 (board_id, FK)"
    POSTS ||--o{ COMMENTS : "소속 (post_id, FK)"
    POSTS ||--o{ POST_LIKES : "좋아요"
    COMMENTS ||--o{ COMMENTS : "대댓글 (parent_id)"
    POSTS ||--o{ NOTIFICATIONS : "알림 대상 글"
    COMMENTS ||--o{ NOTIFICATIONS : "알림 대상 댓글"
```

`IDENTIFIER_BLOCKS`는 다른 테이블과 연결되지 않는다 (원본 식별자를 저장하지 않기 때문).

## 2. 테이블 설명

### USERS

- 사용자 식별자, 아이디(`username`), 이메일, 비밀번호 해시(`password_hash`), 생성 일시
- `role`: `USER` 또는 `ADMIN`. 공개 가입으로는 `USER`만 된다. 실제 권한은 `ADMIN` + 임기(`admin_expires_at`) + 상태가 모두 맞아야 한다.
- `status`: `ACTIVE`, `SUSPENDED`, `WITHDRAWN`. 정지 기간이 지나면 요청 시점에 `ACTIVE`로 본다.
- **탈퇴 (4C-1)**: 행을 지우지 않고 `WITHDRAWN`으로 바꾼다. 아이디·이메일·비밀번호 해시는 NULL, `withdrawn_at` 기록. `chk_users_state` CHECK 제약이 상태별 필수값을 강제한다 (탈퇴 회원은 세 값이 모두 NULL, 그 밖의 회원은 모두 있음).
- `nickname`(가입 시 아이디를 복사, 중복 허용), `bio`(300자 이하): 공개 프로필 (0005)
- `token_version`: 정지·탈퇴·강등·비밀번호 변경 시 증가. 세션의 값과 다르면 세션은 무효다.
- 정지 정보: `suspended_at`, `suspended_until`(NULL이면 무기한), `suspend_reason`, `suspended_by`
- `admin_expires_at`: 관리자 임기 만료 시각. 임기는 6개월이다.
- 콜레이션은 `utf8mb4_0900_ai_ci` (NO PAD). 아이디·이메일 UNIQUE 비교는 대소문자와 악센트를 구분하지 않는다.

### IDENTIFIER_BLOCKS

- 탈퇴한 이메일·아이디의 재가입 차단 기록 (0004). 원본은 저장하지 않고 HMAC 값만 둔다.
- 기본키 `(kind, value_hmac)`. 같은 값을 다시 탈퇴시키면 `expires_at`만 30일 뒤로 갱신한다.
- 해시 방식 (2026-12-18): DB 콜레이션 가중치(`WEIGHT_STRING`)에 HMAC을 적용한다. 전환 기간에는 이전 방식(NFKC → 소문자 → trim) 해시도 조회한다 (docs/10 3-9절).
- `idx_identifier_blocks_expires`: 만료 기록 정리용 (정리 배치는 Phase 5).

### SESSIONS

- 로그인 세션. 토큰 원문은 저장하지 않고 SHA-256 해시(`token_hash`)만 저장한다.
- `csrf_token`: 세션에 묶인 CSRF 토큰. 상태 변경 요청은 `X-CSRF-Token` 헤더로 보낸다.
- `expires_at`: 7일 뒤. 만료된 행은 요청 시 무시된다.
- `user_id`는 `users`를 참조한다 (`ON DELETE CASCADE`). 탈퇴할 때는 애플리케이션이 세션을 지운다.

### BOARDS

- 게시판 (0010). 기본 게시판은 `free`(id 1, 자유 게시판)와 `notice`(id 2, 공지, 0013)이다.
- `write_role`: `ANY`(비회원 포함), `MEMBER`(활성 회원), `ADMIN`(관리자) (0013).
- 만든 사람 (0015, `POST /api/boards`): 회원이면 `creator_user_id`, 비회원이면 `guest_nickname`과 IP 값(`guest_ip_hmac`, `guest_ip_masked`). 원본 IP는 저장하지 않는다.

### POSTS

- 게시글 식별자, 게시판(`board_id`, 기본 1), 제목 및 본문, 생성 및 수정 일시
- `user_id`: 회원 작성자. NULL이면 비회원 글이거나 작성자 정보가 없는 기존 글 (4A 이전 데이터). **FK를 두지 않는다**. 탈퇴 회원의 글을 남기기 위해서다.
- 비회원 글 (0007·0008): `guest_nickname`, `guest_password_hash`(수정·삭제용 bcrypt 해시), `guest_ip_hmac`(HMAC 값, 응답에 노출하지 않음), `guest_ip_masked`(부분 IP, 공개 응답에 닉네임 옆에 표시). 비회원 판별 기준은 `guest_nickname IS NOT NULL AND user_id IS NULL` (docs/10 3-14절).
- `chk_posts_author`: 회원 글에는 비밀번호 해시를 둘 수 없다.
- `deleted_at`: 소프트 삭제 시각. 삭제된 글은 본문을 DB에 보존하고 API 응답에는 내보내지 않는다 (관리자 화면은 제외). 비회원 글을 삭제하면 비밀번호 해시와 IP 값을 지우고 닉네임은 남긴다.

### POST_LIKES

- 좋아요 (0011). 회원만 누른다. 기본키 `(post_id, user_id)`가 중복 좋아요를 막는다.
- 글이나 회원 행이 물리적으로 지워지면 함께 지운다 (`ON DELETE CASCADE`). 글 소프트 삭제는 좋아요를 남긴다.

### COMMENTS

- 댓글 식별자, 소속 게시글 ID, 댓글 본문, 생성 일시
- `user_id`: 회원 작성자. NULL 허용. FK를 두지 않는다 (POSTS와 같은 이유).
- `parent_id`: 대댓글의 부모 댓글 (0006). 깊이는 2단계로 제한하며 서비스에서 검사한다.
- 비회원 댓글 (0009): POSTS와 같은 `guest_*` 컬럼과 `chk_comments_author` 제약.
- `deleted_at`: 소프트 삭제 시각. 삭제된 댓글은 API에서 `content: null`로 응답한다.

### NOTIFICATIONS

- 알림 (0014). 받는 사람은 회원만이다. 종류는 `COMMENT_ON_POST`(내 글에 댓글), `REPLY_TO_COMMENT`(내 댓글에 답글). 자기 자신이 쓴 댓글은 알리지 않는다.
- `read_at`: 읽은 시각. 보존 기간은 미정이다 (Phase 5).

### REPORTS

- 신고 (0012). 활성 회원만 신고한다. `uq_reports_target_reporter`로 같은 회원의 같은 대상 중복 신고를 막는다.
- 자동 숨김은 없고 관리자가 처리한다 (`RESOLVED` 콘텐츠 삭제, `DISMISSED` 기각). `chk_reports_resolution`이 처리 상태와 처리자·처리 시각을 맞춘다.
- `target_id`에는 FK를 두지 않는다 (대상이 물리 삭제되어도 신고 기록 유지).

### ADMIN_REQUESTS

- 관리자 지명(`NOMINATION`)과 임기 갱신(`RENEWAL`) 요청 이력.
- `target_user_id`(대상), `requested_by`(요청자), `decided_by`(결정자, 삭제되면 NULL).
- `status`: `PENDING`(대기), `ACCEPTED`(수락), `REJECTED`(거절), `APPROVED`(승인), `CANCELLED`(취소 또는 무효), `EXPIRED`(기한 만료).
- `pending_key`: `PENDING`일 때만 `타입:대상ID`가 들어가는 생성 컬럼. UNIQUE 제약으로 같은 대상에 대기 요청이 두 개 생기지 않게 DB에서 막는다.
- 지명자가 수락 시점에 자격을 잃으면 요청은 `CANCELLED`로 무효 처리하고 되살리지 않는다.

### ADMIN_ACTION_LOGS

- 관리자 작업 감사 로그. 대상과 사유, 변경 전후 상태(JSON)를 남긴다. 콘텐츠 삭제자와 사유의 기준이다 (`posts`·`comments`에 `deleted_by` 컬럼은 두지 않는다, docs/10 3-15절).
- `actor_type`: `USER`(관리자 화면 작업, `admin_user_id` 필수), `CLI`(운영자 CLI), `SYSTEM`(자동 만료). CLI와 SYSTEM은 `admin_user_id`가 NULL일 수 있다 (CHECK 제약).
- 애플리케이션은 INSERT와 SELECT만 쓴다. UPDATE와 DELETE 쿼리는 코드에 없다.
- `admin_user_id`에는 FK를 두지 않는다. 행위자 계정이 사라져도 기록이 남아야 하기 때문이다.
- 대상 변경과 로그 기록은 같은 트랜잭션에서 처리한다.

## 3. 테이블 관계 및 제약조건

- 게시글과 댓글은 1:N 관계다. `comments.post_id`는 FK이며 `ON DELETE CASCADE`로 유지한다. Phase 5 purge용이다. 일반 삭제 API는 소프트 삭제(`deleted_at`)만 쓰므로 게시글을 삭제해도 댓글은 남는다.
- 게시판과 게시글은 1:N 관계다. `posts.board_id`는 FK이며 `ON DELETE RESTRICT`(글이 있는 게시판은 지울 수 없음).
- 사용자와 세션은 1:N 관계다 (`ON DELETE CASCADE`).
- 좋아요·알림은 글·댓글·회원 행이 물리 삭제되면 함께 지워진다 (`ON DELETE CASCADE`).
- 신고는 신고자가 물리 삭제되면 함께 지워진다. 처리자(`resolved_by`) FK에는 삭제 동작을 두지 않는다 (회원은 물리 삭제하지 않고 탈퇴는 익명화).
- 사용자와 지명·갱신 요청은 `target_user_id`, `requested_by`(CASCADE), `decided_by`(SET NULL)로 연결된다.
- `posts.user_id`, `comments.user_id`, `boards.creator_user_id`, `admin_action_logs.admin_user_id`, `reports.target_id`는 FK가 없는 논리 관계다. 탈퇴 회원의 글과 기록을 보존하기 위함이다.
- 사용자명과 이메일은 UNIQUE 제약이다 (`username`, `email`). 탈퇴 회원은 NULL이라 충돌하지 않는다.
- 인덱스:
  - `posts`: `idx_posts_deleted_at_id (deleted_at, id)` (0001), `idx_posts_user_id` (0002), `idx_posts_board_deleted_id (board_id, deleted_at, id)` (0010)
  - `comments`: `idx_comments_user_id` (0002), `post_id`·`parent_id` FK 인덱스
  - `sessions`: `idx_sessions_user_id`
  - `boards`: `uq_boards_slug`
  - `post_likes`: 기본키 `(post_id, user_id)`, `idx_post_likes_user`
  - `notifications`: `idx_notifications_user_id (user_id, id)`
  - `reports`: `uq_reports_target_reporter`, `idx_reports_status_id (status, id)`
  - `identifier_blocks`: 기본키 `(kind, value_hmac)`, `idx_identifier_blocks_expires`
  - `admin_requests`: `uq_admin_requests_pending (pending_key)`, `idx_admin_requests_target_status`, `idx_admin_requests_status_expires`
  - `admin_action_logs`: `idx_logs_target (target_type, target_id, created_at)`, `idx_logs_admin (admin_user_id, created_at)`, `idx_logs_created (created_at)`

## 4. 마이그레이션 이력

| 파일                                    | 내용                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `0000_init.sql`                         | 기존 `users`, `posts`, `comments` 테이블 기준선 (Drizzle 도입)                                           |
| `0001_phase2_soft_delete_index.sql`     | `posts.deleted_at`, `comments.deleted_at`, `idx_posts_deleted_at_id`                                     |
| `0002_auth_roles.sql`                   | `users`의 역할·상태·토큰 버전·정지 컬럼, `sessions` 테이블, `posts.user_id`, `comments.user_id`          |
| `0003_admin_term_and_logs.sql`          | `users.admin_expires_at`, `admin_requests`, `admin_action_logs`                                          |
| `0004_withdrawal_identifier_blocks.sql` | `identifier_blocks`, `users.withdrawn_at`, 아이디·이메일·해시 NULL 허용, `chk_users_state`               |
| `0005_profile_nickname_bio.sql`         | `users.nickname`, `users.bio` (기존 회원은 닉네임에 아이디 복사)                                         |
| `0006_comment_parent.sql`               | `comments.parent_id`, `fk_comments_parent` (대댓글)                                                      |
| `0007_guest_posts.sql`                  | `posts.guest_nickname`, `guest_password_hash`, `guest_ip_hmac`, `chk_posts_author`                       |
| `0008_guest_ip_masked.sql`              | `posts.guest_ip_masked` (부분 IP)                                                                        |
| `0009_guest_comments.sql`               | `comments`의 `guest_*` 컬럼 4개, `chk_comments_author`                                                   |
| `0010_boards.sql`                       | `boards` (기본 `free` id 1), `posts.board_id`, `fk_posts_board`                                          |
| `0011_post_likes.sql`                   | `post_likes`                                                                                             |
| `0012_reports.sql`                      | `reports`                                                                                                |
| `0013_board_write_role.sql`             | `boards.write_role`, 공지 게시판 `notice`(id 2, 관리자만 쓰기)                                           |
| `0014_notifications.sql`                | `notifications`                                                                                          |
| `0015_user_boards.sql`                  | `boards.creator_user_id`, `guest_nickname`, `guest_ip_hmac`, `guest_ip_masked` (회원·비회원 게시판 생성) |

- 스키마 기준은 `backend/src/db/schema.ts`이고, 실제 DDL은 `backend/drizzle/` 마이그레이션 파일이다.
- 서버는 스키마를 만들지 않는다. `npm run db:migrate`로 명시적으로 적용한다.
- 0000~0015는 테스트 DB(`orbit_test`)와 개발 DB(`orbit`)에 모두 적용되어 있다 (`orbit`은 승인 후 적용, 마지막 확인 2026-12-18).
