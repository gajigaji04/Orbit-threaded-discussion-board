// 글·댓글 응답의 작성자 필드 (docs/10 3-9절 확정 2026-12-05).
// - 활성·정지 회원: author = { id, username, nickname }, authorStatus = "ACTIVE" (정지는 공개하지 않는다)
// - 탈퇴 회원: author = null, authorStatus = "WITHDRAWN" (표시 문구 "탈퇴한 회원"은 클라이언트가 처리)
// - 작성자 연결이 없는 이전 데이터: author = null, authorStatus = "NONE"
import * as User from "../models/User";

export type AuthorStatus = "ACTIVE" | "WITHDRAWN" | "NONE";
export type AuthorFields = {
  author: { id: number; username: string; nickname: string } | null;
  authorStatus: AuthorStatus;
};

// 목록 한 페이지의 작성자를 한 번에 읽어 응답 항목에 붙인다
export async function withAuthors<T, R extends { userId: number | null }>(
  rows: R[],
  toResponse: (row: R) => T,
): Promise<(T & AuthorFields)[]> {
  const ids = [...new Set(rows.map((r) => r.userId).filter((id): id is number => id !== null))];
  const found = await User.findAuthorRows(ids);
  const byId = new Map(found.map((a) => [a.id, a]));
  return rows.map((row) => ({ ...toResponse(row), ...authorFieldsOf(row.userId, byId) }));
}

// 단건 응답용 (목록과 같은 규칙)
export async function withAuthor<T, R extends { userId: number | null }>(row: R, toResponse: (row: R) => T): Promise<T & AuthorFields> {
  const [out] = await withAuthors([row], toResponse);
  return out;
}

function authorFieldsOf(userId: number | null, byId: Map<number, User.AuthorRow>): AuthorFields {
  if (userId === null) return { author: null, authorStatus: "NONE" };
  const a = byId.get(userId);
  // 작성자 행이 없으면 탈퇴 처리된 것으로 본다 (정상 경로에서는 행을 지우지 않는다)
  if (!a || a.status === "WITHDRAWN" || a.username === null) return { author: null, authorStatus: "WITHDRAWN" };
  return {
    author: { id: a.id, username: a.username, nickname: a.nickname ?? a.username },
    authorStatus: "ACTIVE",
  };
}
