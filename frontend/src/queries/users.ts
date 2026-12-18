// 프로필 서버 상태 훅 (TanStack Query). 공개 프로필은 누구나 보고, 수정은 본인 정지 해제 상태에서만 한다.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getUserProfile, updateProfile } from "../api";
import type { ProfileUpdateInput, PublicProfile } from "../types";

export const profileKeys = {
  detail: (userId: number) => ["users", "profile", userId] as const,
};

export function useUserProfile(userId: number) {
  return useQuery({
    queryKey: profileKeys.detail(userId),
    queryFn: () => getUserProfile(userId),
    retry: false,
  });
}

// 저장에 성공하면 공개 프로필 캐시를 바로 바꾼다
export function useUpdateProfile(userId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileUpdateInput) => updateProfile(userId, input),
    onSuccess: (profile: PublicProfile) => {
      queryClient.setQueryData(profileKeys.detail(userId), profile);
    },
  });
}
