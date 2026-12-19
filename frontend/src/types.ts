// 서버 응답 형식 (backend/src/models/Post.ts, Comment.ts의 toResponse 기준)
// 삭제된 글·댓글만 isDeleted가 붙고, 본문은 null이 된다 (docs/13 2-2, D3)

// 작성자 정보 (4C-2). 탈퇴 회원은 author가 null, authorStatus "WITHDRAWN". 작성자 연결이 없는 이전 글은 "NONE".
// 비회원 글은 "GUEST" (docs/10 3-10절): author는 null이고 guestNickname(없으면 null)만 있다.
// 삭제된 비회원 글·댓글은 "GUEST_DELETED" (docs/10 3-14절): 닉네임 없이 "삭제된 비회원 글"로 표시한다.
export type AuthorStatus = "ACTIVE" | "WITHDRAWN" | "NONE" | "GUEST" | "GUEST_DELETED";
export interface PostAuthor {
  id: number;
  username: string;
  nickname: string;
}

export interface Post {
  id: number;
  title: string | null;
  content: string | null;
  createdAt: string;
  updatedAt: string;
  isDeleted?: true;
  deletedAt?: string;
  author?: PostAuthor | null;
  authorStatus?: AuthorStatus;
  guestNickname?: string | null;
  // 비회원 부분 IP (예: 203.0.*.*). 공개 응답에 붙는다 (2026-12-17 확정)
  guestIpMasked?: string | null;
  // 좋아요 수는 모든 요청자에게 온다. likedByMe는 로그인 회원 요청에만 온다 (docs/04 좋아요 절)
  likeCount?: number;
  likedByMe?: boolean;
}

// 좋아요 추가·취소 응답
export interface LikeResult {
  liked: boolean;
  likeCount: number;
}

// 목록 정렬 (서버 sort 파라미터와 같음)
export type PostSort = "latest" | "popular";

export interface Comment {
  id: number;
  postId: number;
  // 대댓글의 부모 댓글 id (최상위 댓글은 null)
  parentId?: number | null;
  content: string | null;
  createdAt: string;
  isDeleted?: true;
  author?: PostAuthor | null;
  authorStatus?: AuthorStatus;
  // 비회원 댓글의 닉네임 (docs/10 3-11절). 회원 댓글에는 없다
  guestNickname?: string | null;
  // 비회원 부분 IP (예: 203.0.*.*). 공개 응답에 붙는다 (2026-12-17 확정)
  guestIpMasked?: string | null;
}

// 비회원 댓글 작성 입력 (닉네임과 비밀번호는 필수, docs/10 3-11절)
export interface GuestCommentInput {
  nickname: string;
  password: string;
}

export interface PostInput {
  title: string;
  content: string;
  // 게시판 번호 (2026-12-17). 없으면 자유 게시판
  boardId?: number;
}

// 게시판. writeRole: ANY 비회원 포함, MEMBER 활성 회원, ADMIN 관리자만 쓴다
export type BoardWriteRole = "ANY" | "MEMBER" | "ADMIN";
export interface Board {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  writeRole: BoardWriteRole;
}

// 비회원 글쓰기 입력 (password 필수, nickname 선택)
export interface GuestPostInput extends PostInput {
  password: string;
  nickname?: string;
}

// 비회원 글의 수정·삭제에 쓰는 비밀번호 (회원 글에는 보내지 않는다)
export interface PostPasswordInput {
  password?: string;
}

// ───────── 인증·관리자 (backend/src/services/authService.ts, controllers/admin*.ts 기준) ─────────
// 시각 문자열은 서버 DB 시각(YYYY-MM-DD HH:MM:SS)이다. 화면은 이 값을 그대로 보여 주고 다시 계산하지 않는다.

export type Role = "USER" | "ADMIN";
export type AccountStatus = "ACTIVE" | "SUSPENDED" | "WITHDRAWN";

export interface CurrentUser {
  id: number;
  username: string;
  email: string;
  role: Role;
  status: AccountStatus;
}

export interface PendingNomination {
  id: number;
  expiresAt: string;
}

// 본인 임기 정보. 관리자가 아니면 adminExpiresAt과 remainingDays는 null
export interface AdminTerm {
  adminExpiresAt: string | null;
  remainingDays: number | null;
  pendingNomination: PendingNomination | null;
}

// 로그인 응답과 /auth/me 응답 (csrfToken은 요청 헤더 X-CSRF-Token에 쓴다)
export interface AuthSession {
  user: CurrentUser;
  csrfToken: string;
  adminTerm: AdminTerm;
}

export interface DashboardData {
  serverNow: string;
  members: { total: number; active: number; suspended: number; withdrawn: number; admins: number };
  requests: { pendingNominations: number; pendingRenewals: number };
  me: AdminTerm;
  activeAdminCount: number;
  warnings: {
    lastAdmin: boolean;
    successorNominationExpiresAt: string | null;
    renewalAvailable: boolean;
  };
}

export interface MemberListItem {
  id: number;
  username: string;
  createdAt: string;
  role: Role;
  status: AccountStatus;
  adminExpiresAt: string | null;
  suspendedUntil: string | null;
}

export interface MemberDetail extends MemberListItem {
  email: string;
  suspendedAt: string | null;
  suspendReason: string | null;
  suspendedBy: number | null;
}

export interface NominationCandidate {
  id: number;
  username: string;
}

// 관리자 삭제 기록 (docs/10 3-15절). 감사 로그의 가장 최근 삭제 기록이며, 로그가 없으면 null이다
export interface AdminDeleteLog {
  actorType: "USER" | "CLI" | "SYSTEM";
  adminUserId: number | null;
  adminUsername: string | null;
  reason: string;
  createdAt: string;
}

export interface AdminPost {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  deletedAt: string | null;
  authorId: number | null;
  authorUsername: string | null;
  // 비회원 글 (docs/10 3-10절). 부분 IP(예: 203.0.*.*)는 관리자 응답에만 있다
  isGuest?: boolean;
  guestNickname?: string | null;
  guestIpMasked?: string | null;
  deleteLog?: AdminDeleteLog | null;
  // 삭제 후 30일 이내라 복구할 수 있으면 true (서버 DB 시각 기준, Q2·Q4)
  restorable?: boolean;
}

export interface AdminComment {
  id: number;
  postId: number;
  content: string;
  createdAt: string;
  deletedAt: string | null;
  authorId: number | null;
  authorUsername: string | null;
  // 비회원 댓글 (docs/10 3-11절). 부분 IP는 관리자 응답에만 있다
  isGuest?: boolean;
  guestNickname?: string | null;
  guestIpMasked?: string | null;
  deleteLog?: AdminDeleteLog | null;
  restorable?: boolean;
}

export type RequestType = "NOMINATION" | "RENEWAL";
export type RequestStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "APPROVED" | "CANCELLED" | "EXPIRED";

export interface AdminRequest {
  id: number;
  type: RequestType;
  targetUserId: number;
  requestedBy: number;
  decidedBy: number | null;
  status: RequestStatus;
  reason: string;
  expiresAt: string;
  createdAt: string;
  decidedAt: string | null;
  expired: boolean;
}

// 회원 참조. 탈퇴 회원은 username이 null이다 (아이디를 쓰지 않는다)
export interface AdminRequestUser {
  id: number;
  username: string | null;
}

// 목록 응답 항목 (GET /api/admin/admin-requests). 단건 응답에는 이 필드가 없다
export interface AdminRequestItem extends AdminRequest {
  targetUser: AdminRequestUser;
  requestedByUser: AdminRequestUser;
}

export interface ActionLog {
  id: number;
  actorType: "USER" | "CLI" | "SYSTEM";
  adminUserId: number | null;
  action: string;
  targetType: "USER" | "POST" | "COMMENT";
  targetId: number;
  reason: string;
  createdAt: string;
}

export interface ActionLogPage {
  items: ActionLog[];
  nextCursor: number | null;
}

// 회원가입 응답 (POST /api/users). 세션은 만들지 않으므로 가입 뒤에는 로그인 화면으로 보낸다
export interface SignupResult {
  id: number;
  username: string;
  email: string;
  nickname: string;
  bio: string | null;
  createdAt: string;
}

// 공개 프로필 (GET /api/users/:userId). 이메일·가입일·역할은 없다 (docs/10 4-2절)
export interface PublicProfile {
  id: number;
  username: string;
  nickname: string;
  bio: string | null;
}

// 본인 프로필 수정 입력 (PUT /api/users/:userId). 보낸 필드만 바뀐다. 빈 닉네임은 아이디로 되돌아간다
export interface ProfileUpdateInput {
  nickname?: string;
  bio?: string;
}

export interface ListPage<T> {
  items: T[];
  total: number;
}

// 신고 (2026-12-17 구현, backend/src/services/report.ts). 관리자 목록과 처리 응답에 쓴다
export type ReportTargetType = "POST" | "COMMENT";
export type ReportReason = "SPAM" | "ABUSE" | "ILLEGAL" | "OTHER";
export type ReportStatus = "OPEN" | "RESOLVED" | "DISMISSED";
export type ReportFilter = ReportStatus | "ALL";

export interface ReportItem {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  detail: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: number | null;
  resolutionReason: string | null;
}

// 알림 (2026-12-17, backend/src/services/notification.ts). 받는 사람 본인에게만 보인다
export type NotificationType = "COMMENT_ON_POST" | "REPLY_TO_COMMENT";
export interface NotificationItem {
  id: number;
  type: NotificationType;
  postId: number;
  commentId: number;
  isRead: boolean;
  createdAt: string;
}
