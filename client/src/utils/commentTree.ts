// 댓글 목록을 원댓글과 대댓글 묶음으로 바꾼다. 서버는 대댓글을 깊이 2까지만 허용하므로 한 단계만 묶는다.
// 댓글은 전체를 받아 묶으므로 정상 데이터에서는 orphan이 없다. 부모가 목록에 없는 대댓글만 orphan으로 표시한다.
import type { Comment } from "../types";

export interface CommentThread {
  comment: Comment;
  replies: Comment[];
  // 부모 원댓글이 목록에 없는 답글이면 true (원댓글처럼 보여 주되 답글 버튼은 숨긴다)
  orphan: boolean;
}

export function buildCommentTree(comments: Comment[]): CommentThread[] {
  const ids = new Set(comments.map((c) => c.id));
  const repliesByParent = new Map<number, Comment[]>();
  for (const c of comments) {
    const parent = c.parentId ?? null;
    if (parent !== null && ids.has(parent)) {
      const list = repliesByParent.get(parent) ?? [];
      list.push(c);
      repliesByParent.set(parent, list);
    }
  }
  const threads: CommentThread[] = [];
  for (const c of comments) {
    const parent = c.parentId ?? null;
    if (parent === null) {
      threads.push({ comment: c, replies: repliesByParent.get(c.id) ?? [], orphan: false });
    } else if (!ids.has(parent)) {
      threads.push({ comment: c, replies: [], orphan: true });
    }
  }
  return threads;
}
