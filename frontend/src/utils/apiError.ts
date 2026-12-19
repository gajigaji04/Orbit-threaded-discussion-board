// 서버 오류 응답을 화면 문구로 바꾼다.
// 서버의 error 문구는 영어이므로 화면에는 쓰지 않고, code가 있을 때만 한국어 문구를 고른다 (docs/13 2-4).
const CODE_MESSAGES: Record<string, string> = {
  POST_DELETED: "삭제된 게시글입니다.",
  COMMENT_DELETED: "삭제된 댓글입니다.",
  POST_NOT_FOUND: "게시글을 찾을 수 없습니다.",
  // 신고 (2026-12-17)
  DUPLICATE_REPORT: "이미 신고한 항목입니다.",
  SELF_REPORT: "본인의 글과 댓글은 신고할 수 없습니다.",
  ALREADY_RESOLVED: "이미 처리된 신고입니다.",
  // 인증·권한
  INVALID_CREDENTIALS: "이메일 또는 비밀번호가 올바르지 않습니다.",
  ACCOUNT_WITHDRAWN: "탈퇴한 계정입니다.",
  ACCOUNT_SUSPENDED: "정지된 계정입니다. 글과 댓글을 쓰거나 바꿀 수 없습니다.",
  AUTH_REQUIRED: "로그인이 필요합니다. 다시 로그인해 주세요.",
  // 회원가입 (공백만 입력한 값은 서버에서 거부된다)
  USERNAME_BLANK: "아이디를 입력하세요.",
  EMAIL_BLANK: "이메일을 입력하세요.",
  // 보이지 않는 문자(제로폭 공백, 서식·제어 문자 등)가 든 아이디·이메일 (2026-12-18)
  USERNAME_INVALID_CHARS:
    "아이디에 사용할 수 없는 문자가 있습니다. 보이지 않는 문자나 이모지 조합 문자를 빼고 입력하세요.",
  EMAIL_INVALID_CHARS: "이메일에 사용할 수 없는 문자가 있습니다. 보이지 않는 문자를 빼고 입력하세요.",
  CSRF_INVALID: "요청 확인 값이 만료되었습니다. 새로고침 후 다시 시도하세요.",
  FORBIDDEN_ROLE: "관리자만 이용할 수 있습니다.",
  NOT_AUTHOR: "작성자 본인만 수정하거나 삭제할 수 있습니다.",
  NOT_SELF: "본인 계정만 변경할 수 있습니다.",
  // 회원 관리
  SELF_TARGET_FORBIDDEN: "본인 계정은 이 화면에서 변경할 수 없습니다.",
  SELF_APPROVAL_FORBIDDEN: "본인의 갱신 요청은 본인이 승인할 수 없습니다.",
  LAST_ADMIN: "활성 관리자가 한 명뿐이라 변경할 수 없습니다.",
  ALREADY_SUSPENDED: "이미 정지된 회원입니다.",
  NOT_SUSPENDED: "정지 상태가 아닌 회원입니다.",
  TARGET_NOT_ADMIN: "관리자가 아닌 회원입니다.",
  TARGET_NOT_ELIGIBLE: "지명할 수 없는 회원입니다. 활성 일반 회원만 지명할 수 있습니다.",
  // 지명·갱신
  NOMINATOR_NOT_ELIGIBLE: "지명한 관리자가 더 이상 자격이 없어 지명이 취소되었습니다.",
  REQUEST_EXPIRED: "요청 기한이 지났습니다.",
  REQUEST_ALREADY_PROCESSED: "이미 처리된 요청입니다.",
  REQUEST_ALREADY_PENDING: "이미 대기 중인 요청이 있습니다.",
  RENEWAL_WINDOW_CLOSED: "임기 만료 30일 이내에만 갱신을 요청할 수 있습니다.",
  NOT_NOMINATED: "이 지명의 대상자가 아닙니다.",
  NOT_REQUESTER: "요청을 한 본인만 취소할 수 있습니다.",
  // 콘텐츠
  ALREADY_DELETED: "이미 삭제된 항목입니다.",
  // 복구 (2026-12-19, 관리자 전용)
  NOT_DELETED: "삭제되지 않은 항목입니다.",
  RESTORE_EXPIRED: "삭제 후 30일이 지나 복구할 수 없습니다.",
  // 비밀번호가 없는 비회원 글·댓글 (복구된 글 등, 2026-12-19)
  GUEST_CONTENT_LOCKED: "이 비회원 글은 비밀번호로 수정·삭제할 수 없습니다. 관리자에게 문의하세요.",
  // 비회원 글쓰기 (docs/10 3-10절)
  PASSWORD_REQUIRED: "비밀번호를 입력하세요.",
  PASSWORD_INVALID: "비밀번호는 4자 이상, 72바이트 이하로 입력하세요.",
  INVALID_PASSWORD: "비밀번호가 일치하지 않습니다.",
  NICKNAME_TOO_LONG: "닉네임은 50자 이하로 입력하세요.",
  NICKNAME_INVALID: "닉네임을 확인하세요.",
  GUEST_WRITE_RATE_LIMITED: "짧은 시간에 글을 너무 많이 썼습니다. 잠시 후 다시 시도하세요.",
  // 조회 제한
  LOGIN_RATE_LIMITED: "로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.",
};

interface ErrorBody {
  code?: string;
  error?: string;
  suspendReason?: string | null;
  suspendedUntil?: string | null;
  retryAfterSec?: number;
}

interface ErrorResponseLike {
  response?: { status?: number; data?: ErrorBody };
}

// 응답 본문의 code (없으면 undefined)
export function getErrorCode(err: unknown): string | undefined {
  return (err as ErrorResponseLike | null)?.response?.data?.code;
}

// HTTP 상태 코드 (네트워크 오류처럼 응답이 없으면 undefined)
export function getErrorStatus(err: unknown): number | undefined {
  return (err as ErrorResponseLike | null)?.response?.status;
}

// 응답 본문 전체 (정지 사유·해제 예정, 재시도 대기 시간 등 추가 필드 포함)
export function getErrorBody(err: unknown): ErrorBody {
  return (err as ErrorResponseLike | null)?.response?.data ?? {};
}

export function getErrorMessage(err: unknown, fallback: string): string {
  const code = getErrorCode(err);
  return (code && CODE_MESSAGES[code]) || fallback;
}
