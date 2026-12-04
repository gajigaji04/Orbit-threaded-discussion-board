import axios from "axios";
import type { Comment, Post, PostInput } from "./types";

// 개발 시에는 vite.config.ts의 proxy 설정으로 http://localhost:5000 에 전달됨
const api = axios.create({ baseURL: "/api" });

export interface PostsPage {
  items: Post[];
  total: number;
}

// 게시글 목록. 서버가 전체 건수를 X-Total-Count 헤더로 준다 (docs/13 3절)
export const getPostsPage = ({ page = 1, limit = 20 }: { page?: number; limit?: number } = {}): Promise<PostsPage> =>
  api.get<Post[]>("/posts", { params: { page, limit } }).then((res) => ({
    items: res.data,
    total: Number(res.headers["x-total-count"] ?? 0),
  }));

export const getPost = (postId: string | number): Promise<Post> =>
  api.get<Post>(`/posts/${postId}`).then((res) => res.data);

export const createPost = (post: PostInput): Promise<Post> =>
  api.post<Post>("/posts", post).then((res) => res.data);

export const updatePost = (postId: string | number, post: PostInput): Promise<Post> =>
  api.put<Post>(`/posts/${postId}`, post).then((res) => res.data);

export const deletePost = (postId: string | number): Promise<void> =>
  api.delete(`/posts/${postId}`).then(() => undefined);

export const getComments = (postId: string | number): Promise<Comment[]> =>
  api.get<Comment[]>("/comments", { params: { postId } }).then((res) => res.data);

export const createComment = (comment: { postId: string | number; content: string }): Promise<Comment> =>
  api.post<Comment>("/comments", comment).then((res) => res.data);

export const deleteComment = (commentId: number): Promise<void> =>
  api.delete(`/comments/${commentId}`).then(() => undefined);
