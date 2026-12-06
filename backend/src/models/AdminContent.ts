// 관리자용 게시글·댓글 조회와 소프트 삭제 (docs/10 2-10절 4번, 8절). 삭제 여부 필터를 지원한다.
// 작성자는 아이디만 가져온다 (이메일 없음). 탈퇴 회원의 글은 작성자가 null이다.
// 비회원 글은 닉네임과 부분 IP(guestIpMasked, docs/10 3-10절)를 함께 준다. 이 모듈은 관리자 라우트에서만 쓴다.
import { and, asc, count, desc, eq, isNotNull, isNull, like, sql, SQL } from "drizzle-orm";
import { AnyMySqlColumn } from "drizzle-orm/mysql-core";
import { db } from "../db/client";
import { comments, posts, users } from "../db/schema";
import type { Tx } from "./User";

export type DeleteFilter = "ALL" | "ACTIVE" | "DELETED";

const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => "\\" + c);
const deletedCond = (status: DeleteFilter, deletedAt: AnyMySqlColumn) =>
  status === "ACTIVE" ? isNull(deletedAt) : status === "DELETED" ? isNotNull(deletedAt) : undefined;

export async function findPosts(
  f: { status: DeleteFilter; q?: string },
  { limit, offset }: { limit: number; offset: number },
) {
  const conds: (SQL | undefined)[] = [deletedCond(f.status, posts.deletedAt), f.q ? like(posts.title, `%${escapeLike(f.q)}%`) : undefined];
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
      // 해시 값은 읽지 않고 여부만 본다. 삭제된 비회원 글은 해시가 지워지므로 여기서는 false가 된다 (알려진 한계)
      isGuest: sql<number>`(${posts.guestPasswordHash} IS NOT NULL)`,
    })
    .from(posts)
    .leftJoin(users, eq(posts.userId, users.id))
    .where(and(...conds))
    .orderBy(desc(posts.id))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({ ...r, isGuest: Number(r.isGuest) > 0 }));
}

export async function countPosts(f: { status: DeleteFilter; q?: string }): Promise<number> {
  const conds: (SQL | undefined)[] = [deletedCond(f.status, posts.deletedAt), f.q ? like(posts.title, `%${escapeLike(f.q)}%`) : undefined];
  const [row] = await db.select({ n: count() }).from(posts).where(and(...conds));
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
      // 해시 값은 읽지 않고 여부만 본다 (docs/10 3-11절)
      isGuest: sql<number>`(${comments.guestPasswordHash} IS NOT NULL)`,
    })
    .from(comments)
    .leftJoin(users, eq(comments.userId, users.id))
    .where(and(...conds))
    .orderBy(asc(comments.id))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({ ...r, isGuest: Number(r.isGuest) > 0 }));
}

export async function countComments(f: { postId?: number; status: DeleteFilter }): Promise<number> {
  const conds: (SQL | undefined)[] = [
    f.postId ? eq(comments.postId, f.postId) : undefined,
    deletedCond(f.status, comments.deletedAt),
  ];
  const [row] = await db.select({ n: count() }).from(comments).where(and(...conds));
  return Number(row.n);
}

// 삭제 대상 행을 잠가 읽는다 (트랜잭션 안에서)
export async function lockPost(tx: Tx, id: number) {
  const [row] = await tx.select({ id: posts.id, deletedAt: posts.deletedAt }).from(posts).where(eq(posts.id, id)).limit(1).for("update");
  return row ?? null;
}

export async function lockComment(tx: Tx, id: number) {
  const [row] = await tx.select({ id: comments.id, deletedAt: comments.deletedAt }).from(comments).where(eq(comments.id, id)).limit(1).for("update");
  return row ?? null;
}

export async function softDeletePost(tx: Tx, id: number): Promise<void> {
  await tx.update(posts).set({ deletedAt: sql`CURRENT_TIMESTAMP` }).where(eq(posts.id, id));
}

export async function softDeleteComment(tx: Tx, id: number): Promise<void> {
  await tx.update(comments).set({ deletedAt: sql`CURRENT_TIMESTAMP` }).where(eq(comments.id, id));
}
