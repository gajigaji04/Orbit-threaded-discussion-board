import { PAGE_SIZE, parsePage, totalPages } from "./pagination";
import { getErrorMessage } from "./apiError";
import { formatDate } from "./formatDate";

test("parsePage는 잘못된 값을 1페이지로 본다", () => {
  expect(parsePage(null)).toBe(1);
  expect(parsePage("0")).toBe(1);
  expect(parsePage("-3")).toBe(1);
  expect(parsePage("abc")).toBe(1);
  expect(parsePage("2.5")).toBe(1);
  expect(parsePage("4")).toBe(4);
});

test("totalPages는 최소 1을 돌려준다", () => {
  expect(totalPages(0)).toBe(1);
  expect(totalPages(PAGE_SIZE)).toBe(1);
  expect(totalPages(PAGE_SIZE + 1)).toBe(2);
  expect(totalPages(41)).toBe(3);
});

test("getErrorMessage는 code가 알려진 값일 때만 한국어 문구를 고른다", () => {
  const fallback = "기본 문구";
  expect(getErrorMessage({ response: { data: { code: "POST_DELETED" } } }, fallback)).toBe(
    "삭제된 게시글입니다.",
  );
  expect(getErrorMessage({ response: { data: { error: "Post is deleted" } } }, fallback)).toBe(fallback);
  expect(getErrorMessage(new Error("network"), fallback)).toBe(fallback);
});

test("formatDate는 빈 값을 빈 문자열로, 잘못된 날짜는 원문으로 돌려준다", () => {
  expect(formatDate(null)).toBe("");
  expect(formatDate(undefined)).toBe("");
  expect(formatDate("not-a-date")).toBe("not-a-date");
  expect(formatDate("2026-12-04T09:05:00")).toBe("2026.12.04 09:05");
});
