// 게시글 업무 규칙. 컨트롤러는 HTTP 입출력만 다루고, 상태 검사와 오류 판단은 여기서 한다.
import bcrypt from "bcryptjs";
import * as Post from "../models/Post";
import type { Pagination } from "../schemas/pagination";
import { AppError } from "../utils/AppError";
import { Actor, assertCanModify } from "./ownership";
import { withAuthor, withAuthors, type AuthorFields, type GuestOf } from "./authorView";
import * as User from "../models/User";

type PostWithAuthor = Post.Post & AuthorFields;

// 비회원 글에만 닉네임을 붙인다 (회원 글은 작성자 정보에서 표시한다)
const guestOf: GuestOf<Post.PostRow> = (row) => (row.isGuest ? { nickname: row.guestNickname } : null);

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
  return { items: await withAuthors(rows, Post.toResponse, guestOf), total };
}

export async function getById(id: number | string): Promise<PostWithAuthor> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  return withAuthor(row, Post.toResponse, guestOf);
}

// 회원 글 작성 (로그인 상태)
export async function create(input: { title: string; content: string }, actor: Actor): Promise<PostWithAuthor> {
  const row = await Post.create({ ...input, userId: actor.userId });
  if (!row) throw new AppError(500, "Post creation failed");
  return withAuthor(row, Post.toResponse, guestOf);
}

// 비회원 글 작성 (docs/10 3-10절). 비밀번호는 bcrypt 해시로만 저장한다.
// IP는 호출자가 계산한 값만 받는다: HMAC(판정·도배 방지용)과 부분 IP(관리자 표시용). 원본 IP는 여기로 오지 않는다.
export async function createGuest(
  input: { title: string; content: string; password: string; nickname?: string | null },
  ip: { hmac: string; masked: string | null },
): Promise<PostWithAuthor> {
  const nickname = input.nickname?.trim() ? input.nickname.trim() : null;
  const guestPasswordHash = await bcrypt.hash(input.password, 10);
  const row = await Post.createGuest({
    title: input.title,
    content: input.content,
    guestNickname: nickname,
    guestPasswordHash,
    guestIpHmac: ip.hmac,
    guestIpMasked: ip.masked,
  });
  if (!row) throw new AppError(500, "Post creation failed");
  return withAuthor(row, Post.toResponse, guestOf);
}

// 수정·삭제 권한 (docs/10 3-10절)
// - 비회원 글: 작성 때의 비밀번호가 맞아야 한다. 로그인 여부와 관계없이 비밀번호로 판정한다.
// - 회원 글과 작성자 없는 기존 글: 기존 규칙 (로그인 필요, 작성자 본인, 기존 글은 관리자)
async function assertChangeAllowed(row: Post.PostRow, actor: Actor | null, password: string | undefined): Promise<void> {
  if (row.isGuest) {
    if (password === undefined || password === "") {
      throw new AppError(400, "password is required", "PASSWORD_REQUIRED");
    }
    const hash = await Post.findGuestPasswordHash(row.id);
    if (!hash || !(await bcrypt.compare(password, hash))) {
      throw new AppError(403, "Invalid password", "INVALID_PASSWORD");
    }
    return;
  }
  if (!actor) throw new AppError(401, "Authentication required", "AUTH_REQUIRED");
  assertCanModify(row.userId, actor);
}

// 순서: 없음 404 → 권한 (비밀번호 또는 작성자) → 삭제된 글 409 POST_DELETED
export async function update(
  id: number | string,
  input: { title?: string | null; content?: string | null },
  actor: Actor | null,
  password?: string,
): Promise<PostWithAuthor> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  await assertChangeAllowed(row, actor, password);
  if (row.deletedAt !== null) throw new AppError(409, "Post is deleted", "POST_DELETED");
  await Post.update(id, input);
  const updated = await Post.findRow(id);
  if (!updated) throw new AppError(404, "Post not found");
  return withAuthor(updated, Post.toResponse, guestOf);
}

// 소프트 삭제. 이미 삭제된 글은 404 POST_DELETED (docs/13 D8). 비회원 글은 해시도 함께 지운다 (Post.softRemove)
export async function remove(id: number | string, actor: Actor | null, password?: string): Promise<void> {
  const row = await Post.findRow(id);
  if (!row) throw new AppError(404, "Post not found");
  await assertChangeAllowed(row, actor, password);
  if (row.deletedAt !== null) throw new AppError(404, "Post already deleted", "POST_DELETED");
  await Post.softRemove(id);
}
