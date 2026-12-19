// 보관 기간이 지난 데이터 정리 (Q2 확정 2026-12-19, docs/10 6-1절). 실행은 scripts/db-purge.ts에서만 한다.
// 대상 (모두 DB 시각 기준, CONTENT_RETENTION_DAYS = 30일):
// - 게시글: 삭제 후 30일이 지난 글을 물리 삭제. FK CASCADE로 그 글의 댓글·좋아요·알림도 함께 지워진다.
// - 댓글: 삭제 후 30일이 지난 댓글을 물리 삭제. 단, 아직 남는 답글이 있는 부모 댓글은 행을 지우면
//   fk_comments_parent CASCADE로 살아 있는 답글까지 지워지므로, 행은 남기고 본문만 비운다 (content = '').
//   공개 응답은 삭제된 댓글의 content를 원래 null로 주므로 계약은 바뀌지 않는다.
// - 세션: 만료 후 30일이 지난 행.
// - 알림: 읽은 지 30일이 지난 행 (읽지 않은 알림은 남긴다).
// 지우지 않는 것: admin_action_logs (INSERT·SELECT만, Q5), reports (target_id에 FK 없음, 기록 보존),
// identifier_blocks (재가입 차단, Q2 범위 밖으로 결정 2026-12-19), 회원 행.
import { and, isNotNull, lt, sql } from "drizzle-orm";
import { CONTENT_RETENTION_DAYS } from "../config/retention";
import { db } from "../db/client";
import { comments, notifications, posts, sessions } from "../db/schema";

export type PurgeCounts = {
  posts: number;
  comments: number;
  commentsBlanked: number;
  sessions: number;
  notifications: number;
};

const cutoff = () => sql`NOW() - INTERVAL ${CONTENT_RETENTION_DAYS} DAY`;

// 대상 댓글에 "남는" 답글이 있는지: 삭제되지 않았거나, 삭제된 지 30일이 안 된 답글
const hasRemainingReply = sql`EXISTS (
  SELECT 1 FROM comments AS child
  WHERE child.parent_id = ${comments.id}
    AND (child.deleted_at IS NULL OR child.deleted_at >= ${cutoff()})
)`;

const expiredPost = and(isNotNull(posts.deletedAt), lt(posts.deletedAt, cutoff()));
const expiredComment = and(isNotNull(comments.deletedAt), lt(comments.deletedAt, cutoff()));
const expiredSession = lt(sessions.expiresAt, cutoff());
const oldReadNotification = and(isNotNull(notifications.readAt), lt(notifications.readAt, cutoff()));

const affected = (r: unknown): number => {
  const header = Array.isArray(r) ? r[0] : r;
  return Number((header as { affectedRows?: number }).affectedRows ?? 0);
};

async function countWhere(query: Promise<{ n: number }[]>): Promise<number> {
  const [row] = await query;
  return Number(row?.n ?? 0);
}

// 지울 건수만 센다 (dry-run). 게시글 CASCADE로 함께 지워질 댓글은 comments에 넣지 않는다
export async function countPurgeable(): Promise<PurgeCounts> {
  const n = sql<number>`COUNT(*)`;
  const onLivePost = sql`${comments.postId} NOT IN (SELECT id FROM posts WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff()})`;
  const [p, c, blank, s, no] = await Promise.all([
    countWhere(db.select({ n }).from(posts).where(expiredPost)),
    countWhere(
      db
        .select({ n })
        .from(comments)
        .where(and(expiredComment, onLivePost, sql`NOT ${hasRemainingReply}`)),
    ),
    countWhere(
      db
        .select({ n })
        .from(comments)
        .where(and(expiredComment, onLivePost, hasRemainingReply, sql`${comments.content} <> ''`)),
    ),
    countWhere(db.select({ n }).from(sessions).where(expiredSession)),
    countWhere(db.select({ n }).from(notifications).where(oldReadNotification)),
  ]);
  return { posts: p, comments: c, commentsBlanked: blank, sessions: s, notifications: no };
}

// 실제 정리. 한 트랜잭션에서 순서대로 실행한다
export async function purgeExpired(): Promise<PurgeCounts> {
  return db.transaction(async (tx) => {
    const p = affected(await tx.delete(posts).where(expiredPost));
    // 답글부터 지운 뒤 (남는 답글 없는) 부모를 지운다. MySQL은 같은 테이블 서브쿼리 DELETE를 막으므로 id를 먼저 읽는다
    const leafIds = (
      await tx
        .select({ id: comments.id })
        .from(comments)
        .where(and(expiredComment, sql`NOT ${hasRemainingReply}`))
    ).map((r) => r.id);
    let c = 0;
    for (let i = 0; i < leafIds.length; i += 500) {
      const chunk = leafIds.slice(i, i + 500);
      c += affected(await tx.delete(comments).where(sql`${comments.id} IN (${sql.join(chunk, sql`, `)})`));
    }
    const blankIds = (
      await tx
        .select({ id: comments.id })
        .from(comments)
        .where(and(expiredComment, sql`${comments.content} <> ''`))
    ).map((r) => r.id);
    let blank = 0;
    for (let i = 0; i < blankIds.length; i += 500) {
      const chunk = blankIds.slice(i, i + 500);
      blank += affected(
        await tx
          .update(comments)
          .set({ content: "" })
          .where(sql`${comments.id} IN (${sql.join(chunk, sql`, `)})`),
      );
    }
    const s = affected(await tx.delete(sessions).where(expiredSession));
    const no = affected(await tx.delete(notifications).where(oldReadNotification));
    return { posts: p, comments: c, commentsBlanked: blank, sessions: s, notifications: no };
  });
}
