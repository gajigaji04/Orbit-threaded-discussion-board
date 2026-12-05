// 글·댓글의 작성자 표시명.
// - 회원: 닉네임
// - 탈퇴 회원: "탈퇴한 회원"
// - 작성자 연결이 없는 기존 글(NONE): "작성자 정보 없음". 비회원 글쓰기는 아직 없으므로 "비회원"을 쓰지 않는다.
//   (비회원 글쓰기 구현 시 GUEST 값을 추가하고 그때 "비회원" 표시를 붙인다.)
import type { AuthorStatus, PostAuthor } from "../types";

export interface AuthorFields {
  author?: PostAuthor | null;
  authorStatus?: AuthorStatus;
}

export function authorName({ author, authorStatus }: AuthorFields): string {
  if (author) return author.nickname;
  if (authorStatus === "WITHDRAWN") return "탈퇴한 회원";
  return "작성자 정보 없음";
}
