import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { comments, posts } from "../db/schema";
import type { Pagination } from "../schemas/pagination";
import type { Exec } from "./User";

// DB 행 (deletedAt 포함). 응답으로는 toResponse를 거친다.
// isGuest: 비회원 댓글 여부 (비밀번호 해시가 있는 댓글). 해시 자체는 행에 싣지 않는다 (docs/10 3-11절).
export type CommentRow = {
  id: number;
  postId: number;
  content: string;
  createdAt: string;
  deletedAt: string | null;
  userId: number | null;
  parentId: number | null;
  guestNickname: string | null;
  // 부분 IP (예: 203.0.*.*). 비회원 댓글에만 있으며 공개 응답에 실린다 (2026-12-17 확정)
  guestIpMasked: string | null;
  isGuest: boolean;
};

// 비회원 댓글 작성 시 모델에 넘기는 값. 해시와 IP 값은 서비스가 계산해 넘긴다 (원본 IP는 넘기지 않는다)
export type GuestCommentValues = {
  nickname: string;
  passwordHash: string;
  ipHmac: string;
  ipMasked: string | null;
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
  guestNickname: comments.guestNickname,
  guestIpMasked: comments.guestIpMasked,
  // 해시 값 대신 여부만 읽는다
  isGuest: sql<number>`(${comments.guestPasswordHash} IS NOT NULL)`,
};

type RawRow = Omit<CommentRow, "isGuest"> & { isGuest: number | boolean };

function toCommentRow(r: RawRow): CommentRow {
  return { ...r, isGuest: Number(r.isGuest) > 0 };
}

export function toResponse(row: CommentRow): Comment {
  if (row.deletedAt === null) {
    return { id: row.id, postId: row.postId, parentId: row.parentId, content: row.content, createdAt: row.createdAt };
  }
  return {
    id: row.id,
    postId: row.postId,
    parentId: row.parentId,
    content: null,
    createdAt: row.createdAt,
    isDeleted: true,
  };
}

// postId를 넘기면 해당 게시글의 댓글만 조회. 삭제된 댓글도 포함한다 (삭제 상태로 표시)
export async function findPage({ postId, limit, offset }: Pagination & { postId?: unknown }): Promise<CommentRow[]> {
  const rows = await db
    .select(columns)
    .from(comments)
    .where(postId ? eq(comments.postId, postId as number) : undefined)
    .orderBy(asc(comments.id))
    .limit(limit)
    .offset(offset);
  return rows.map(toCommentRow);
}

export async function countAll(postId?: unknown): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(comments)
    .where(postId ? eq(comments.postId, postId as number) : undefined);
  return Number(row.n);
}

export async function findRow(id: number | string): Promise<CommentRow | null> {
  const rows = await db
    .select(columns)
    .from(comments)
    .where(eq(comments.id, id as number))
    .limit(1);
  return rows[0] ? toCommentRow(rows[0]) : null;
}

// 비회원 댓글의 비밀번호 해시 (수정·삭제 판정 전용). 삭제된 댓글은 NULL이다
export async function findGuestPasswordHash(id: number | string): Promise<string | null> {
  const rows = await db
    .select({ hash: comments.guestPasswordHash })
    .from(comments)
    .where(eq(comments.id, id as number))
    .limit(1);
  return rows[0]?.hash ?? null;
}

// 댓글 작성 전용 잠금 조회 (docs/10 2-9-8절의 잠금 순서: 글 → 부모 댓글).
// 같은 트랜잭션 안에서 FOR UPDATE로 읽어, 동시에 진행되는 글·댓글 삭제가 끝날 때까지 기다린다.
// 글 행을 잠그면 댓글 작성은 글 삭제와 직렬화되고, 부모 댓글 행을 잠그면 부모 삭제와 직렬화된다.
export async function lockPostRow(
  exec: Exec,
  id: number | string,
): Promise<{ id: number; deletedAt: string | null; userId: number | null } | null> {
  const rows = await exec
    .select({ id: posts.id, deletedAt: posts.deletedAt, userId: posts.userId })
    .from(posts)
    .where(eq(posts.id, id as number))
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

export async function lockRow(exec: Exec, id: number): Promise<CommentRow | null> {
  const rows = await exec.select(columns).from(comments).where(eq(comments.id, id)).for("update").limit(1);
  return rows[0] ? toCommentRow(rows[0]) : null;
}

// 댓글 INSERT. 회원 댓글이면 userId, 비회원 댓글이면 guest 값을 넘긴다. exec에 트랜잭션을 넘기면 같은 트랜잭션에서 INSERT와 다시 읽기를 한다.
export async function create(
  {
    postId,
    content,
    userId,
    parentId,
    guest,
  }: {
    postId: number;
    content: string;
    userId: number | null;
    parentId: number | null;
    guest: GuestCommentValues | null;
  },
  exec: Exec = db,
): Promise<CommentRow | null> {
  const result = await exec.insert(comments).values({
    postId,
    content,
    userId,
    parentId,
    guestNickname: guest?.nickname ?? null,
    guestPasswordHash: guest?.passwordHash ?? null,
    guestIpHmac: guest?.ipHmac ?? null,
    guestIpMasked: guest?.ipMasked ?? null,
  });
  const rows = await exec.select(columns).from(comments).where(eq(comments.id, result[0].insertId)).limit(1);
  return rows[0] ? toCommentRow(rows[0]) : null;
}

// 삭제되지 않은 댓글만 수정
export async function update(id: number | string, { content }: { content: string }): Promise<boolean> {
  const result = await db
    .update(comments)
    .set({ content })
    .where(and(eq(comments.id, id as number), isNull(comments.deletedAt)));
  return result[0].affectedRows > 0;
}

// 소프트 삭제: deleted_at을 채우고, 비회원 댓글이면 비밀번호 해시와 IP 값(HMAC, 부분 IP)을 지운다. 닉네임은 남긴다 (docs/10 3-11절)
export async function softRemove(id: number | string): Promise<boolean> {
  const result = await db
    .update(comments)
    .set({
      deletedAt: sql`CURRENT_TIMESTAMP`,
      guestPasswordHash: null,
      guestIpHmac: null,
      guestIpMasked: null,
    })
    .where(and(eq(comments.id, id as number), isNull(comments.deletedAt)));
  return result[0].affectedRows > 0;
}
