// 글·댓글의 작성자 표시명.
// - 회원: 닉네임
// - 탈퇴 회원: "탈퇴한 회원"
// - 비회원 글·댓글(GUEST): 닉네임만 표시한다. 닉네임을 비웠으면 "ㅇㅇ". 부분 IP는 공개 화면에 보이지 않는다 (2026-12-18 정책 변경)
// - 삭제된 비회원 글·댓글(GUEST_DELETED): "삭제된 비회원 글" (닉네임은 보이지 않는다, docs/10 3-14절)
// - 작성자 연결이 없는 기존 글(NONE): "작성자 정보 없음"
import type { AuthorStatus, PostAuthor } from "../types";

// 비회원 닉네임 기본값 (서버 GUEST_DEFAULT_NICKNAME과 같다)
export const GUEST_DEFAULT_NICKNAME = "ㅇㅇ";

export interface AuthorFields {
  author?: PostAuthor | null;
  authorStatus?: AuthorStatus;
  guestNickname?: string | null;
}

export function authorName({ author, authorStatus, guestNickname }: AuthorFields): string {
  if (author) return author.nickname;
  if (authorStatus === "WITHDRAWN") return "탈퇴한 회원";
  if (authorStatus === "GUEST_DELETED") return "삭제된 비회원 글";
  if (authorStatus === "GUEST") {
    return guestNickname || GUEST_DEFAULT_NICKNAME;
  }
  return "작성자 정보 없음";
}
