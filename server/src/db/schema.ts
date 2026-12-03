// Drizzle 스키마. 기존 DB(schema.sql, 2026-12-03 조회 결과)와 동일하게 맞춘다.
// comments.post_id의 ON DELETE CASCADE는 Phase 5 purge용으로 유지한다.
// 사용자 삭제는 소프트 삭제(deleted_at)로 설계하며, 소프트 삭제에서는 CASCADE가 발생하지 않는다 (docs/12 1-2절).
import { sql } from "drizzle-orm";
import {
  customType,
  datetime,
  foreignKey,
  index,
  int,
  mysqlTable,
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

export const users = mysqlTable(
  "users",
  {
    id: int("id").autoincrement().primaryKey(),
    username: varchar("username", { length: 50 }).notNull(),
    email: varchar("email", { length: 100 }).notNull(),
    password: varchar("password", { length: 255 }).notNull(),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("username").on(t.username),
    uniqueIndex("email").on(t.email),
  ],
);

// 소프트 삭제: deleted_at이 NULL이면 정상, 값이 있으면 삭제됨 (docs/13 2-1절)
export const posts = mysqlTable(
  "posts",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 200 }).notNull(),
    content: text("content").notNull(),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetimeOnUpdate("updated_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    deletedAt: datetime("deleted_at", { mode: "string" }),
  },
  // 목록 조회(deleted_at IS NULL, id 정렬)용 복합 인덱스 (docs/13 D9)
  (t) => [index("idx_posts_deleted_at_id").on(t.deletedAt, t.id)],
);

export const comments = mysqlTable(
  "comments",
  {
    id: int("id").autoincrement().primaryKey(),
    postId: int("post_id").notNull(),
    content: text("content").notNull(),
    createdAt: datetime("created_at", { mode: "string" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    deletedAt: datetime("deleted_at", { mode: "string" }),
  },
  // FK가 같은 이름의 인덱스를 자동 생성하므로 별도 index를 두지 않는다 (기존 DB와 동일).
  (t) => [
    foreignKey({
      name: "fk_comments_post",
      columns: [t.postId],
      foreignColumns: [posts.id],
    }).onDelete("cascade"),
  ],
);
