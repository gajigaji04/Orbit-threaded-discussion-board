import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { posts } from "../db/schema";
import type { Pagination } from "../schemas/pagination";

// DB 행 (deletedAt 포함). 응답으로는 toResponse를 거친다.
// isGuest: 비회원 글 여부 (비밀번호 해시가 있는 글). 해시 자체는 행에 싣지 않는다.
export type PostRow = {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  userId: number | null;
  guestNickname: string | null;
  // 부분 IP (관리자 전용). 공개 응답(toResponse)에는 넣지 않는다
  guestIpMasked: string | null;
  isGuest: boolean;
};

// 응답: 정상 글은 기존 계약 필드만, 삭제된 글은 본문을 null로 두고 isDeleted, deletedAt을 추가 (docs/13 2-2절)
export type Post =
  | { id: number; title: string; content: string; createdAt: string; updatedAt: string }
  | { id: number; title: null; content: null; createdAt: string; updatedAt: string; isDeleted: true; deletedAt: string };

const columns = {
  id: posts.id,
  title: posts.title,
  content: posts.content,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
  deletedAt: posts.deletedAt,
  userId: posts.userId,
  guestNickname: posts.guestNickname,
  guestIpMasked: posts.guestIpMasked,
  // 해시 값 대신 여부만 읽는다
  isGuest: sql<number>`(${posts.guestPasswordHash} IS NOT NULL)`,
};

type RawRow = Omit<PostRow, "isGuest"> & { isGuest: number | boolean };

function toPostRow(r: RawRow): PostRow {
  return { ...r, isGuest: Number(r.isGuest) > 0 };
}

export function toResponse(row: PostRow): Post {
  const base = { id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt };
  if (row.deletedAt === null) {
    return { ...base, title: row.title, content: row.content };
  }
  return { ...base, title: null, content: null, isDeleted: true, deletedAt: row.deletedAt };
}

// 삭제되지 않은 글만 최신순으로 한 페이지 조회. authorId가 있으면 그 회원이 쓴 글만 (프로필의 최근 글, docs/10 4-4절)
export async function findPage({ limit, offset }: Pagination, authorId?: number): Promise<PostRow[]> {
  const rows = await db
    .select(columns)
    .from(posts)
    .where(activeCondition(authorId))
    .orderBy(desc(posts.id))
    .limit(limit)
    .offset(offset);
  return rows.map(toPostRow);
}

// 삭제되지 않은 글의 전체 건수 (X-Total-Count)
export async function countActive(authorId?: number): Promise<number> {
  const [row] = await db.select({ n: count() }).from(posts).where(activeCondition(authorId));
  return Number(row.n);
}

function activeCondition(authorId?: number) {
  return authorId === undefined
    ? isNull(posts.deletedAt)
    : and(isNull(posts.deletedAt), eq(posts.userId, authorId));
}

// 삭제 여부와 관계없이 한 건 조회 (없으면 null)
export async function findRow(id: number | string): Promise<PostRow | null> {
  const rows = await db.select(columns).from(posts).where(eq(posts.id, id as number)).limit(1);
  return rows[0] ? toPostRow(rows[0]) : null;
}

// 비회원 글의 비밀번호 해시 (수정·삭제 판정 전용). 삭제된 글은 NULL이다
export async function findGuestPasswordHash(id: number | string): Promise<string | null> {
  const rows = await db
    .select({ hash: posts.guestPasswordHash })
    .from(posts)
    .where(eq(posts.id, id as number))
    .limit(1);
  return rows[0]?.hash ?? null;
}

// 작성자(userId)는 로그인한 사용자 id. 응답에는 포함하지 않는다 (작성자 노출은 4C에서 정한다)
export async function create({ title, content, userId }: { title: string; content: string; userId: number }): Promise<PostRow | null> {
  const result = await db.insert(posts).values({ title, content, userId });
  return findRow(result[0].insertId);
}

// 비회원 글 작성. 비밀번호 해시와 IP 해시는 서비스가 계산해 넘긴다 (원문은 저장하지 않는다)
export async function createGuest({
  title,
  content,
  guestNickname,
  guestPasswordHash,
  guestIpHmac,
  guestIpMasked,
}: {
  title: string;
  content: string;
  guestNickname: string | null;
  guestPasswordHash: string;
  guestIpHmac: string;
  guestIpMasked: string | null;
}): Promise<PostRow | null> {
  const result = await db
    .insert(posts)
    .values({ title, content, userId: null, guestNickname, guestPasswordHash, guestIpHmac, guestIpMasked });
  return findRow(result[0].insertId);
}

// 삭제되지 않은 글만 수정. 제공하지 않은 필드(null)는 기존 값을 유지한다 (COALESCE, 기존 동작)
export async function update(
  id: number | string,
  { title, content }: { title?: string | null; content?: string | null },
): Promise<boolean> {
  const result = await db
    .update(posts)
    .set({
      title: sql`coalesce(${title ?? null}, ${posts.title})`,
      content: sql`coalesce(${content ?? null}, ${posts.content})`,
    })
    .where(and(eq(posts.id, id as number), isNull(posts.deletedAt)));
  return result[0].affectedRows > 0;
}

// 소프트 삭제: deleted_at을 채우고, 비회원 글이면 비밀번호 해시와 IP 해시·부분 IP를 지운다 (docs/10 3-10절).
// 삭제되지 않은 글에만 적용된다.
export async function softRemove(id: number | string): Promise<boolean> {
  const result = await db
    .update(posts)
    .set({
      deletedAt: sql`CURRENT_TIMESTAMP`,
      guestPasswordHash: null,
      guestIpHmac: null,
      guestIpMasked: null,
    })
    .where(and(eq(posts.id, id as number), isNull(posts.deletedAt)));
  return result[0].affectedRows > 0;
}
