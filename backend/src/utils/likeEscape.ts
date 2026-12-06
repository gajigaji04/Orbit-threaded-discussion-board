// LIKE 검색어 이스케이프 (검색 정책). 사용자가 쓴 %, _, \ 는 와일드카드가 아니라 글자로 찾는다.
// 쿼리 값은 항상 바인딩 인자로 넘기고, 이 함수는 패턴 안의 특수 문자만 처리한다.
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => "\\" + c);
}
