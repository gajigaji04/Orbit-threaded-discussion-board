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
  likePost,
  unlikePost,
  updateComment,
  updatePost,
} from "../api";
import type {
  Comment,
  GuestCommentInput,
  GuestPostInput,
  LikeResult,
  Post,
  PostInput,
  PostPasswordInput,
  PostSort,
} from "../types";
import { COMMENT_FETCH_LIMIT, PAGE_SIZE } from "../utils/pagination";

// 목록 조회 조건. 같은 조건이면 같은 캐시를 쓰고, 조건이 다르면 따로 받는다
export interface PostListParams {
  page: number;
  sort?: PostSort;
  q?: string;
  // 게시판 번호 (2026-12-17). 없으면 모든 게시판
  boardId?: number;
}

// 캐시 키. 목록은 postKeys.lists()로 한 번에 무효화한다
export const postKeys = {
  all: ["posts"] as const,
  lists: () => [...postKeys.all, "list"] as const,
  list: (params: PostListParams) => [...postKeys.lists(), params] as const,
  detail: (postId: string) => [...postKeys.all, "detail", postId] as const,
  // 댓글은 글 단위로 묶고, 전체 목록을 하나로 캐시한다. 무효화는 commentsOf(postId)로 글의 댓글을 한 번에 비운다
  commentsOf: (postId: string) => ["comments", postId] as const,
  allComments: (postId: string) => [...postKeys.commentsOf(postId), "all"] as const,
};

// 페이지를 옮길 때는 이전 페이지 데이터를 그대로 두고 새 데이터를 기다린다 (isPlaceholderData로 구분)
// enabled가 false면 요청하지 않는다 (검색어가 규칙에 맞지 않을 때)
export function usePostsPage(params: PostListParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: postKeys.list(params),
    queryFn: () =>
      getPostsPage({ page: params.page, limit: PAGE_SIZE, sort: params.sort, q: params.q, boardId: params.boardId }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

export function usePost(postId: string) {
  return useQuery({
    queryKey: postKeys.detail(postId),
    queryFn: () => getPost(postId),
    enabled: postId !== "",
  });
}

// 댓글 전체를 100건씩 순서대로 받는다. X-Total-Count에 닿을 때까지 이어 받고,
// 중간에 빈 페이지가 나오면 불완전한 목록을 돌려주지 않고 실패로 던진다 (부분 결과를 정상으로 보이지 않게)
export async function fetchAllComments(postId: string): Promise<Comment[]> {
  const items: Comment[] = [];
  for (let page = 1; ; page++) {
    const res = await getComments(postId, { page, limit: COMMENT_FETCH_LIMIT });
    items.push(...res.items);
    if (items.length >= res.total) return items;
    if (res.items.length === 0) throw new Error("댓글 목록이 중간에 끊겼습니다.");
  }
}

// 댓글은 전체를 한 번에 받아 트리를 만든 뒤 화면에서 원댓글 단위로 나눈다
export function useAllComments(postId: string) {
  return useQuery({
    queryKey: postKeys.allComments(postId),
    queryFn: () => fetchAllComments(postId),
    enabled: postId !== "",
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PostInput | GuestPostInput) => createPost(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.lists() }),
  });
}

export function useUpdatePost(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PostInput & PostPasswordInput) => updatePost(postId, input),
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
    mutationFn: (password?: string) => deletePost(postId, password),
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

// 좋아요 추가(liked = true) 또는 취소(liked = false). 서버 응답의 수치로 열려 있는 목록과 상세를 맞춘다.
// 목록 순서(인기순)는 바로 바꾸지 않고, 다음에 목록을 열 때 다시 받는다 (refetchType none으로 stale만 표시)
// 중복 클릭은 화면(LikeButton)이 요청 중에는 막는다
export function useLikePost(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (liked: boolean): Promise<LikeResult> => (liked ? likePost(postId) : unlikePost(postId)),
    onSuccess: (result) => {
      const patch = (p: Post): Post =>
        String(p.id) === postId ? { ...p, likeCount: result.likeCount, likedByMe: result.liked } : p;
      queryClient.setQueriesData<PostsPage>({ queryKey: postKeys.lists() }, (old) =>
        old ? { ...old, items: old.items.map(patch) } : old,
      );
      queryClient.setQueryData<Post>(postKeys.detail(postId), (old) => (old ? patch(old) : old));
      return queryClient.invalidateQueries({ queryKey: postKeys.lists(), refetchType: "none" });
    },
  });
}

// parentId를 주면 그 댓글의 대댓글로 등록한다 (서버가 깊이와 부모 상태를 검사한다)
// nickname과 password를 주면 비회원 댓글로 작성한다 (docs/10 3-11절)
export function useCreateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      content,
      parentId,
      nickname,
      password,
    }: { content: string; parentId?: number } & Partial<GuestCommentInput>) =>
      createComment({ postId, content, parentId, nickname, password }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.commentsOf(postId) }),
  });
}

// 비회원 댓글 수정 (password 필요). 회원 댓글은 password 없이 보낸다
export function useUpdateComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, content, password }: { commentId: number; content: string; password?: string }) =>
      updateComment(commentId, { content, password }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.commentsOf(postId) }),
  });
}

// 댓글은 서버에서 소프트 삭제되므로 목록을 다시 받아 "삭제된 댓글"로 표시한다
// 비회원 댓글은 password를 함께 보낸다. 회원 댓글은 commentId만 보낸다
export function useDeleteComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, password }: { commentId: number; password?: string }) =>
      password === undefined ? deleteComment(commentId) : deleteComment(commentId, password),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.commentsOf(postId) }),
  });
}
