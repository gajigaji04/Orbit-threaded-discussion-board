// 목록 페이지네이션 (서버 기본값과 같음: limit 20, 최대 100)
export const PAGE_SIZE = 20;
// 댓글 목록 페이지 크기 (서버 기본값과 같음)
export const COMMENT_PAGE_SIZE = 20;

// 주소의 page 값을 1 이상의 정수로 정리한다. 잘못된 값은 1페이지로 본다
export function parsePage(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

// 전체 건수로 페이지 수를 구한다. 글이 없어도 1페이지로 본다
export function totalPages(total: number, limit: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / limit));
}
