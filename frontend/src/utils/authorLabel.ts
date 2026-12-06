// 글·댓글의 작성자 표시명.
// - 회원: 닉네임
// - 탈퇴 회원: "탈퇴한 회원"
// - 비회원 글(GUEST): 닉네임이 있으면 "닉네임 (비회원)", 없으면 "비회원". IP는 표시하지 않는다 (docs/10 3-10절)
// - 작성자 연결이 없는 기존 글(NONE): "작성자 정보 없음"
import type { AuthorStatus, PostAuthor } from "../types";

export interface AuthorFields {
  author?: PostAuthor | null;
  authorStatus?: AuthorStatus;
  guestNickname?: string | null;
}

export function authorName({ author, authorStatus, guestNickname }: AuthorFields): string {
  if (author) return author.nickname;
  if (authorStatus === "WITHDRAWN") return "탈퇴한 회원";
  if (authorStatus === "GUEST") return guestNickname ? `${guestNickname} (비회원)` : "비회원";
  return "작성자 정보 없음";
}
