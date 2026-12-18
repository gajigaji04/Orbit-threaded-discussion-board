// 알림 저장소 (2026-12-17, 마이그레이션 0014). 알림 생성은 댓글 작성 트랜잭션 안에서 한다 (services/commentService.ts).
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { notifications } from "../db/schema";
import type { Exec } from "./User";

export type NotificationType = "COMMENT_ON_POST" | "REPLY_TO_COMMENT";
export type NotificationRow = typeof notifications.$inferSelect;

export async function insert(
  exec: Exec,
  input: { userId: number; type: NotificationType; postId: number; commentId: number },
): Promise<void> {
  await exec.insert(notifications).values(input);
}

export async function findPage(userId: number, limit: number, offset: number): Promise<NotificationRow[]> {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.id))
    .limit(limit)
    .offset(offset);
}

export async function countAll(userId: number): Promise<number> {
  const [row] = await db.select({ n: count() }).from(notifications).where(eq(notifications.userId, userId));
  return Number(row.n);
}

export async function countUnread(userId: number): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return Number(row.n);
}

// 읽지 않은 알림을 모두 읽음으로 바꾸고 바뀐 건수를 돌려준다
export async function markAllRead(userId: number): Promise<number> {
  const result = await db
    .update(notifications)
    .set({ readAt: sql`CURRENT_TIMESTAMP` })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return result[0].affectedRows;
}
