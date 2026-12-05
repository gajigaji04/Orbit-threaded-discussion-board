// 게시글 업무 규칙. 컨트롤러는 HTTP 입출력만 다루고, 상태 검사와 오류 판단은 여기서 한다.
import * as Post from "../models/Post";
import type { Pagination } from "../schemas/pagination";
import { AppError } from "../utils/AppError";
import { Actor, assertCanModify } from "./ownership";
import { withAuthor, withAuthors, type AuthorFields } from "./authorView";
import * as User from "../models/User";

type PostWithAuthor = Post.Post & AuthorFields;

// authorId가 있으면 그 회원의 글만 본다. 탈퇴 회원은 공개 프로필이 없으므로 빈 목록 (프로필 404와 맞춘다)
export async function list(
  page: Pagination,
  filter: { authorId?: number } = {},
): Promise<{ items: PostWithAuthor[]; total: number }> {
  if (filter.authorId !== undefined) {
    const author = await User.findPublicById(filter.authorId);
    if (!author) return { items: [], total: 0 };
  }
  const [rows, total] = await Promise.all([
    Post.findPage(page, filter.authorId),
    Post.countActive(filter.authorId),
  ]);
  return { items: await withAuthors(rows, Post.toResponse), total };
}

export async function getById(id: number | string): Promise<PostWithAuthor> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  return withAuthor(row, Post.toResponse);
}

export async function create(input: { title: string; content: string }, actor: Actor): Promise<PostWithAuthor> {
  const row = await Post.create({ ...input, userId: actor.userId });
  if (!row) throw new AppError(500, "Post creation failed");
  return withAuthor(row, Post.toResponse);
}

// 순서: 없음 404 → 작성자 아님 403 → 삭제된 글 409 POST_DELETED
export async function update(
  id: number | string,
  input: { title?: string | null; content?: string | null },
  actor: Actor,
): Promise<PostWithAuthor> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  assertCanModify(row.userId, actor);
  if (row.deletedAt !== null) throw new AppError(409, "Post is deleted", "POST_DELETED");
  await Post.update(id, input);
  const updated = await Post.findRow(id);
  if (!updated) throw new AppError(404, "Post not found");
  return withAuthor(updated, Post.toResponse);
}

// 소프트 삭제. 이미 삭제된 글은 404 POST_DELETED (docs/13 D8)
export async function remove(id: number | string, actor: Actor): Promise<void> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  assertCanModify(row.userId, actor);
  if (row.deletedAt !== null) throw new AppError(404, "Post already deleted", "POST_DELETED");
  await Post.softRemove(id);
}
