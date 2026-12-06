// 좋아요 저장소 (docs/10 좋아요 정책, 2026-12-05 승인). 추가는 기본키 중복을 무시해, 같은 요청을 여러 번 보내도 한 행만 남긴다.
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/client";
import { postLikes } from "../db/schema";
import type { Exec } from "./User";

export async function add(postId: number, userId: number, exec: Exec = db): Promise<void> {
  // 기본키가 같은 행이 있으면 아무 일도 하지 않는다 (no-op 대입)
  await exec
    .insert(postLikes)
    .values({ postId, userId })
    .onDuplicateKeyUpdate({ set: { userId: sql`${postLikes.userId}` } });
}

export async function remove(postId: number, userId: number, exec: Exec = db): Promise<void> {
  await exec.delete(postLikes).where(and(eq(postLikes.postId, postId), eq(postLikes.userId, userId)));
}

export async function countOf(postId: number, exec: Exec = db): Promise<number> {
  const [row] = await exec.select({ n: count() }).from(postLikes).where(eq(postLikes.postId, postId));
  return Number(row.n);
}

// 목록용 일괄 집계 (글마다 따로 세지 않는다). 좋아요가 없는 글은 Map에 없다
export async function countsByPostIds(postIds: number[]): Promise<Map<number, number>> {
  if (postIds.length === 0) return new Map();
  const rows = await db
    .select({ postId: postLikes.postId, n: count() })
    .from(postLikes)
    .where(inArray(postLikes.postId, postIds))
    .groupBy(postLikes.postId);
  return new Map(rows.map((r) => [r.postId, Number(r.n)]));
}

// 로그인 회원이 누른 글 번호 집합 (likedByMe 표시용)
export async function likedPostIds(postIds: number[], userId: number): Promise<Set<number>> {
  if (postIds.length === 0) return new Set();
  const rows = await db
    .select({ postId: postLikes.postId })
    .from(postLikes)
    .where(and(eq(postLikes.userId, userId), inArray(postLikes.postId, postIds)));
  return new Set(rows.map((r) => r.postId));
}
