import { and, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import { escapeLike } from "../utils/likeEscape";
import { db } from "../db/client";
import { posts, postLikes } from "../db/schema";
import type { Exec } from "./User";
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
  | {
      id: number;
      title: null;
      content: null;
      createdAt: string;
      updatedAt: string;
      isDeleted: true;
      deletedAt: string;
    };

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
// 정렬: latest(기본, 최신순) 또는 popular(좋아요 수 내림차순, 같으면 최신순)
export type PostSort = "latest" | "popular";

// 목록 조건: 작성자(선택), 검색어(선택, 제목 또는 본문), 정렬(선택)
// boardId: 게시판별 목록 (2026-12-17). 없으면 모든 게시판의 글
export type PostFilter = { authorId?: number; q?: string; sort?: PostSort; boardId?: number };

export async function findPage({ limit, offset }: Pagination, filter: PostFilter = {}): Promise<PostRow[]> {
  const sort = filter.sort ?? "latest";
  if (sort === "popular") {
    // 글마다 좋아요 수를 한 번에 집계한 뒤 붙인다 (좋아요가 없는 글은 0으로 본다)
    const likeCounts = db
      .select({ postId: postLikes.postId, n: count().as("n") })
      .from(postLikes)
      .groupBy(postLikes.postId)
      .as("like_counts");
    const popular = await db
      .select(columns)
      .from(posts)
      .leftJoin(likeCounts, eq(likeCounts.postId, posts.id))
      .where(activeCondition(filter))
      .orderBy(desc(sql`coalesce(${likeCounts.n}, 0)`), desc(posts.id))
      .limit(limit)
      .offset(offset);
    return popular.map(toPostRow);
  }
  const rows = await db
    .select(columns)
    .from(posts)
    .where(activeCondition(filter))
    .orderBy(desc(posts.id))
    .limit(limit)
    .offset(offset);
  return rows.map(toPostRow);
}

// 삭제되지 않은 글의 전체 건수 (X-Total-Count)
export async function countActive(filter: PostFilter = {}): Promise<number> {
  const [row] = await db.select({ n: count() }).from(posts).where(activeCondition(filter));
  return Number(row.n);
}

// 삭제되지 않은 글 + (작성자) + (검색어). 검색어는 제목 또는 본문에 포함되는 글을 찾는다 (LIKE, % _ \ 는 이스케이프)
function activeCondition(filter: PostFilter) {
  const base = and(
    isNull(posts.deletedAt),
    filter.authorId === undefined ? undefined : eq(posts.userId, filter.authorId),
    filter.boardId === undefined ? undefined : eq(posts.boardId, filter.boardId),
  );
  return filter.q === undefined ? base : and(base, searchCondition(filter.q));
}

// ESCAPE를 명시한다. 패턴 값은 바인딩으로 넘기므로 SQL 문자열을 이어 붙이지 않는다
function searchCondition(term: string) {
  const pattern = `%${escapeLike(term)}%`;
  return or(sql`${posts.title} LIKE ${pattern} ESCAPE '\\\\'`, sql`${posts.content} LIKE ${pattern} ESCAPE '\\\\'`);
}

// 좋아요처럼 글 상태와 맞춰야 하는 쓰기용 잠금 조회 (FOR UPDATE). 같은 트랜잭션 안에서 쓴다
export async function lockRow(
  exec: Exec,
  id: number | string,
): Promise<{ id: number; deletedAt: string | null } | null> {
  const rows = await exec
    .select({ id: posts.id, deletedAt: posts.deletedAt })
    .from(posts)
    .where(eq(posts.id, id as number))
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

// 삭제 여부와 관계없이 한 건 조회 (없으면 null)
export async function findRow(id: number | string): Promise<PostRow | null> {
  const rows = await db
    .select(columns)
    .from(posts)
    .where(eq(posts.id, id as number))
    .limit(1);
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
export async function create({
  title,
  content,
  userId,
  boardId,
}: {
  title: string;
  content: string;
  userId: number;
  boardId?: number;
}): Promise<PostRow | null> {
  // boardId가 없으면 DB 기본값(자유 게시판, 1)을 쓴다
  const result = await db
    .insert(posts)
    .values({ title, content, userId, ...(boardId === undefined ? {} : { boardId }) });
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
  boardId,
}: {
  title: string;
  content: string;
  guestNickname: string | null;
  guestPasswordHash: string;
  guestIpHmac: string;
  guestIpMasked: string | null;
  boardId?: number;
}): Promise<PostRow | null> {
  const result = await db.insert(posts).values({
    title,
    content,
    userId: null,
    guestNickname,
    guestPasswordHash,
    guestIpHmac,
    guestIpMasked,
    ...(boardId === undefined ? {} : { boardId }),
  });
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
