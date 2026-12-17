// 게시판 목록 훅 (2026-12-17). 목록은 자주 바뀌지 않으므로 캐시를 길게 둔다.
import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createBoard, getBoards } from "../api";

export const boardKeys = { all: ["boards"] as const };

export function useCreateBoard() {
  const queryClient = useQueryClient();
  return useMutation({
    // 변수만 넘긴다 (useMutation이 주는 컨텍스트 인자를 API에 전달하지 않도록)
    mutationFn: (body: { name: string; description?: string; nickname?: string }) => createBoard(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: boardKeys.all }),
  });
}

export function useBoards() {
  return useQuery({ queryKey: boardKeys.all, queryFn: getBoards, staleTime: 5 * 60 * 1000 });
}
