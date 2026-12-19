// Drizzle 스키마. 기존 DB(schema.sql, 2026-12-03 조회 결과)와 동일하게 맞춘다.
// comments.post_id의 ON DELETE CASCADE는 Phase 5 purge용으로 유지한다.
// 사용자 삭제는 소프트 삭제(deleted_at)로 설계하며, 소프트 삭제에서는 CASCADE가 발생하지 않는다 (docs/12 1-2절).
// Phase 4A: users에 역할·상태·토큰 버전·정지 필드, sessions 테이블, posts·comments에 작성자(user_id)를 추가했다.
import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  customType,
  datetime,
  foreignKey,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

// drizzle의 datetime 빌더는 ON UPDATE를 지원하지 않는다. 기존 DDL과 맞추기 위해 타입 문자열로 직접 지정한다.
const datetimeOnUpdate = customType<{ data: string; driverData: string }>({
  dataType() {
    return "datetime ON UPDATE CURRENT_TIMESTAMP";
  },
});

export const USER_ROLES = ["USER", "ADMIN"] as const;
export const USER_STATUSES = ["ACTIVE", "SUSPENDED", "WITHDRAWN"] as const;

// 역할과 상태는 요청마다 DB에서 읽는다 (토큰에 담지 않음, docs/10 2-4절)
// token_version: 정지·탈퇴·강등 시 증가시키면 기존 세션이 즉시 무효가 된다 (docs/10 2-5절)
export const users = mysqlTable(
  "users",
  {
    id: int("id").autoincrement().primaryKey(),
    // 탈퇴(WITHDRAWN) 시 NULL로 비운다 (docs/10 3-8절). 활성 회원은 세 값이 모두 있어야 한다 (chk_users_state)
    username: varchar("username", { length: 50 }),
    email: varchar("email", { length: 100 }),
    passwordHash: varchar("password_hash", { length: 255 }),
    role: mysqlEnum("role", USER_ROLES).notNull().default("USER"),
    status: mysqlEnum("status", USER_STATUSES).notNull().default("ACTIVE"),
    // 탈퇴 시각 (WITHDRAWN일 때만 값이 있다)
    withdrawnAt: datetime("withdrawn_at", { mode: "string" }),
    // 프로필 (docs/10 4절). 닉네임은 가입 시 아이디를 복사해 채우고, 중복을 허용한다. 자기소개는 300자 이하
    nickname: varchar("nickname", { length: 50 }),
    bio: varchar("bio", { length: 300 }),
    tokenVersion: int("token_version").notNull().default(0),
    suspendedAt: datetime("suspended_at", { mode: "string" }),
    // NULL이면 무기한 정지 (docs/10 3-2절)
    suspendedUntil: datetime("suspended_until", { mode: "string" }),
    suspendReason: varchar("suspend_reason", { length: 500 }),
    suspendedBy: int("suspended_by"),
    // 관리자 임기 만료 시각 (4B, docs/10 2-9절). NULL이면 임기 없음 = 권한 없음
    adminExpiresAt: datetime("admin_expires_at", { mode: "string" }),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("username").on(t.username),
    uniqueIndex("email").on(t.email),
    // 상태별 필수값: 탈퇴 회원은 개인정보와 해시가 없고, 그 밖의 회원은 모두 있어야 한다 (docs/10 3-8절)
    check(
      "chk_users_state",
      sql`(status = 'WITHDRAWN' AND withdrawn_at IS NOT NULL AND username IS NULL AND email IS NULL AND password_hash IS NULL)
        OR (status <> 'WITHDRAWN' AND withdrawn_at IS NULL AND username IS NOT NULL AND email IS NOT NULL AND password_hash IS NOT NULL)`,
    ),
  ],
);

// 재가입 차단 기록 (docs/10 3-8절, 3-9절). 원본 이메일·아이디는 저장하지 않고 HMAC 값만 둔다.
// kind별로 같은 HMAC 값이 한 번만 존재한다. 같은 값을 다시 탈퇴시키면 expires_at을 갱신한다.
export const IDENTIFIER_BLOCK_KINDS = ["EMAIL", "USERNAME"] as const;

export const identifierBlocks = mysqlTable(
  "identifier_blocks",
  {
    kind: mysqlEnum("kind", IDENTIFIER_BLOCK_KINDS).notNull(),
    valueHmac: char("value_hmac", { length: 64 }).notNull(),
    expiresAt: datetime("expires_at", { mode: "string" }).notNull(),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    primaryKey({ name: "pk_identifier_blocks", columns: [t.kind, t.valueHmac] }),
    // 만료 기록 정리 배치용 (docs/10 3-8절)
    index("idx_identifier_blocks_expires").on(t.expiresAt),
  ],
);

// 로그인 세션. 토큰 원문은 저장하지 않고 SHA-256 해시만 저장한다.
// csrf_token: 이 세션에 묶인 CSRF 토큰 (상태 변경 요청은 X-CSRF-Token 헤더로 보낸다)
export const sessions = mysqlTable(
  "sessions",
  {
    tokenHash: char("token_hash", { length: 64 }).primaryKey(),
    userId: int("user_id").notNull(),
    tokenVersion: int("token_version").notNull(),
    csrfToken: char("csrf_token", { length: 64 }).notNull(),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    expiresAt: datetime("expires_at", { mode: "string" }).notNull(),
  },
  (t) => [
    index("idx_sessions_user_id").on(t.userId),
    foreignKey({
      name: "fk_sessions_user",
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
);

// 게시판 (2026-12-05 승인). 기본 게시판 free는 id 1로 시드된다 (마이그레이션 0010).
// 게시판 생성은 POST /api/boards (2026-12-17, 회원·비회원). 수정·삭제 API는 없다
// 쓰기 권한 (2026-12-17, 마이그레이션 0013): ANY 비회원 포함, MEMBER 활성 회원만, ADMIN 관리자만
export const BOARD_WRITE_ROLES = ["ANY", "MEMBER", "ADMIN"] as const;

export const boards = mysqlTable(
  "boards",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 30 }).notNull(),
    name: varchar("name", { length: 50 }).notNull(),
    description: varchar("description", { length: 200 }),
    sortOrder: int("sort_order").notNull().default(0),
    writeRole: mysqlEnum("write_role", BOARD_WRITE_ROLES).notNull().default("ANY"),
    // 게시판 만든 사람 (2026-12-17, 마이그레이션 0015). 회원이면 creator_user_id, 비회원이면 닉네임과 IP 값(해시·부분 IP)이 있다.
    // 지금 읽는 API·화면은 없다 (공개 응답에도 넣지 않는다). 원본 IP는 저장하지 않는다.
    creatorUserId: int("creator_user_id"),
    guestNickname: varchar("guest_nickname", { length: 50 }),
    guestIpHmac: char("guest_ip_hmac", { length: 64 }),
    guestIpMasked: varchar("guest_ip_masked", { length: 45 }),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [uniqueIndex("uq_boards_slug").on(t.slug)],
);

// 소프트 삭제: deleted_at이 NULL이면 정상, 값이 있으면 삭제됨 (docs/13 2-1절)
// user_id: 작성자. NULL이면 작성자 정보가 없는 기존 글 (4A 이전 데이터). FK는 두지 않는다 (탈퇴 회원 글 유지, docs/10 3-6절)
export const posts = mysqlTable(
  "posts",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 200 }).notNull(),
    content: text("content").notNull(),
    userId: int("user_id"),
    // 게시판 (마이그레이션 0010). 기존 글과 게시판 미지정 글은 자유 게시판(id 1)이다
    boardId: int("board_id").notNull().default(1),
    // 비회원 글쓰기 (docs/10 3-10절). 회원 글에는 모두 NULL이다
    guestNickname: varchar("guest_nickname", { length: 50 }),
    guestPasswordHash: varchar("guest_password_hash", { length: 255 }),
    // 원본 IP가 아닌 HMAC 값 (악용 글 식별용, 응답에 노출하지 않음)
    guestIpHmac: char("guest_ip_hmac", { length: 64 }),
    // 부분 IP (예: 203.0.*.*). 2026-12-17부터 공개 응답에도 닉네임 옆에 나간다. 삭제 시 지운다. 원본 IP는 저장하지 않는다 (docs/10 3-10·3-12절)
    guestIpMasked: varchar("guest_ip_masked", { length: 45 }),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetimeOnUpdate("updated_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    deletedAt: datetime("deleted_at", { mode: "string" }),
  },
  // 목록 조회(deleted_at IS NULL, id 정렬)용 복합 인덱스 (docs/13 D9)
  (t) => [
    index("idx_posts_deleted_at_id").on(t.deletedAt, t.id),
    index("idx_posts_user_id").on(t.userId),
    // 게시판별 목록 (board_id, deleted_at IS NULL, id 정렬)
    index("idx_posts_board_deleted_id").on(t.boardId, t.deletedAt, t.id),
    foreignKey({
      name: "fk_posts_board",
      columns: [t.boardId],
      foreignColumns: [boards.id],
    }).onDelete("restrict"),
    // 회원 글과 비밀번호 해시는 함께 있을 수 없다
    check("chk_posts_author", sql`(user_id IS NULL OR guest_password_hash IS NULL)`),
  ],
);

// 좋아요 (2026-12-05 승인, 마이그레이션 0011). 회원만 누른다. 기본키가 같은 회원의 중복 좋아요를 막는다.
// 본인 글에도 누를 수 있다. 글이나 회원이 물리적으로 지워지면 함께 지운다 (글 소프트 삭제는 좋아요를 남긴다).
export const postLikes = mysqlTable(
  "post_likes",
  {
    postId: int("post_id").notNull(),
    userId: int("user_id").notNull(),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    primaryKey({ name: "pk_post_likes", columns: [t.postId, t.userId] }),
    index("idx_post_likes_user").on(t.userId),
    foreignKey({
      name: "fk_post_likes_post",
      columns: [t.postId],
      foreignColumns: [posts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_post_likes_user",
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
);

// 관리자 지명·갱신 요청 (4B, docs/10 2-9-3절).
// pending_key: PENDING일 때만 값이 있는 생성 컬럼. UNIQUE로 같은 대상의 대기 요청 중복을 DB에서 막는다.
export const ADMIN_REQUEST_TYPES = ["NOMINATION", "RENEWAL"] as const;
export const ADMIN_REQUEST_STATUSES = ["PENDING", "ACCEPTED", "REJECTED", "APPROVED", "CANCELLED", "EXPIRED"] as const;

export const adminRequests = mysqlTable(
  "admin_requests",
  {
    id: int("id").autoincrement().primaryKey(),
    type: mysqlEnum("type", ADMIN_REQUEST_TYPES).notNull(),
    targetUserId: int("target_user_id").notNull(),
    requestedBy: int("requested_by").notNull(),
    decidedBy: int("decided_by"),
    status: mysqlEnum("status", ADMIN_REQUEST_STATUSES).notNull(),
    reason: varchar("reason", { length: 500 }).notNull(),
    expiresAt: datetime("expires_at", { mode: "string" }).notNull(),
    pendingKey: varchar("pending_key", { length: 120 }).generatedAlwaysAs(
      sql`CASE WHEN status = 'PENDING' THEN CONCAT(type, ':', target_user_id) END`,
      { mode: "virtual" },
    ),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    decidedAt: datetime("decided_at", { mode: "string" }),
  },
  (t) => [
    uniqueIndex("uq_admin_requests_pending").on(t.pendingKey),
    index("idx_admin_requests_target_status").on(t.targetUserId, t.status),
    index("idx_admin_requests_status_expires").on(t.status, t.expiresAt),
    foreignKey({
      name: "fk_admin_requests_target",
      columns: [t.targetUserId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_admin_requests_requested_by",
      columns: [t.requestedBy],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_admin_requests_decided_by",
      columns: [t.decidedBy],
      foreignColumns: [users.id],
    }).onDelete("set null"),
  ],
);

// 관리자 작업 이력 (4B, docs/10 7절). 애플리케이션은 INSERT와 SELECT만 쓴다.
// actor_type: USER(관리자 작업, admin_user_id 필수), CLI(운영자 CLI), SYSTEM(자동 만료). CLI·SYSTEM은 admin_user_id NULL 허용.
// admin_user_id에는 FK를 두지 않는다 (대상과 행위자가 사라져도 기록 유지).
export const ADMIN_ACTOR_TYPES = ["USER", "CLI", "SYSTEM"] as const;

export const adminActionLogs = mysqlTable(
  "admin_action_logs",
  {
    id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
    actorType: mysqlEnum("actor_type", ADMIN_ACTOR_TYPES).notNull().default("USER"),
    adminUserId: int("admin_user_id"),
    action: varchar("action", { length: 40 }).notNull(),
    targetType: varchar("target_type", { length: 20 }).notNull(),
    targetId: int("target_id").notNull(),
    reason: varchar("reason", { length: 500 }).notNull(),
    beforeState: json("before_state"),
    afterState: json("after_state"),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("idx_logs_target").on(t.targetType, t.targetId, t.createdAt),
    index("idx_logs_admin").on(t.adminUserId, t.createdAt),
    index("idx_logs_created").on(t.createdAt),
    check("chk_logs_actor", sql`${t.actorType} <> 'USER' OR ${t.adminUserId} IS NOT NULL`),
  ],
);

// 알림 (2026-12-17 구현, 마이그레이션 0014). 받는 사람은 회원만 (비회원 댓글 작성자에게는 알림을 만들지 않는다).
// 종류: COMMENT_ON_POST(내 글에 댓글), REPLY_TO_COMMENT(내 댓글에 답글). 자기 자신이 쓴 댓글은 알리지 않는다.
// 보존 기간 정책은 미정 (삭제 콘텐츠 30일은 Q2로 확정됨. 알림을 purge 대상에 넣을지는 따로 결정).
export const NOTIFICATION_TYPES = ["COMMENT_ON_POST", "REPLY_TO_COMMENT"] as const;

export const notifications = mysqlTable(
  "notifications",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("user_id").notNull(),
    type: mysqlEnum("type", NOTIFICATION_TYPES).notNull(),
    postId: int("post_id").notNull(),
    commentId: int("comment_id").notNull(),
    readAt: datetime("read_at", { mode: "string" }),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("idx_notifications_user_id").on(t.userId, t.id),
    foreignKey({ name: "fk_notifications_user", columns: [t.userId], foreignColumns: [users.id] }).onDelete("cascade"),
    foreignKey({ name: "fk_notifications_post", columns: [t.postId], foreignColumns: [posts.id] }).onDelete("cascade"),
    foreignKey({ name: "fk_notifications_comment", columns: [t.commentId], foreignColumns: [comments.id] }).onDelete(
      "cascade",
    ),
  ],
);

// 신고 (2026-12-17 구현, 마이그레이션 0012). 활성 회원만 신고하며, 같은 회원은 같은 대상을 한 번만 신고한다.
// 자동 숨김은 하지 않는다. 관리자가 처리한다 (DELETE_CONTENT 또는 DISMISS).
// target_id에는 FK를 두지 않는다 (대상이 물리 삭제되어도 신고 기록은 남긴다). 대상 존재 여부는 서비스에서 확인한다.
export const REPORT_TARGET_TYPES = ["POST", "COMMENT"] as const;
export const REPORT_REASONS = ["SPAM", "ABUSE", "ILLEGAL", "OTHER"] as const;
export const REPORT_STATUSES = ["OPEN", "RESOLVED", "DISMISSED"] as const;

export const reports = mysqlTable(
  "reports",
  {
    id: int("id").autoincrement().primaryKey(),
    targetType: mysqlEnum("target_type", REPORT_TARGET_TYPES).notNull(),
    targetId: int("target_id").notNull(),
    reporterId: int("reporter_id").notNull(),
    reason: mysqlEnum("reason", REPORT_REASONS).notNull(),
    detail: varchar("detail", { length: 300 }),
    status: mysqlEnum("status", REPORT_STATUSES).notNull().default("OPEN"),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    resolvedAt: datetime("resolved_at", { mode: "string" }),
    resolvedBy: int("resolved_by"),
    resolutionReason: varchar("resolution_reason", { length: 500 }),
  },
  (t) => [
    // 같은 회원이 같은 대상을 중복 신고하지 못하게 한다
    uniqueIndex("uq_reports_target_reporter").on(t.targetType, t.targetId, t.reporterId),
    // 관리자 큐: 상태별 최신순
    index("idx_reports_status_id").on(t.status, t.id),
    foreignKey({
      name: "fk_reports_reporter",
      columns: [t.reporterId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    // 처리자 회원은 물리 삭제하지 않는다 (탈퇴는 익명화). CHECK 제약과 충돌하는 SET NULL은 두지 않는다
    foreignKey({
      name: "fk_reports_resolved_by",
      columns: [t.resolvedBy],
      foreignColumns: [users.id],
    }),
    check(
      "chk_reports_resolution",
      sql`(status = 'OPEN' AND resolved_at IS NULL AND resolved_by IS NULL) OR (status <> 'OPEN' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)`,
    ),
  ],
);

export const comments = mysqlTable(
  "comments",
  {
    id: int("id").autoincrement().primaryKey(),
    postId: int("post_id").notNull(),
    content: text("content").notNull(),
    userId: int("user_id"),
    // 대댓글의 부모 댓글 (4C-3). NULL이면 최상위 댓글. 깊이는 2단계로 제한하며 서비스에서 검사한다 (docs/10 3-9절)
    parentId: int("parent_id"),
    // 비회원 댓글 (docs/10 3-11절). 회원 댓글에는 모두 NULL이다
    guestNickname: varchar("guest_nickname", { length: 50 }),
    guestPasswordHash: varchar("guest_password_hash", { length: 255 }),
    // 원본 IP가 아닌 HMAC 값 (판정·도배 방지용, 응답에 노출하지 않음)
    guestIpHmac: char("guest_ip_hmac", { length: 64 }),
    // 부분 IP (2026-12-17부터 공개 응답에도 나간다. 삭제 시 지운다, docs/10 3-11·3-12절)
    guestIpMasked: varchar("guest_ip_masked", { length: 45 }),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    deletedAt: datetime("deleted_at", { mode: "string" }),
  },
  // FK가 같은 이름의 인덱스를 자동 생성하므로 별도 index를 두지 않는다 (기존 DB와 동일).
  (t) => [
    // 회원 댓글과 비밀번호 해시는 함께 있을 수 없다
    check("chk_comments_author", sql`(user_id IS NULL OR guest_password_hash IS NULL)`),
    foreignKey({
      name: "fk_comments_post",
      columns: [t.postId],
      foreignColumns: [posts.id],
    }).onDelete("cascade"),
    index("idx_comments_user_id").on(t.userId),
    foreignKey({
      name: "fk_comments_parent",
      columns: [t.parentId],
      foreignColumns: [t.id],
    }).onDelete("cascade"),
  ],
);
