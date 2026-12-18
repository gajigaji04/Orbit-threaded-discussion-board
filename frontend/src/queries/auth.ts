// 로그인 상태 훅 (TanStack Query). 로그인 상태는 이 캐시가 기준이며 별도 컨텍스트를 두지 않는다.
// 값: AuthSession(로그인됨) · null(로그인 안 됨) · undefined(확인 중).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchMe, login, logout, signup, type SignupInput } from "../api";
import { setCsrfToken } from "../auth/session";
import type { AuthSession } from "../types";

export const authKeys = {
  me: ["auth", "me"] as const,
};

// 관리자 화면의 모든 서버 상태 캐시 키 루트
export const ADMIN_KEY = ["admin"] as const;

async function loadSession(): Promise<AuthSession | null> {
  try {
    const session = await fetchMe();
    if (!session) {
      // 204: 세션 없음 (정상 응답)
      setCsrfToken(null);
      return null;
    }
    setCsrfToken(session.csrfToken);
    return session;
  } catch (err) {
    // 401은 이전 계약과의 호환을 위해 "로그인 안 됨"으로 계속 본다
    const status = (err as { response?: { status?: number } }).response?.status;
    if (status === 401) {
      setCsrfToken(null);
      return null;
    }
    throw err;
  }
}

export function useAuth() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: loadSession,
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) => login(email, password),
    onSuccess: (session) => {
      setCsrfToken(session.csrfToken);
      queryClient.setQueryData(authKeys.me, session);
      queryClient.removeQueries({ queryKey: ADMIN_KEY });
    },
  });
}

// 회원가입은 세션을 바꾸지 않는다. 성공하면 호출한 쪽이 로그인 화면으로 안내한다
export function useSignup() {
  return useMutation({
    mutationFn: (input: SignupInput) => signup(input),
  });
}

// 로그아웃은 실패해도 화면의 로그인 상태는 지운다 (세션이 이미 없을 수 있다)
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => logout(),
    onSettled: () => {
      setCsrfToken(null);
      queryClient.setQueryData(authKeys.me, null);
      queryClient.removeQueries({ queryKey: ADMIN_KEY });
    },
  });
}
