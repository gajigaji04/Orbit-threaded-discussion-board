import { describe, expect, it } from "vitest";
import { memberLabel } from "./adminFormat";

describe("memberLabel", () => {
  it("아이디가 있으면 아이디를 보인다", () => {
    expect(memberLabel({ id: 6, username: "임시관리자" })).toBe("임시관리자");
  });

  it("탈퇴 회원(아이디 NULL)은 번호를 붙인 대체 문구를 보인다", () => {
    expect(memberLabel({ id: 9, username: null })).toBe("탈퇴한 회원 (#9)");
  });
});
