// 관리자 화면의 표시 문구와 시각 형식. 서버 코드 값을 한국어로 바꾸는 곳은 여기 한 곳이다.
import type {
  AccountStatus,
  AdminDeleteLog,
  AdminPost,
  AdminRequestUser,
  RequestStatus,
  RequestType,
  Role,
} from "../types";

export const ROLE_LABEL: Record<Role, string> = { USER: "일반", ADMIN: "관리자" };
export const STATUS_LABEL: Record<AccountStatus, string> = { ACTIVE: "정상", SUSPENDED: "정지", WITHDRAWN: "탈퇴" };
export const REQUEST_TYPE_LABEL: Record<RequestType, string> = { NOMINATION: "지명", RENEWAL: "갱신" };
export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: "대기",
  ACCEPTED: "수락",
  REJECTED: "거절",
  APPROVED: "승인",
  CANCELLED: "취소",
  EXPIRED: "기한 만료",
};

// 감사 로그 행위 코드 (backend/src/services 기준). 모르는 코드는 원문 그대로 보인다.
export const ACTION_LABEL: Record<string, string> = {
  USER_SUSPEND: "회원 정지",
  USER_UNSUSPEND: "정지 해제",
  ADMIN_DEMOTE: "관리자 강등",
  ADMIN_NOMINATE: "관리자 지명",
  ADMIN_NOMINATION_ACCEPT: "지명 수락",
  ADMIN_NOMINATION_REJECT: "지명 거절",
  ADMIN_NOMINATION_CANCEL: "지명 취소",
  ADMIN_NOMINATION_EXPIRE: "지명 기한 만료",
  ADMIN_NOMINATION_INVALIDATE: "지명 무효 처리",
  ADMIN_RENEW_REQUEST: "갱신 요청",
  ADMIN_RENEW_APPROVE: "갱신 승인",
  ADMIN_RENEW_REJECT: "갱신 거절",
  ADMIN_RENEW_CANCEL: "갱신 요청 취소",
  ADMIN_TERM_EXPIRE: "임기 만료",
  ADMIN_CLI_GRANT: "CLI 관리자 복구",
  POST_DELETE: "게시글 삭제",
  COMMENT_DELETE: "댓글 삭제",
};

// 요청 목록의 회원 표시. 아이디가 있으면 아이디, 탈퇴 회원(아이디 NULL)이면 "탈퇴한 회원 (#번호)"
export function memberLabel(member: AdminRequestUser): string {
  return member.username ?? `탈퇴한 회원 (#${member.id})`;
}

export const ACTOR_LABEL: Record<"USER" | "CLI" | "SYSTEM", string> = { USER: "관리자", CLI: "CLI", SYSTEM: "시스템" };

// 서버 DB 시각(YYYY-MM-DD HH:MM:SS)을 분 단위로 줄여 보인다. 시간대 변환은 하지 않는다 (서버 기준 시각 그대로).
// 관리자 글 목록의 작성자 표시 (docs/10 3-14절). 글과 댓글 모두 같은 규칙을 쓴다.
// - 삭제된 비회원 글: "삭제된 비회원 글" (닉네임을 보이지 않는다)
// - 비회원 글: 닉네임(없으면 "비회원")과 부분 IP. IP가 없으면 붙이지 않는다
// - 회원 글: 아이디. 작성자는 있는데 아이디가 없으면 탈퇴 회원이다
// - 작성자 연결도 비회원 표시도 없는 기존 글: "작성자 정보 없음" (비회원으로 추정하지 않는다)
export function postAuthorLabel(
  post: Pick<AdminPost, "authorUsername"> & {
    authorId?: number | null;
    deletedAt?: string | null;
    isGuest?: boolean;
    guestNickname?: string | null;
    guestIpMasked?: string | null;
  },
): string {
  if (post.isGuest) {
    if (post.deletedAt) return "삭제된 비회원 글";
    const name = post.guestNickname ? `${post.guestNickname} (비회원)` : "비회원";
    return post.guestIpMasked ? `${name} · ${post.guestIpMasked}` : name;
  }
  if (post.authorUsername) return post.authorUsername;
  if (post.authorId !== null && post.authorId !== undefined) return "탈퇴한 회원";
  return "작성자 정보 없음";
}

// 삭제된 글·댓글의 삭제 기록 (docs/10 3-15절). 로그가 없으면 삭제자를 추정하지 않고 "삭제 기록 없음"으로 둔다.
// 작성자 본인 삭제는 로그를 남기지 않으므로 이 경우에 해당한다
export function deleteLogLabel(log: AdminDeleteLog | null | undefined): string {
  if (!log) return "삭제 기록 없음";
  const actor =
    log.actorType === "USER" ? (log.adminUsername ?? `탈퇴한 회원 (#${log.adminUserId})`) : ACTOR_LABEL[log.actorType];
  return `삭제: ${actor} · 사유: ${log.reason} · ${shortDateTime(log.createdAt)}`;
}

export function shortDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  return value.slice(0, 16);
}

// 정지 종료일 입력 형식 (서버 suspendBody와 같은 규칙)
export const DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
