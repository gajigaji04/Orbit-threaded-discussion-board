// 목록 조회 조건(정렬, 검색어)을 주소와 서버 요청 값으로 바꾸는 규칙. 서버 규칙(docs/04 좋아요·정렬·검색 절)과 맞춘다.
import type { PostSort } from "../types";

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 100;

// 주소의 sort 값. 모르는 값은 기본값(latest)으로 본다
export function parseSort(value: string | null): PostSort {
  return value === "popular" ? "popular" : "latest";
}

// 검색어 검사. 앞뒤 공백을 뺀 뒤 글자 수(코드 포인트)로 센다 (서버와 같은 기준)
// 맞으면 null, 아니면 화면에 보일 문구를 돌려준다
export function searchError(raw: string): string | null {
  const length = [...raw.trim()].length;
  if (length < SEARCH_MIN) return `검색어는 ${SEARCH_MIN}자 이상 입력하세요.`;
  if (length > SEARCH_MAX) return `검색어는 ${SEARCH_MAX}자 이하로 입력하세요.`;
  return null;
}

export interface ListParams {
  page?: number;
  sort?: PostSort;
  q?: string;
  // 게시판 slug (2026-12-17). 없으면 전체 게시판
  board?: string;
}

// 빈 값(undefined, 빈 문자열)은 주소에서 뺀다. 기본값인 정렬(latest)과 1페이지도 뺀다
export function listSearchParams(params: ListParams): URLSearchParams {
  const search = new URLSearchParams();
  if (params.board) search.set("board", params.board);
  if (params.q) search.set("q", params.q);
  if (params.sort === "popular") search.set("sort", "popular");
  if (params.page && params.page > 1) search.set("page", String(params.page));
  return search;
}

export function listHref(base: string, params: ListParams): string {
  const query = listSearchParams(params).toString();
  return query ? `${base}?${query}` : base;
}
