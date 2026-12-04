// 서버 오류 응답을 화면 문구로 바꾼다.
// 서버의 error 문구는 영어이므로 화면에는 쓰지 않고, code가 있을 때만 한국어 문구를 고른다 (docs/13 2-4).
const CODE_MESSAGES: Record<string, string> = {
  POST_DELETED: "삭제된 게시글입니다.",
  COMMENT_DELETED: "삭제된 댓글입니다.",
  POST_NOT_FOUND: "게시글을 찾을 수 없습니다.",
};

interface ErrorResponseLike {
  response?: { data?: { code?: string; error?: string } };
}

export function getErrorMessage(err: unknown, fallback: string): string {
  const code = (err as ErrorResponseLike | null)?.response?.data?.code;
  return (code && CODE_MESSAGES[code]) || fallback;
}
