// 작성자 표시명: 회원, 탈퇴, 비회원(닉네임 기본값 ㅇㅇ, IP 표시 없음), 연결 없는 기존 글
import { describe, expect, it } from "vitest";
import { authorName } from "./authorLabel";

describe("authorName", () => {
  it("회원 글은 닉네임을 쓴다", () => {
    expect(authorName({ author: { id: 1, username: "u", nickname: "닉" }, authorStatus: "ACTIVE" })).toBe("닉");
  });

  it("비회원 글은 닉네임만 쓰고, 닉네임이 없으면 ㅇㅇ을 쓴다 (IP 표시 없음)", () => {
    expect(authorName({ author: null, authorStatus: "GUEST", guestNickname: "익명이" })).toBe("익명이");
    expect(authorName({ author: null, authorStatus: "GUEST", guestNickname: null })).toBe("ㅇㅇ");
  });

  it("탈퇴 회원과 작성자 연결이 없는 기존 글은 기존 문구를 쓴다", () => {
    expect(authorName({ author: null, authorStatus: "WITHDRAWN" })).toBe("탈퇴한 회원");
    expect(authorName({ author: null, authorStatus: "NONE" })).toBe("작성자 정보 없음");
  });

  it("삭제된 비회원 글은 닉네임 없이 '삭제된 비회원 글'로 보인다 (docs/10 3-14절)", () => {
    expect(authorName({ author: null, authorStatus: "GUEST_DELETED" })).toBe("삭제된 비회원 글");
    expect(authorName({ author: null, authorStatus: "GUEST_DELETED", guestNickname: "남은닉" })).toBe(
      "삭제된 비회원 글",
    );
  });
});
