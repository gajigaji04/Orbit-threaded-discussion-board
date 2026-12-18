import { QueryClient } from "@tanstack/react-query";

// 4xx(입력 오류, 없는 리소스, 권한)는 같은 요청을 다시 보내도 결과가 같으므로 재시도하지 않는다.
// 네트워크 오류와 5xx만 한 번 더 시도한다.
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          const status = (error as { response?: { status?: number } } | null)?.response?.status;
          if (status !== undefined && status >= 400 && status < 500) return false;
          return failureCount < 1;
        },
      },
    },
  });
}

export const queryClient = createQueryClient();
