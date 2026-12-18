import { describe, expect, it } from "vitest";
import { adminReturnPath, fromState, safeReturnPath } from "./returnTo";

describe("safeReturnPath", () => {
  it("같은 사이트 경로와 검색어는 그대로 쓴다", () => {
    expect(safeReturnPath("/posts/12")).toBe("/posts/12");
    expect(safeReturnPath("/search?q=abc&sort=popular")).toBe("/search?q=abc&sort=popular");
  });

  it("외부 주소, 빈 값, 숫자, 로그인 화면으로 가는 값은 버린다 (순환 방지)", () => {
    for (const bad of [
      "//evil.example",
      "https://evil.example",
      "posts/1",
      "",
      null,
      3,
      "/login",
      "/login?x=1",
      "/signup",
      "/admin/login",
    ]) {
      expect(safeReturnPath(bad)).toBeNull();
    }
  });
});

describe("fromState", () => {
  it("위치 상태에서 안전한 from만 꺼낸다", () => {
    expect(fromState({ from: "/posts/3" })).toBe("/posts/3");
    expect(fromState({ from: "//evil" })).toBeNull();
    expect(fromState(null)).toBeNull();
  });
});

describe("adminReturnPath", () => {
  it("관리자 화면 경로만 돌아갈 곳으로 쓰고, 그 밖이면 /admin이다", () => {
    expect(adminReturnPath({ from: "/admin/members" })).toBe("/admin/members");
    expect(adminReturnPath({ from: "/posts/3" })).toBe("/admin");
    expect(adminReturnPath(null)).toBe("/admin");
  });
});
