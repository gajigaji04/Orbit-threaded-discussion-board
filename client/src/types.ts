// 서버 응답 형식 (server/src/models/Post.ts, Comment.ts의 toResponse 기준)
// 삭제된 글·댓글만 isDeleted가 붙고, 본문은 null이 된다 (docs/13 2-2, D3)

export interface Post {
  id: number;
  title: string | null;
  content: string | null;
  createdAt: string;
  updatedAt: string;
  isDeleted?: true;
  deletedAt?: string;
}

export interface Comment {
  id: number;
  postId: number;
  content: string | null;
  createdAt: string;
  isDeleted?: true;
}

export interface PostInput {
  title: string;
  content: string;
}
