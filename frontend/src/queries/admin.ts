// 관리자 서버 상태 훅 (TanStack Query). 컴포넌트는 axios를 직접 부르지 않고 이 훅과 api.ts만 쓴다.
// 변경 요청이 성공하면 관리자 캐시 전체를 무효화한다 (대시보드 집계, 목록, 상세가 함께 바뀌므로).
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  acceptNomination,
  approveRenewal,
  cancelAdminRequest,
  createNomination,
  deleteAdminComment,
  deleteAdminPost,
  restoreAdminComment,
  restoreAdminPost,
  demoteMember,
  getActionLogs,
  getAdminComments,
  getAdminPosts,
  getAdminRequests,
  getDashboard,
  getMember,
  getMembers,
  getAdminReports,
  getNominationCandidates,
  rejectNomination,
  resolveReport,
  rejectRenewal,
  requestRenewal,
  suspendMember,
  unsuspendMember,
  type DeleteStatus,
  type LogQuery,
  type MemberQuery,
  type SuspendBody,
} from "../api";
import { authKeys, ADMIN_KEY } from "./auth";
import type { ReportFilter } from "../types";

export const adminKeys = {
  dashboard: [...ADMIN_KEY, "dashboard"] as const,
  members: (query: MemberQuery) => [...ADMIN_KEY, "members", query] as const,
  member: (id: number) => [...ADMIN_KEY, "member", id] as const,
  candidates: (q: string) => [...ADMIN_KEY, "candidates", q] as const,
  posts: (query: object) => [...ADMIN_KEY, "posts", query] as const,
  comments: (query: object) => [...ADMIN_KEY, "comments", query] as const,
  requests: (query: object) => [...ADMIN_KEY, "requests", query] as const,
  logs: (filter: object) => [...ADMIN_KEY, "logs", filter] as const,
  reports: (query: object) => [...ADMIN_KEY, "reports", query] as const,
};

// ───────── 조회 ─────────

export function useDashboard() {
  return useQuery({ queryKey: adminKeys.dashboard, queryFn: getDashboard });
}

export function useMembers(query: MemberQuery) {
  return useQuery({
    queryKey: adminKeys.members(query),
    queryFn: () => getMembers(query),
    placeholderData: keepPreviousData,
  });
}

export function useMember(id: number) {
  return useQuery({
    queryKey: adminKeys.member(id),
    queryFn: () => getMember(id),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useNominationCandidates(q: string) {
  return useQuery({
    queryKey: adminKeys.candidates(q),
    queryFn: () => getNominationCandidates(q),
    enabled: q.trim() !== "",
  });
}

export function useAdminPosts(query: { status: DeleteStatus; q?: string; page: number; limit: number }) {
  return useQuery({
    queryKey: adminKeys.posts(query),
    queryFn: () => getAdminPosts(query),
    placeholderData: keepPreviousData,
  });
}

export function useAdminComments(query: { status: DeleteStatus; postId?: string; page: number; limit: number }) {
  return useQuery({
    queryKey: adminKeys.comments(query),
    queryFn: () => getAdminComments(query),
    placeholderData: keepPreviousData,
  });
}

export function useAdminReports(query: { status: ReportFilter; page: number; limit: number }) {
  return useQuery({
    queryKey: adminKeys.reports(query),
    queryFn: () => getAdminReports(query),
    placeholderData: keepPreviousData,
  });
}

export function useAdminRequests(query: { type?: string; status?: string; page: number; limit: number }) {
  return useQuery({
    queryKey: adminKeys.requests(query),
    queryFn: () => getAdminRequests(query),
    placeholderData: keepPreviousData,
  });
}

// 감사 로그는 "더 보기"로 이어 받는다 (cursor = 마지막 항목의 id)
export function useActionLogs(filter: Omit<LogQuery, "cursor">) {
  return useInfiniteQuery({
    queryKey: adminKeys.logs(filter),
    queryFn: ({ pageParam }) => getActionLogs({ ...filter, cursor: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

// ───────── 변경 (성공 시 관리자 캐시 전체 무효화) ─────────

function useAdminMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
  });
}

export function useSuspendMember(id: number) {
  return useAdminMutation((body: SuspendBody) => suspendMember(id, body));
}

export function useUnsuspendMember(id: number) {
  return useAdminMutation((reason: string) => unsuspendMember(id, reason));
}

export function useDemoteMember(id: number) {
  return useAdminMutation((reason: string) => demoteMember(id, reason));
}

export function useDeleteAdminPost() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => deleteAdminPost(id, reason));
}

export function useDeleteAdminComment() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => deleteAdminComment(id, reason));
}

export function useRestoreAdminPost() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => restoreAdminPost(id, reason));
}

export function useRestoreAdminComment() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => restoreAdminComment(id, reason));
}

export function useResolveReport() {
  return useAdminMutation(
    ({ id, action, reason }: { id: number; action: "DELETE_CONTENT" | "DISMISS"; reason: string }) =>
      resolveReport(id, action, reason),
  );
}

export function useCreateNomination() {
  return useAdminMutation(({ userId, reason }: { userId: number; reason: string }) => createNomination(userId, reason));
}

export function useCancelRequest() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => cancelAdminRequest(id, reason));
}

export function useRequestRenewal() {
  return useAdminMutation((reason: string) => requestRenewal(reason));
}

export function useApproveRenewal() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => approveRenewal(id, reason));
}

export function useRejectRenewal() {
  return useAdminMutation(({ id, reason }: { id: number; reason: string }) => rejectRenewal(id, reason));
}

// 지명 수락은 본인의 권한이 바뀔 수 있으므로 로그인 상태도 다시 받는다
export function useAcceptNomination() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => acceptNomination(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: authKeys.me });
      queryClient.removeQueries({ queryKey: ADMIN_KEY });
    },
  });
}

export function useRejectNomination() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => rejectNomination(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  });
}
