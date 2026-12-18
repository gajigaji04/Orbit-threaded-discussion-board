// 작성자 표시명: 회원, 탈퇴, 비회원(닉네임 기본값 ㅇㅇ, 부분 IP 옆 표기), 연결 없는 기존 글
import { describe, expect, it } from "vitest";
import { authorName } from "./authorLabel";

describe("authorName", () => {
  it("회원 글은 닉네임을 쓴다", () => {
    expect(authorName({ author: { id: 1, username: "u", nickname: "닉" }, authorStatus: "ACTIVE" })).toBe("닉");
  });

  it("비회원 글은 닉네임 옆에 부분 IP를 붙이고, 닉네임이 없으면 ㅇㅇ을 쓴다", () => {
    expect(
      authorName({ author: null, authorStatus: "GUEST", guestNickname: "익명이", guestIpMasked: "203.0.*.*" }),
    ).toBe("익명이 (203.0.*.*)");
    expect(authorName({ author: null, authorStatus: "GUEST", guestNickname: null, guestIpMasked: "203.0.*.*" })).toBe(
      "ㅇㅇ (203.0.*.*)",
    );
    expect(authorName({ author: null, authorStatus: "GUEST", guestNickname: null })).toBe("ㅇㅇ");
  });

  it("탈퇴 회원과 작성자 연결이 없는 기존 글은 기존 문구를 쓴다", () => {
    expect(authorName({ author: null, authorStatus: "WITHDRAWN" })).toBe("탈퇴한 회원");
    expect(authorName({ author: null, authorStatus: "NONE" })).toBe("작성자 정보 없음");
  });
});
