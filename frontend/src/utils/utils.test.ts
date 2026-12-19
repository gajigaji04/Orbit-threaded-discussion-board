import { PAGE_SIZE, parsePage, totalPages } from "./pagination";
import { getErrorMessage, getErrorStatus } from "./apiError";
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
  expect(getErrorMessage({ response: { data: { code: "POST_DELETED" } } }, fallback)).toBe("삭제된 게시글입니다.");
  expect(getErrorMessage({ response: { data: { error: "Post is deleted" } } }, fallback)).toBe(fallback);
  expect(getErrorMessage(new Error("network"), fallback)).toBe(fallback);
});

test("인증·권한 코드는 일반 화면에 맞는 한국어 문구로 바뀐다", () => {
  const fallback = "기본 문구";
  const pick = (code: string) => getErrorMessage({ response: { data: { code } } }, fallback);
  expect(pick("ACCOUNT_SUSPENDED")).toBe("정지된 계정입니다. 글과 댓글을 쓰거나 바꿀 수 없습니다.");
  expect(pick("NOT_AUTHOR")).toBe("작성자 본인만 수정하거나 삭제할 수 있습니다.");
  expect(pick("NOT_SELF")).toBe("본인 계정만 변경할 수 있습니다.");
  expect(pick("AUTH_REQUIRED")).toBe("로그인이 필요합니다. 다시 로그인해 주세요.");
  // 모르는 코드와 코드가 없는 응답은 기본 문구를 쓴다
  expect(pick("NO_SUCH_CODE")).toBe(fallback);
  expect(getErrorMessage({ response: { data: { error: "Forbidden" } } }, fallback)).toBe(fallback);
});

test("보이지 않는 문자가 든 아이디·이메일 오류는 한국어 문구로 바뀐다", () => {
  const fallback = "기본 문구";
  const pick = (code: string) => getErrorMessage({ response: { data: { code } } }, fallback);
  expect(pick("USERNAME_INVALID_CHARS")).toBe(
    "아이디에 사용할 수 없는 문자가 있습니다. 보이지 않는 문자나 이모지 조합 문자를 빼고 입력하세요.",
  );
  expect(pick("EMAIL_INVALID_CHARS")).toBe(
    "이메일에 사용할 수 없는 문자가 있습니다. 보이지 않는 문자를 빼고 입력하세요.",
  );
});

test("getErrorStatus는 HTTP 상태 코드를 돌려주고, 응답이 없으면 undefined", () => {
  expect(getErrorStatus({ response: { status: 404, data: {} } })).toBe(404);
  expect(getErrorStatus(new Error("network"))).toBeUndefined();
  expect(getErrorStatus(null)).toBeUndefined();
});

test("formatDate는 빈 값을 빈 문자열로, 잘못된 날짜는 원문으로 돌려준다", () => {
  expect(formatDate(null)).toBe("");
  expect(formatDate(undefined)).toBe("");
  expect(formatDate("not-a-date")).toBe("not-a-date");
  expect(formatDate("2026-12-04T09:05:00")).toBe("2026.12.04 09:05");
});

test("복구·비회원 잠금 코드는 한국어 문구로 바뀐다 (2026-12-19)", () => {
  const pick = (code: string) => getErrorMessage({ response: { data: { code } } }, "기본 문구");
  expect(pick("NOT_DELETED")).toBe("삭제되지 않은 항목입니다.");
  expect(pick("RESTORE_EXPIRED")).toBe("삭제 후 30일이 지나 복구할 수 없습니다.");
  expect(pick("GUEST_CONTENT_LOCKED")).toBe(
    "이 비회원 글은 비밀번호로 수정·삭제할 수 없습니다. 관리자에게 문의하세요.",
  );
});
