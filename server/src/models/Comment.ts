import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { comments } from "../db/schema";
import type { Pagination } from "../schemas/pagination";

// DB 행 (deletedAt 포함). 응답으로는 toResponse를 거친다.
export type CommentRow = {
  id: number;
  postId: number;
  content: string;
  createdAt: string;
  deletedAt: string | null;
  userId: number | null;
};

// 응답: 정상 댓글은 기존 계약 필드만, 삭제된 댓글은 content를 null로 두고 isDeleted를 추가 (docs/13 D3)
export type Comment =
  | { id: number; postId: number; content: string; createdAt: string }
  | { id: number; postId: number; content: null; createdAt: string; isDeleted: true };

const columns = {
  id: comments.id,
  postId: comments.postId,
  content: comments.content,
  createdAt: comments.createdAt,
  deletedAt: comments.deletedAt,
  userId: comments.userId,
};

export function toResponse(row: CommentRow): Comment {
  if (row.deletedAt === null) {
    return { id: row.id, postId: row.postId, content: row.content, createdAt: row.createdAt };
  }
  return { id: row.id, postId: row.postId, content: null, createdAt: row.createdAt, isDeleted: true };
}

// postId를 넘기면 해당 게시글의 댓글만 조회. 삭제된 댓글도 포함한다 (삭제 상태로 표시)
export async function findPage(
  { postId, limit, offset }: Pagination & { postId?: unknown },
): Promise<CommentRow[]> {
  return db
    .select(columns)
    .from(comments)
    .where(postId ? eq(comments.postId, postId as number) : undefined)
    .orderBy(asc(comments.id))
    .limit(limit)
    .offset(offset);
}

export async function countAll(postId?: unknown): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(comments)
    .where(postId ? eq(comments.postId, postId as number) : undefined);
  return Number(row.n);
}

export async function findRow(id: number | string): Promise<CommentRow | null> {
  const rows = await db.select(columns).from(comments).where(eq(comments.id, id as number)).limit(1);
  return rows[0] ?? null;
}

export async function create({ postId, content, userId }: { postId: number | string; content: string; userId: number }): Promise<CommentRow | null> {
  const result = await db.insert(comments).values({ postId: postId as number, content, userId });
  return findRow(result[0].insertId);
}

// 삭제되지 않은 댓글만 수정
export async function update(id: number | string, { content }: { content: string }): Promise<boolean> {
  const result = await db
    .update(comments)
    .set({ content })
    .where(and(eq(comments.id, id as number), isNull(comments.deletedAt)));
  return result[0].affectedRows > 0;
}

// 소프트 삭제: deleted_at만 채운다
export async function softRemove(id: number | string): Promise<boolean> {
  const result = await db
    .update(comments)
    .set({ deletedAt: sql`CURRENT_TIMESTAMP` })
    .where(and(eq(comments.id, id as number), isNull(comments.deletedAt)));
  return result[0].affectedRows > 0;
}
