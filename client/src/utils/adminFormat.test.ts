import { describe, expect, it } from "vitest";
import { memberLabel, postAuthorLabel } from "./adminFormat";

describe("memberLabel", () => {
  it("아이디가 있으면 아이디를 보인다", () => {
    expect(memberLabel({ id: 6, username: "임시관리자" })).toBe("임시관리자");
  });

  it("탈퇴 회원(아이디 NULL)은 번호를 붙인 대체 문구를 보인다", () => {
    expect(memberLabel({ id: 9, username: null })).toBe("탈퇴한 회원 (#9)");
  });
});

describe("postAuthorLabel", () => {
  it("비회원 글은 닉네임과 부분 IP를 함께 보여 준다", () => {
    expect(postAuthorLabel({ authorUsername: null, isGuest: true, guestNickname: "익명이", guestIpMasked: "203.0.*.*" })).toBe(
      "익명이 (비회원) · 203.0.*.*",
    );
  });

  it("닉네임이 없으면 '비회원', 부분 IP가 없으면 IP를 붙이지 않는다", () => {
    expect(postAuthorLabel({ authorUsername: null, isGuest: true, guestNickname: null, guestIpMasked: null })).toBe("비회원");
  });

  it("회원 글은 아이디를, 작성자 연결이 없으면 '탈퇴한 회원'을 쓴다", () => {
    expect(postAuthorLabel({ authorUsername: "writer", isGuest: false, guestNickname: null, guestIpMasked: null })).toBe("writer");
    expect(postAuthorLabel({ authorUsername: null, isGuest: false, guestNickname: null, guestIpMasked: null })).toBe("탈퇴한 회원");
  });
});
