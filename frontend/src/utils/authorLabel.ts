// 글·댓글의 작성자 표시명.
// - 회원: 닉네임
// - 탈퇴 회원: "탈퇴한 회원"
// - 비회원 글·댓글(GUEST): "닉네임 (부분 IP)". 닉네임을 비웠으면 "ㅇㅇ", 부분 IP가 없으면 닉네임만 (2026-12-17 확정)
// - 작성자 연결이 없는 기존 글(NONE): "작성자 정보 없음"
import type { AuthorStatus, PostAuthor } from "../types";

// 비회원 닉네임 기본값 (서버 GUEST_DEFAULT_NICKNAME과 같다)
export const GUEST_DEFAULT_NICKNAME = "ㅇㅇ";

export interface AuthorFields {
  author?: PostAuthor | null;
  authorStatus?: AuthorStatus;
  guestNickname?: string | null;
  guestIpMasked?: string | null;
}

export function authorName({ author, authorStatus, guestNickname, guestIpMasked }: AuthorFields): string {
  if (author) return author.nickname;
  if (authorStatus === "WITHDRAWN") return "탈퇴한 회원";
  if (authorStatus === "GUEST") {
    const nick = guestNickname || GUEST_DEFAULT_NICKNAME;
    return guestIpMasked ? `${nick} (${guestIpMasked})` : nick;
  }
  return "작성자 정보 없음";
}
