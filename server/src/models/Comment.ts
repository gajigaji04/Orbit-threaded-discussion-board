import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { comments, posts } from "../db/schema";
import type { Pagination } from "../schemas/pagination";
import type { Exec } from "./User";

// DB 행 (deletedAt 포함). 응답으로는 toResponse를 거친다.
export type CommentRow = {
  id: number;
  postId: number;
  content: string;
  createdAt: string;
  deletedAt: string | null;
  userId: number | null;
  parentId: number | null;
};

// 응답: 정상 댓글은 기존 계약 필드에 parentId를 더하고, 삭제된 댓글은 content를 null로 두고 isDeleted를 추가 (docs/13 D3, 4C-3)
export type Comment =
  | { id: number; postId: number; parentId: number | null; content: string; createdAt: string }
  | { id: number; postId: number; parentId: number | null; content: null; createdAt: string; isDeleted: true };

const columns = {
  id: comments.id,
  postId: comments.postId,
  content: comments.content,
  createdAt: comments.createdAt,
  deletedAt: comments.deletedAt,
  userId: comments.userId,
  parentId: comments.parentId,
};

export function toResponse(row: CommentRow): Comment {
  if (row.deletedAt === null) {
    return { id: row.id, postId: row.postId, parentId: row.parentId, content: row.content, createdAt: row.createdAt };
  }
  return { id: row.id, postId: row.postId, parentId: row.parentId, content: null, createdAt: row.createdAt, isDeleted: true };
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

// 댓글 작성 전용 잠금 조회 (docs/10 2-9-8절의 잠금 순서: 글 → 부모 댓글).
// 같은 트랜잭션 안에서 FOR UPDATE로 읽어, 동시에 진행되는 글·댓글 삭제가 끝날 때까지 기다린다.
// 글 행을 잠그면 댓글 작성은 글 삭제와 직렬화되고, 부모 댓글 행을 잠그면 부모 삭제와 직렬화된다.
export async function lockPostRow(exec: Exec, id: number | string): Promise<{ id: number; deletedAt: string | null } | null> {
  const rows = await exec
    .select({ id: posts.id, deletedAt: posts.deletedAt })
    .from(posts)
    .where(eq(posts.id, id as number))
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

export async function lockRow(exec: Exec, id: number): Promise<CommentRow | null> {
  const rows = await exec.select(columns).from(comments).where(eq(comments.id, id)).for("update").limit(1);
  return rows[0] ?? null;
}

// 댓글 INSERT. exec에 트랜잭션을 넘기면 같은 트랜잭션에서 INSERT와 다시 읽기를 한다.
export async function create(
  { postId, content, userId, parentId }: { postId: number; content: string; userId: number; parentId: number | null },
  exec: Exec = db,
): Promise<CommentRow | null> {
  const result = await exec.insert(comments).values({ postId, content, userId, parentId });
  const rows = await exec.select(columns).from(comments).where(eq(comments.id, result[0].insertId)).limit(1);
  return rows[0] ?? null;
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
