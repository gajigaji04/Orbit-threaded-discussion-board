import { describe, expect, it } from "vitest";
import { deleteLogLabel, memberLabel, postAuthorLabel } from "./adminFormat";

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
    expect(
      postAuthorLabel({ authorUsername: null, isGuest: true, guestNickname: "익명이", guestIpMasked: "203.0.*.*" }),
    ).toBe("익명이 (비회원) · 203.0.*.*");
  });

  it("닉네임이 없으면 '비회원', 부분 IP가 없으면 IP를 붙이지 않는다", () => {
    expect(postAuthorLabel({ authorUsername: null, isGuest: true, guestNickname: null, guestIpMasked: null })).toBe(
      "비회원",
    );
  });

  it("회원 글은 아이디를, 작성자는 있는데 아이디가 없으면 '탈퇴한 회원'을 쓴다", () => {
    expect(postAuthorLabel({ authorUsername: "writer", authorId: 3, isGuest: false })).toBe("writer");
    expect(postAuthorLabel({ authorUsername: null, authorId: 3, isGuest: false })).toBe("탈퇴한 회원");
  });

  it("작성자 연결도 비회원 표시도 없는 기존 글은 '작성자 정보 없음' (docs/10 3-14절)", () => {
    expect(postAuthorLabel({ authorUsername: null, authorId: null, isGuest: false })).toBe("작성자 정보 없음");
  });

  it("삭제된 비회원 글은 닉네임을 보이지 않는다", () => {
    expect(
      postAuthorLabel({
        authorUsername: null,
        authorId: null,
        isGuest: true,
        guestNickname: "남은닉",
        deletedAt: "2026-12-18 10:00:00",
      }),
    ).toBe("삭제된 비회원 글");
  });
});

describe("deleteLogLabel", () => {
  it("로그가 없으면 삭제자를 추정하지 않는다", () => {
    expect(deleteLogLabel(null)).toBe("삭제 기록 없음");
  });

  it("관리자 삭제는 아이디, 사유, 시각을 보인다", () => {
    expect(
      deleteLogLabel({
        actorType: "USER",
        adminUserId: 6,
        adminUsername: "관리자1",
        reason: "광고",
        createdAt: "2026-12-18 10:20:30",
      }),
    ).toBe("삭제: 관리자1 · 사유: 광고 · 2026-12-18 10:20");
  });

  it("탈퇴한 관리자는 번호로, CLI·시스템은 행위자 이름으로 보인다", () => {
    expect(
      deleteLogLabel({
        actorType: "USER",
        adminUserId: 9,
        adminUsername: null,
        reason: "r",
        createdAt: "2026-12-18 10:20:30",
      }),
    ).toBe("삭제: 탈퇴한 회원 (#9) · 사유: r · 2026-12-18 10:20");
    expect(
      deleteLogLabel({
        actorType: "CLI",
        adminUserId: null,
        adminUsername: null,
        reason: "r",
        createdAt: "2026-12-18 10:20:30",
      }),
    ).toBe("삭제: CLI · 사유: r · 2026-12-18 10:20");
  });
});
