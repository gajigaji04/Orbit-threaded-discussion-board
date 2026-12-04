// 서버 상태 훅 (TanStack Query). 컴포넌트는 axios를 직접 부르지 않고 이 훅과 api.ts만 쓴다.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PostsPage } from "../api";
import {
  createComment,
  createPost,
  deleteComment,
  deletePost,
  getComments,
  getPost,
  getPostsPage,
  updatePost,
} from "../api";
import type { PostInput } from "../types";
import { COMMENT_PAGE_SIZE, PAGE_SIZE } from "../utils/pagination";

// 캐시 키. 목록은 postKeys.lists()로 한 번에 무효화한다
export const postKeys = {
  all: ["posts"] as const,
  lists: () => [...postKeys.all, "list"] as const,
  list: (page: number) => [...postKeys.lists(), page] as const,
  detail: (postId: string) => [...postKeys.all, "detail", postId] as const,
  // 댓글은 글 단위로 묶고, 페이지마다 따로 캐시한다. 무효화는 commentsOf(postId)로 글의 모든 페이지를 한 번에 비운다
  commentsOf: (postId: string) => ["comments", postId] as const,
  comments: (postId: string, page: number) => [...postKeys.commentsOf(postId), page] as const,
};

// 페이지를 옮길 때는 이전 페이지 데이터를 그대로 두고 새 데이터를 기다린다 (isPlaceholderData로 구분)
export function usePostsPage(page: number) {
  return useQuery({
    queryKey: postKeys.list(page),
    queryFn: () => getPostsPage({ page, limit: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });
}

export function usePost(postId: string) {
  return useQuery({
    queryKey: postKeys.detail(postId),
    queryFn: () => getPost(postId),
    enabled: postId !== "",
  });
}

// 댓글 페이지를 옮길 때도 이전 페이지를 그대로 두고 새 데이터를 기다린다
export function useComments(postId: string, page: number) {
  return useQuery({
    queryKey: postKeys.comments(postId, page),
    queryFn: () => getComments(postId, { page, limit: COMMENT_PAGE_SIZE }),
    enabled: postId !== "",
    // 이전 페이지 데이터는 같은 글일 때만 보여 준다 (다른 글의 댓글이 섞이지 않게)
    placeholderData: (previousData, previousQuery) => (previousQuery?.queryKey[1] === postId ? previousData : undefined),
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PostInput) => createPost(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.lists() }),
  });
}

export function useUpdatePost(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PostInput) => updatePost(postId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(postKeys.detail(postId), updated);
      return queryClient.invalidateQueries({ queryKey: postKeys.lists() });
    },
  });
}

// 삭제 성공 시 목록 캐시에서 바로 뺀다. 목록으로 돌아왔을 때 삭제된 글이 잠깐이라도 보이지 않게 하려는 것이다.
// 이후 전체 무효화로 서버 기준 목록과 상세를 다시 받는다 (상세 캐시도 버려 옛 본문이 남지 않게 한다)
export function useDeletePost(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deletePost(postId),
    onSuccess: () => {
      queryClient.setQueriesData<PostsPage>({ queryKey: postKeys.lists() }, (old) =>
        old
          ? { ...old, items: old.items.filter((p) => String(p.id) !== postId), total: Math.max(0, old.total - 1) }
          : old,
      );
      return queryClient.invalidateQueries({ queryKey: postKeys.all });
    },
  });
}

export function useCreateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => createComment({ postId, content }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.commentsOf(postId) }),
  });
}

// 댓글은 서버에서 소프트 삭제되므로 목록을 다시 받아 "삭제된 댓글"로 표시한다
export function useDeleteComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: number) => deleteComment(commentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.commentsOf(postId) }),
  });
}
