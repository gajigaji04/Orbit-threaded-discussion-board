import axios from "axios";
import type {
  ActionLogPage,
  AdminComment,
  Board,
  NotificationItem,
  AdminPost,
  AdminRequest,
  AdminRequestItem,
  AuthSession,
  Comment,
  DashboardData,
  ListPage,
  MemberDetail,
  MemberListItem,
  NominationCandidate,
  PublicProfile,
  ProfileUpdateInput,
  GuestPostInput,
  LikeResult,
  Post,
  PostInput,
  PostPasswordInput,
  PostSort,
  ReportFilter,
  ReportItem,
  ReportReason,
  ReportTargetType,
  SignupResult,
} from "./types";
import { getCsrfToken, notifyUnauthorized } from "./auth/session";

// 개발 시에는 vite.config.ts의 proxy 설정으로 http://localhost:5000 에 전달됨
export const api = axios.create({ baseURL: "/api" });

// 상태 변경 요청에는 세션의 CSRF 토큰을 헤더로 싣는다 (서버 csrfGuard, docs/10 2-4절)
const UNSAFE_METHODS = new Set(["post", "put", "patch", "delete"]);
api.interceptors.request.use((config) => {
  const token = getCsrfToken();
  if (token && UNSAFE_METHODS.has((config.method ?? "get").toLowerCase())) {
    config.headers.set("X-CSRF-Token", token);
  }
  return config;
});

// 로그인 확인 전 요청(/auth/login, /auth/me)의 401은 "로그인 안 됨"이므로 알리지 않는다
api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const err = error as { response?: { status?: number }; config?: { url?: string } };
    const url = err.config?.url ?? "";
    if (err.response?.status === 401 && !url.startsWith("/auth/")) notifyUnauthorized();
    return Promise.reject(error);
  },
);

export interface PostsPage {
  items: Post[];
  total: number;
}

// 게시글 목록. 서버가 전체 건수를 X-Total-Count 헤더로 준다 (docs/13 3절)
export interface PostsQuery {
  page?: number;
  limit?: number;
  // 없으면 서버 기본값(latest)을 쓴다
  sort?: PostSort;
  // 검색어. 없으면 전체 목록이다 (검색 규칙은 utils/postQuery.ts)
  q?: string;
  // 게시판 번호 (2026-12-17). 없으면 모든 게시판의 글
  boardId?: number;
}

export const getPostsPage = ({ page = 1, limit = 20, sort, q, boardId }: PostsQuery = {}): Promise<PostsPage> => {
  // 값이 있는 파라미터만 보낸다 (sort=latest는 기본값이라 생략해도 같다)
  const params: Record<string, string | number> = { page, limit };
  if (sort) params.sort = sort;
  if (q !== undefined) params.q = q;
  if (boardId !== undefined) params.boardId = boardId;
  return api.get<Post[]>("/posts", { params }).then((res) => ({
    items: res.data,
    total: Number(res.headers["x-total-count"] ?? 0),
  }));
};

// ───────── 알림 (2026-12-17) ─────────

export const getNotifications = (query: { page: number; limit: number }): Promise<ListPage<NotificationItem>> =>
  api.get<NotificationItem[]>("/notifications", { params: query }).then((res) => ({
    items: res.data,
    total: Number(res.headers["x-total-count"] ?? 0),
  }));

// 게시판 만들기 (2026-12-17). 회원과 비회원 모두 만들 수 있다. 비회원은 닉네임을 쓸 수 있다
export const createBoard = (body: { name: string; description?: string; nickname?: string }): Promise<Board> =>
  api.post<Board>("/boards", body).then((res) => res.data);

export const getUnreadCount = (): Promise<{ count: number }> =>
  api.get<{ count: number }>("/notifications/unread-count").then((res) => res.data);

export const markAllNotificationsRead = (): Promise<{ updated: number }> =>
  api.post<{ updated: number }>("/notifications/read-all").then((res) => res.data);

// 게시판 목록 (2026-12-17). 누구나 본다. 정렬 순서대로 온다
export const getBoards = (): Promise<Board[]> => api.get<Board[]>("/boards").then((res) => res.data);

// 좋아요 추가·취소. 같은 요청을 다시 보내도 결과는 같다 (서버 중복 방지)
export const likePost = (postId: string | number): Promise<LikeResult> =>
  api.post<LikeResult>(`/posts/${postId}/like`).then((res) => res.data);

export const unlikePost = (postId: string | number): Promise<LikeResult> =>
  api.delete<LikeResult>(`/posts/${postId}/like`).then((res) => res.data);

export const getPost = (postId: string | number): Promise<Post> =>
  api.get<Post>(`/posts/${postId}`).then((res) => res.data);

// 로그인하지 않은 상태면 서버가 비회원 글로 저장한다 (password 필요). 회원은 제목·본문만 보낸다
export const createPost = (post: PostInput | GuestPostInput): Promise<Post> =>
  api.post<Post>("/posts", post).then((res) => res.data);

// 비회원 글은 password로, 회원 글은 로그인 세션으로 판정한다 (서버 기준)
export const updatePost = (postId: string | number, post: PostInput & PostPasswordInput): Promise<Post> =>
  api.put<Post>(`/posts/${postId}`, post).then((res) => res.data);

// 비회원 글 삭제는 body의 password로 판정한다. 회원 글은 password 없이 보낸다
export const deletePost = (postId: string | number, password?: string): Promise<void> =>
  api.delete(`/posts/${postId}`, { data: password === undefined ? undefined : { password } }).then(() => undefined);

export interface CommentsPage {
  items: Comment[];
  total: number;
}

// 댓글 목록. 서버가 전체 건수를 X-Total-Count 헤더로 준다 (docs/13 3절)
export const getComments = (
  postId: string | number,
  { page = 1, limit = 20 }: { page?: number; limit?: number } = {},
): Promise<CommentsPage> =>
  api.get<Comment[]>("/comments", { params: { postId, page, limit } }).then((res) => ({
    items: res.data,
    total: Number(res.headers["x-total-count"] ?? 0),
  }));

// 로그인하지 않은 상태면 password가 필요하다 (비회원 댓글, docs/10 3-11절). nickname은 선택이며 비우면 "ㅇㅇ"으로 저장된다
export const createComment = (comment: {
  postId: string | number;
  content: string;
  parentId?: number;
  nickname?: string;
  password?: string;
}): Promise<Comment> => api.post<Comment>("/comments", comment).then((res) => res.data);

// 비회원 댓글 수정은 password로, 회원 댓글은 로그인 세션으로 판정한다 (서버 기준)
export const updateComment = (commentId: number, body: { content: string; password?: string }): Promise<Comment> =>
  api.put<Comment>(`/comments/${commentId}`, body).then((res) => res.data);

// 비회원 댓글 삭제는 본문의 password로 판정한다. 회원 댓글은 password 없이 보낸다
export const deleteComment = (commentId: number, password?: string): Promise<void> =>
  api
    .delete(`/comments/${commentId}`, { data: password === undefined ? undefined : { password } })
    .then(() => undefined);

// ───────── 인증 ─────────

export const login = (email: string, password: string): Promise<AuthSession> =>
  api.post<AuthSession>("/auth/login", { email, password }).then((res) => res.data);

export const logout = (): Promise<void> => api.post("/auth/logout").then(() => undefined);

// 세션이 없으면 서버가 204(본문 없음)를 준다. 그때는 null이다 (로그인 확인은 오류가 아니므로 401을 쓰지 않는다, docs/04)
export const fetchMe = (): Promise<AuthSession | null> =>
  api.get<AuthSession | "">("/auth/me").then((res) => (res.status === 204 ? null : res.data || null));

export interface SignupInput {
  username: string;
  email: string;
  password: string;
  nickname?: string;
}

// 공개 회원가입. 서버는 세션을 만들지 않으므로 응답으로 로그인 상태가 바뀌지 않는다
export const signup = (input: SignupInput): Promise<SignupResult> =>
  api.post<SignupResult>("/users", input).then((res) => res.data);

// ───────── 프로필 (docs/10 4절) ─────────

// 공개 프로필. 탈퇴 회원이나 없는 회원은 404
export const getUserProfile = (userId: number): Promise<PublicProfile> =>
  api.get<PublicProfile>(`/users/${userId}`).then((res) => res.data);

// 본인 프로필 수정 (닉네임·자기소개). 정지 중이면 서버가 403으로 막는다
export const updateProfile = (userId: number, input: ProfileUpdateInput): Promise<PublicProfile> =>
  api.put<PublicProfile>(`/users/${userId}`, input).then((res) => res.data);

// ───────── 관리자: 대시보드·회원 (docs/10 2-10절) ─────────

export const getDashboard = (): Promise<DashboardData> =>
  api.get<DashboardData>("/admin/dashboard").then((res) => res.data);

export interface MemberQuery {
  status?: string;
  role?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export const getMembers = (query: MemberQuery): Promise<ListPage<MemberListItem>> =>
  api.get<ListPage<MemberListItem>>("/admin/users", { params: query }).then((res) => res.data);

export const getMember = (id: number): Promise<MemberDetail> =>
  api.get<MemberDetail>(`/admin/users/${id}`).then((res) => res.data);

export type SuspendBody = { reason: string } & (
  { duration: string; until?: undefined } | { until: string; duration?: undefined }
);

export const suspendMember = (id: number, body: SuspendBody): Promise<MemberDetail> =>
  api.post<MemberDetail>(`/admin/users/${id}/suspend`, body).then((res) => res.data);

export const unsuspendMember = (id: number, reason: string): Promise<MemberDetail> =>
  api.post<MemberDetail>(`/admin/users/${id}/unsuspend`, { reason }).then((res) => res.data);

export const demoteMember = (id: number, reason: string): Promise<MemberDetail> =>
  api.post<MemberDetail>(`/admin/users/${id}/demote`, { reason }).then((res) => res.data);

export const getNominationCandidates = (q: string): Promise<{ items: NominationCandidate[] }> =>
  api.get<{ items: NominationCandidate[] }>("/admin/nomination-candidates", { params: { q } }).then((res) => res.data);

// ───────── 관리자: 게시글·댓글 (삭제 여부와 상관없이 본문 표시) ─────────

export type DeleteStatus = "ALL" | "ACTIVE" | "DELETED";

export const getAdminPosts = (query: { status: DeleteStatus; q?: string; page: number; limit: number }) =>
  api.get<ListPage<AdminPost>>("/admin/posts", { params: query }).then((res) => res.data);

export const getAdminComments = (query: { status: DeleteStatus; postId?: string; page: number; limit: number }) =>
  api.get<ListPage<AdminComment>>("/admin/comments", { params: query }).then((res) => res.data);

export const deleteAdminPost = (id: number, reason: string) =>
  api.post(`/admin/posts/${id}/delete`, { reason }).then((res) => res.data);

export const deleteAdminComment = (id: number, reason: string) =>
  api.post(`/admin/comments/${id}/delete`, { reason }).then((res) => res.data);

// 복구 (관리자 전용, 삭제 후 30일 이내, 사유 필수. Q2·Q4 확정 2026-12-19)
export const restoreAdminPost = (id: number, reason: string) =>
  api.post(`/admin/posts/${id}/restore`, { reason }).then((res) => res.data);

export const restoreAdminComment = (id: number, reason: string) =>
  api.post(`/admin/comments/${id}/restore`, { reason }).then((res) => res.data);

// ───────── 신고 (2026-12-17) ─────────

// 신고는 활성 회원만 한다. OTHER 사유일 때 detail이 필요하다 (서버가 검사)
export const createReport = (body: {
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  detail?: string;
}): Promise<ReportItem> => api.post<ReportItem>("/reports", body).then((res) => res.data);

export const getAdminReports = (query: {
  status: ReportFilter;
  page: number;
  limit: number;
}): Promise<ListPage<ReportItem>> =>
  api.get<ListPage<ReportItem>>("/admin/reports", { params: query }).then((res) => res.data);

// DELETE_CONTENT: 대상을 소프트 삭제하고 신고를 RESOLVED로. DISMISS: 신고만 DISMISSED로. 둘 다 사유 필수
export const resolveReport = (id: number, action: "DELETE_CONTENT" | "DISMISS", reason: string): Promise<ReportItem> =>
  api.post<ReportItem>(`/admin/reports/${id}/resolve`, { action, reason }).then((res) => res.data);

// ───────── 관리자: 지명·갱신 요청 (docs/10 2-9절) ─────────

// page·limit로 나눠 받는다. total은 조건에 맞는 전체 건수 (2026-12-18 추가)
export const getAdminRequests = (query: {
  type?: string;
  status?: string;
  page: number;
  limit: number;
}): Promise<{ items: AdminRequestItem[]; total: number }> =>
  api
    .get<{ items: AdminRequestItem[]; total: number }>("/admin/admin-requests", { params: query })
    .then((res) => res.data);

export const createNomination = (userId: number, reason: string): Promise<AdminRequest> =>
  api.post<AdminRequest>("/admin/admin-nominations", { userId, reason }).then((res) => res.data);

export const cancelAdminRequest = (id: number, reason: string): Promise<AdminRequest> =>
  api.post<AdminRequest>(`/admin/admin-requests/${id}/cancel`, { reason }).then((res) => res.data);

export const requestRenewal = (reason: string): Promise<AdminRequest> =>
  api.post<AdminRequest>("/admin/admin-renewals", { reason }).then((res) => res.data);

export const approveRenewal = (id: number, reason: string): Promise<AdminRequest> =>
  api.post<AdminRequest>(`/admin/admin-requests/${id}/approve`, { reason }).then((res) => res.data);

export const rejectRenewal = (id: number, reason: string): Promise<AdminRequest> =>
  api.post<AdminRequest>(`/admin/admin-requests/${id}/reject`, { reason }).then((res) => res.data);

// 지명 대상 본인의 응답 (관리자 라우터 밖, 로그인만 필요)
export const acceptNomination = (id: number): Promise<AdminRequest> =>
  api.post<AdminRequest>(`/admin-nominations/${id}/accept`).then((res) => res.data);

export const rejectNomination = (id: number): Promise<AdminRequest> =>
  api.post<AdminRequest>(`/admin-nominations/${id}/reject`, {}).then((res) => res.data);

// ───────── 관리자: 감사 로그 (조회 전용, cursor 페이지네이션) ─────────

export interface LogQuery {
  adminId?: string;
  targetType?: string;
  targetId?: string;
  action?: string;
  from?: string;
  to?: string;
  cursor?: number;
}

export const getActionLogs = (query: LogQuery): Promise<ActionLogPage> =>
  api.get<ActionLogPage>("/admin/action-logs", { params: query }).then((res) => res.data);
