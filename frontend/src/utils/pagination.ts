// 목록 페이지네이션 (서버 기본값과 같음: limit 20, 최대 100)
export const PAGE_SIZE = 20;
// 댓글 목록 페이지 크기 (서버 기본값과 같음). 화면에서는 원댓글 이 개수만큼 나눈다
export const COMMENT_PAGE_SIZE = 20;
// 댓글 전체를 가져올 때 한 번에 받는 크기 (서버 최대값)
export const COMMENT_FETCH_LIMIT = 100;

// 주소의 page 값을 1 이상의 정수로 정리한다. 잘못된 값은 1페이지로 본다
export function parsePage(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

// 전체 건수로 페이지 수를 구한다. 글이 없어도 1페이지로 본다
export function totalPages(total: number, limit: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / limit));
}
