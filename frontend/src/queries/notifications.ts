// 알림 훅 (2026-12-17). 읽지 않은 수는 주기적으로 다시 받고, 읽음 처리 뒤에는 목록과 수를 함께 맞춘다.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getNotifications, getUnreadCount, markAllNotificationsRead } from "../api";

export const notificationKeys = {
  all: ["notifications"] as const,
  unread: () => [...notificationKeys.all, "unread"] as const,
  list: (page: number) => [...notificationKeys.all, "list", page] as const,
};

// 로그인한 상태에서만 켠다 (enabled). 1분마다 다시 받아 새 알림을 알린다
export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: getUnreadCount,
    enabled,
    refetchInterval: 60_000,
  });
}

// 로그인한 상태에서만 요청한다 (비회원은 서버가 401이므로 보내지 않는다)
export function useNotifications(page: number, limit: number, enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.list(page),
    queryFn: () => getNotifications({ page, limit }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
