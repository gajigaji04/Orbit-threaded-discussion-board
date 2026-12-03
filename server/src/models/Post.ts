import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { posts } from "../db/schema";

// 응답 필드 (기존 API 계약): id, title, content, createdAt, updatedAt
const columns = {
  id: posts.id,
  title: posts.title,
  content: posts.content,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
};

export type Post = {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export async function findAll(): Promise<Post[]> {
  return db.select(columns).from(posts).orderBy(desc(posts.id));
}

export async function findById(id: number | string): Promise<Post | null> {
  const rows = await db.select(columns).from(posts).where(eq(posts.id, id as number)).limit(1);
  return rows[0] ?? null;
}

export async function create({ title, content }: { title: string; content: string }): Promise<Post | null> {
  const result = await db.insert(posts).values({ title, content });
  return findById(result[0].insertId);
}

// 제공하지 않은 필드(null)는 기존 값을 유지한다 (COALESCE, 기존 동작)
export async function update(
  id: number | string,
  { title, content }: { title?: string | null; content?: string | null },
): Promise<Post | null> {
  const result = await db
    .update(posts)
    .set({
      title: sql`coalesce(${title ?? null}, ${posts.title})`,
      content: sql`coalesce(${content ?? null}, ${posts.content})`,
    })
    .where(eq(posts.id, id as number));
  return result[0].affectedRows ? findById(id) : null;
}

export async function remove(id: number | string): Promise<boolean> {
  const result = await db.delete(posts).where(eq(posts.id, id as number));
  return result[0].affectedRows > 0;
}
