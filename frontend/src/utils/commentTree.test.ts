import { buildCommentTree } from "./commentTree";
import { authorName } from "./authorLabel";
import type { Comment } from "../types";

const c = (id: number, parentId: number | null = null, extra: Partial<Comment> = {}): Comment => ({
  id,
  postId: 1,
  parentId,
  content: `c${id}`,
  createdAt: "2026-12-05 10:00:00",
  ...extra,
});

describe("buildCommentTree", () => {
  test("원댓글 아래에 대댓글을 묶는다", () => {
    const threads = buildCommentTree([c(1), c(2, 1), c(3), c(4, 1)]);
    expect(threads.map((t) => t.comment.id)).toEqual([1, 3]);
    expect(threads[0].replies.map((r) => r.id)).toEqual([2, 4]);
    expect(threads[1].replies).toEqual([]);
    expect(threads.every((t) => !t.orphan)).toBe(true);
  });

  test("부모가 같은 페이지에 없는 대댓글은 orphan으로 표시한다", () => {
    const threads = buildCommentTree([c(5, 99)]);
    expect(threads).toHaveLength(1);
    expect(threads[0].orphan).toBe(true);
    expect(threads[0].comment.id).toBe(5);
  });

  test("삭제된 원댓글도 자리를 유지해 대댓글을 붙인다", () => {
    const threads = buildCommentTree([c(1, null, { content: null, isDeleted: true }), c(2, 1)]);
    expect(threads[0].comment.isDeleted).toBe(true);
    expect(threads[0].replies.map((r) => r.id)).toEqual([2]);
  });
});

describe("authorName", () => {
  test("회원 닉네임을 쓰고, 탈퇴와 이전 글은 구분해 표시한다", () => {
    expect(authorName({ author: { id: 1, username: "a", nickname: "닉" }, authorStatus: "ACTIVE" })).toBe("닉");
    expect(authorName({ author: null, authorStatus: "WITHDRAWN" })).toBe("탈퇴한 회원");
    expect(authorName({ author: null, authorStatus: "NONE" })).toBe("작성자 정보 없음");
    expect(authorName({})).toBe("작성자 정보 없음");
  });
});
