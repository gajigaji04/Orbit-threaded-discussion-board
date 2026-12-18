// 글·댓글 응답의 작성자 필드 (docs/10 3-9절 확정 2026-12-05, 3-10절 비회원 글쓰기 2026-12-05).
// - 활성·정지 회원: author = { id, username, nickname }, authorStatus = "ACTIVE" (정지는 공개하지 않는다)
// - 탈퇴 회원: author = null, authorStatus = "WITHDRAWN" (표시 문구 "탈퇴한 회원"은 클라이언트가 처리)
// - 작성자 연결이 없는 이전 데이터: author = null, authorStatus = "NONE"
// - 비회원 글·댓글: author = null, authorStatus = "GUEST", guestNickname = 입력한 닉네임 (비우면 "ㅇㅇ"),
//   부분 IP는 공개 응답에 넣지 않는다 (2026-12-18 정책 변경, docs/10 3-12절). 관리자 응답에서만 본다
// - 삭제된 비회원 글·댓글: author = null, authorStatus = "GUEST_DELETED", 닉네임을 싣지 않는다 (docs/10 3-14절, 2026-12-18)
import * as User from "../models/User";

// 비회원 닉네임 기본값 (2026-12-17 확정). 닉네임을 비우면 서버가 이 값으로 저장한다
export const GUEST_DEFAULT_NICKNAME = "ㅇㅇ";

export type AuthorStatus = "ACTIVE" | "WITHDRAWN" | "NONE" | "GUEST" | "GUEST_DELETED";
export type AuthorFields = {
  author: { id: number; username: string; nickname: string } | null;
  authorStatus: AuthorStatus;
  // 비회원 글·댓글에만 있다 (회원 글과 댓글 응답에는 키가 없다)
  guestNickname?: string | null;
};

// 비회원 글·댓글인지 판정하는 함수. 비회원이면 닉네임과 삭제 여부를, 아니면 null을 돌려준다
export type GuestOf<R> = (row: R) => GuestInfo | null;
type GuestInfo = { nickname: string | null; deleted: boolean };

// 비회원 작성 판별 (docs/10 3-14절): guest_nickname IS NOT NULL AND user_id IS NULL.
// 삭제 전 글은 비밀번호 해시(isGuest)로도 안다. 해시가 지워진 삭제 글은 닉네임으로만 판별하며,
// 닉네임도 없는 기존 행은 비회원으로 추정하지 않는다 ("작성자 정보 없음")
export function guestInfoOf(row: {
  userId: number | null;
  guestNickname: string | null;
  isGuest: boolean;
  deletedAt: string | null;
}): GuestInfo | null {
  if (row.userId !== null) return null;
  if (row.guestNickname === null && !row.isGuest) return null;
  return { nickname: row.guestNickname, deleted: row.deletedAt !== null };
}

// 목록 한 페이지의 작성자를 한 번에 읽어 응답 항목에 붙인다
export async function withAuthors<T, R extends { userId: number | null }>(
  rows: R[],
  toResponse: (row: R) => T,
  guestOf?: GuestOf<R>,
): Promise<(T & AuthorFields)[]> {
  const ids = [...new Set(rows.map((r) => r.userId).filter((id): id is number => id !== null))];
  const found = await User.findAuthorRows(ids);
  const byId = new Map(found.map((a) => [a.id, a]));
  return rows.map((row) => ({ ...toResponse(row), ...authorFieldsOf(row.userId, byId, guestOf?.(row) ?? null) }));
}

// 단건 응답용 (목록과 같은 규칙)
export async function withAuthor<T, R extends { userId: number | null }>(
  row: R,
  toResponse: (row: R) => T,
  guestOf?: GuestOf<R>,
): Promise<T & AuthorFields> {
  const [out] = await withAuthors([row], toResponse, guestOf);
  return out;
}

function authorFieldsOf(
  userId: number | null,
  byId: Map<number, User.AuthorRow>,
  guest: GuestInfo | null,
): AuthorFields {
  if (userId === null) {
    if (guest?.deleted) return { author: null, authorStatus: "GUEST_DELETED" };
    if (guest) {
      return {
        author: null,
        authorStatus: "GUEST",
        guestNickname: guest.nickname || GUEST_DEFAULT_NICKNAME,
      };
    }
    return { author: null, authorStatus: "NONE" };
  }
  const a = byId.get(userId);
  // 작성자 행이 없으면 탈퇴 처리된 것으로 본다 (정상 경로에서는 행을 지우지 않는다)
  if (!a || a.status === "WITHDRAWN" || a.username === null) return { author: null, authorStatus: "WITHDRAWN" };
  return {
    author: { id: a.id, username: a.username, nickname: a.nickname ?? a.username },
    authorStatus: "ACTIVE",
  };
}
