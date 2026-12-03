import { asc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { comments } from "../db/schema";

// 응답 필드 (기존 API 계약): id, postId, content, createdAt
const columns = {
  id: comments.id,
  postId: comments.postId,
  content: comments.content,
  createdAt: comments.createdAt,
};

export type Comment = {
  id: number;
  postId: number;
  content: string;
  createdAt: string;
};

// postId를 넘기면 해당 게시글의 댓글만 조회
export async function findAll(postId?: unknown): Promise<Comment[]> {
  if (postId) {
    return db
      .select(columns)
      .from(comments)
      .where(eq(comments.postId, postId as number))
      .orderBy(asc(comments.id));
  }
  return db.select(columns).from(comments).orderBy(asc(comments.id));
}

export async function findById(id: number | string): Promise<Comment | null> {
  const rows = await db.select(columns).from(comments).where(eq(comments.id, id as number)).limit(1);
  return rows[0] ?? null;
}

export async function create({ postId, content }: { postId: number | string; content: string }): Promise<Comment | null> {
  const result = await db.insert(comments).values({ postId: postId as number, content });
  return findById(result[0].insertId);
}

export async function update(id: number | string, { content }: { content: string }): Promise<Comment | null> {
  const result = await db.update(comments).set({ content }).where(eq(comments.id, id as number));
  return result[0].affectedRows ? findById(id) : null;
}

export async function remove(id: number | string): Promise<boolean> {
  const result = await db.delete(comments).where(eq(comments.id, id as number));
  return result[0].affectedRows > 0;
}
