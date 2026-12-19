// 관리자용 게시글·댓글 조회와 소프트 삭제 (docs/10 2-10절 4번, 8절). 삭제 여부 필터를 지원한다.
// 작성자는 아이디만 가져온다 (이메일 없음). 탈퇴 회원의 글은 작성자가 null이다.
// 비회원 글은 닉네임과 부분 IP(guestIpMasked, docs/10 3-10절)를 함께 준다. 이 모듈은 관리자 라우트에서만 쓴다.
// 비회원 판별 (docs/10 3-14절): user_id IS NULL AND guest_nickname IS NOT NULL. 삭제 전 글은 해시로도 안다.
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, like, sql, SQL } from "drizzle-orm";
import { AnyMySqlColumn } from "drizzle-orm/mysql-core";
import { CONTENT_RETENTION_DAYS } from "../config/retention";
import { db } from "../db/client";
import { adminActionLogs, comments, posts, users } from "../db/schema";
import type { Tx } from "./User";

export type DeleteFilter = "ALL" | "ACTIVE" | "DELETED";

const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => "\\" + c);
const deletedCond = (status: DeleteFilter, deletedAt: AnyMySqlColumn) =>
  status === "ACTIVE" ? isNull(deletedAt) : status === "DELETED" ? isNotNull(deletedAt) : undefined;

// 복구 가능 여부: 삭제된 지 보관 기간(30일, Q2) 이내인지 DB 시각으로 판단한다
const restorableExpr = (deletedAt: AnyMySqlColumn) =>
  sql<number>`(${deletedAt} IS NOT NULL AND ${deletedAt} >= NOW() - INTERVAL ${CONTENT_RETENTION_DAYS} DAY)`;

export async function findPosts(
  f: { status: DeleteFilter; q?: string },
  { limit, offset }: { limit: number; offset: number },
) {
  const conds: (SQL | undefined)[] = [
    deletedCond(f.status, posts.deletedAt),
    f.q ? like(posts.title, `%${escapeLike(f.q)}%`) : undefined,
  ];
  const rows = await db
    .select({
      id: posts.id,
      title: posts.title,
      content: posts.content,
      createdAt: posts.createdAt,
      deletedAt: posts.deletedAt,
      authorUsername: users.username,
      authorId: posts.userId,
      guestNickname: posts.guestNickname,
      guestIpMasked: posts.guestIpMasked,
      // 해시 값은 읽지 않고 여부만 본다. 삭제된 비회원 글은 닉네임으로 판별한다 (docs/10 3-14절)
      isGuest: sql<number>`(${posts.userId} IS NULL AND (${posts.guestNickname} IS NOT NULL OR ${posts.guestPasswordHash} IS NOT NULL))`,
      restorable: restorableExpr(posts.deletedAt),
    })
    .from(posts)
    .leftJoin(users, eq(posts.userId, users.id))
    .where(and(...conds))
    .orderBy(desc(posts.id))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({ ...r, isGuest: Number(r.isGuest) > 0, restorable: Number(r.restorable) > 0 }));
}

export async function countPosts(f: { status: DeleteFilter; q?: string }): Promise<number> {
  const conds: (SQL | undefined)[] = [
    deletedCond(f.status, posts.deletedAt),
    f.q ? like(posts.title, `%${escapeLike(f.q)}%`) : undefined,
  ];
  const [row] = await db
    .select({ n: count() })
    .from(posts)
    .where(and(...conds));
  return Number(row.n);
}

export async function findComments(
  f: { postId?: number; status: DeleteFilter },
  { limit, offset }: { limit: number; offset: number },
) {
  const conds: (SQL | undefined)[] = [
    f.postId ? eq(comments.postId, f.postId) : undefined,
    deletedCond(f.status, comments.deletedAt),
  ];
  const rows = await db
    .select({
      id: comments.id,
      postId: comments.postId,
      content: comments.content,
      createdAt: comments.createdAt,
      deletedAt: comments.deletedAt,
      authorUsername: users.username,
      authorId: comments.userId,
      guestNickname: comments.guestNickname,
      guestIpMasked: comments.guestIpMasked,
      // 해시 값은 읽지 않고 여부만 본다 (docs/10 3-11절). 삭제된 비회원 댓글은 닉네임으로 판별한다 (3-14절)
      isGuest: sql<number>`(${comments.userId} IS NULL AND (${comments.guestNickname} IS NOT NULL OR ${comments.guestPasswordHash} IS NOT NULL))`,
      restorable: restorableExpr(comments.deletedAt),
    })
    .from(comments)
    .leftJoin(users, eq(comments.userId, users.id))
    .where(and(...conds))
    .orderBy(asc(comments.id))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({ ...r, isGuest: Number(r.isGuest) > 0, restorable: Number(r.restorable) > 0 }));
}

export async function countComments(f: { postId?: number; status: DeleteFilter }): Promise<number> {
  const conds: (SQL | undefined)[] = [
    f.postId ? eq(comments.postId, f.postId) : undefined,
    deletedCond(f.status, comments.deletedAt),
  ];
  const [row] = await db
    .select({ n: count() })
    .from(comments)
    .where(and(...conds));
  return Number(row.n);
}

// 삭제·복구 대상 행을 잠가 읽는다 (트랜잭션 안에서). restorable은 보관 기간 이내의 삭제 여부
export async function lockPost(tx: Tx, id: number) {
  const [row] = await tx
    .select({ id: posts.id, deletedAt: posts.deletedAt, restorable: restorableExpr(posts.deletedAt) })
    .from(posts)
    .where(eq(posts.id, id))
    .limit(1)
    .for("update");
  return row ? { ...row, restorable: Number(row.restorable) > 0 } : null;
}

export async function lockComment(tx: Tx, id: number) {
  const [row] = await tx
    .select({
      id: comments.id,
      postId: comments.postId,
      deletedAt: comments.deletedAt,
      restorable: restorableExpr(comments.deletedAt),
    })
    .from(comments)
    .where(eq(comments.id, id))
    .limit(1)
    .for("update");
  return row ? { ...row, restorable: Number(row.restorable) > 0 } : null;
}

// 댓글 복구 전에 글이 살아 있는지 본다. 글 행은 공유 잠금으로 읽어 복구 중 글 삭제와 겹치지 않게 한다
export async function lockPostShared(tx: Tx, id: number) {
  const [row] = await tx
    .select({ id: posts.id, deletedAt: posts.deletedAt })
    .from(posts)
    .where(eq(posts.id, id))
    .limit(1)
    .for("share");
  return row ?? null;
}

// 소프트 삭제. 비회원 글·댓글의 해시와 IP 값은 지우고 닉네임은 남긴다 (docs/10 3-14절. 회원 글은 원래 NULL)
export async function softDeletePost(tx: Tx, id: number): Promise<void> {
  await tx
    .update(posts)
    .set({ deletedAt: sql`CURRENT_TIMESTAMP`, guestPasswordHash: null, guestIpHmac: null, guestIpMasked: null })
    .where(eq(posts.id, id));
}

export async function softDeleteComment(tx: Tx, id: number): Promise<void> {
  await tx
    .update(comments)
    .set({ deletedAt: sql`CURRENT_TIMESTAMP`, guestPasswordHash: null, guestIpHmac: null, guestIpMasked: null })
    .where(eq(comments.id, id));
}

// 복구 (관리자 전용, Q2·Q4 확정 2026-12-19). deleted_at만 비운다.
// 비회원 글·댓글의 비밀번호 해시와 IP 값은 삭제 때 지워졌으므로 되살리지 않는다 (복구 후 작성자 비밀번호로 수정·삭제 불가)
export async function restorePost(tx: Tx, id: number): Promise<void> {
  await tx.update(posts).set({ deletedAt: null }).where(eq(posts.id, id));
}

export async function restoreComment(tx: Tx, id: number): Promise<void> {
  await tx.update(comments).set({ deletedAt: null }).where(eq(comments.id, id));
}

// 삭제 기록 (docs/10 3-15절): 대상별 가장 최근 삭제 로그. 삭제자 아이디는 관리자 화면 전용이다 (이메일 없음)
export type DeleteLog = {
  actorType: string;
  adminUserId: number | null;
  adminUsername: string | null;
  reason: string;
  createdAt: string;
};

export async function findDeleteLogs(targetType: "POST" | "COMMENT", ids: number[]): Promise<Map<number, DeleteLog>> {
  const out = new Map<number, DeleteLog>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({
      targetId: adminActionLogs.targetId,
      actorType: adminActionLogs.actorType,
      adminUserId: adminActionLogs.adminUserId,
      adminUsername: users.username,
      reason: adminActionLogs.reason,
      createdAt: adminActionLogs.createdAt,
    })
    .from(adminActionLogs)
    .leftJoin(users, eq(adminActionLogs.adminUserId, users.id))
    .where(
      and(
        eq(adminActionLogs.targetType, targetType),
        eq(adminActionLogs.action, targetType === "POST" ? "POST_DELETE" : "COMMENT_DELETE"),
        inArray(adminActionLogs.targetId, ids),
      ),
    )
    .orderBy(desc(adminActionLogs.id));
  for (const { targetId, ...log } of rows) {
    if (!out.has(targetId)) out.set(targetId, log);
  }
  return out;
}
