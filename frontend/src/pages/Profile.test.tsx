// 프로필 화면 테스트: 공개 정보, 본인 수정 폼, 정지 중 안내, 404, 입력 검사. API는 목으로 바꾼다.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import { validateProfileForm, BIO_MAX, NICKNAME_MAX } from "./Profile";
import type { AccountStatus } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getUserProfile: vi.fn(),
  updateProfile: vi.fn(),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
  getComments: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);

const profile = { id: 7, username: "tester", nickname: "테스터", bio: "안녕하세요" };

function loginAs(id: number, status: AccountStatus) {
  mocked.fetchMe.mockResolvedValue({
    user: { id, username: "me", email: "me@example.com", role: "USER", status },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  });
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getUserProfile.mockResolvedValue(profile);
  window.history.pushState({}, "", "/users/7");
});

describe("validateProfileForm", () => {
  test("닉네임과 자기소개 길이 한도를 검사한다", () => {
    expect(validateProfileForm({ nickname: "가".repeat(NICKNAME_MAX), bio: "" })).toBeNull();
    expect(validateProfileForm({ nickname: "가".repeat(NICKNAME_MAX + 1), bio: "" })).toBe(
      `닉네임은 ${NICKNAME_MAX}자 이하로 입력하세요.`,
    );
    expect(validateProfileForm({ nickname: "", bio: "나".repeat(BIO_MAX + 1) })).toBe(
      `자기소개는 ${BIO_MAX}자 이하로 입력하세요.`,
    );
  });

  test("빈 닉네임은 서버가 아이디로 바꾸므로 허용한다", () => {
    expect(validateProfileForm({ nickname: "   ", bio: "" })).toBeNull();
  });
});

test("비로그인 방문자는 공개 정보만 보고 수정 폼은 보지 못한다", async () => {
  render(<App />);
  expect(await screen.findByRole("heading", { name: "테스터" })).toBeInTheDocument();
  expect(screen.getByText("tester")).toBeInTheDocument();
  expect(screen.getByText("안녕하세요")).toBeInTheDocument();
  expect(screen.queryByRole("form", { name: "프로필 수정" })).toBeNull();
  // 이메일은 공개 화면에 없다
  expect(screen.queryByText(/@/)).toBeNull();
});

test("다른 로그인 회원은 수정 폼을 보지 못한다", async () => {
  loginAs(3, "ACTIVE");
  render(<App />);
  await screen.findByRole("heading", { name: "테스터" });
  expect(screen.queryByRole("form", { name: "프로필 수정" })).toBeNull();
});

test("본인은 저장된 값으로 시작하고, 수정하면 닉네임과 자기소개만 보낸다", async () => {
  loginAs(7, "ACTIVE");
  mocked.updateProfile.mockResolvedValue({ ...profile, nickname: "새닉", bio: "새 소개" });
  render(<App />);
  const form = await screen.findByRole("form", { name: "프로필 수정" });
  const nickname = screen.getByLabelText("닉네임") as HTMLInputElement;
  const bio = screen.getByLabelText(/자기소개/) as HTMLTextAreaElement;
  expect(nickname.value).toBe("테스터");
  expect(bio.value).toBe("안녕하세요");

  fireEvent.change(nickname, { target: { value: "  새닉  " } });
  fireEvent.change(bio, { target: { value: "새 소개" } });
  fireEvent.submit(form);

  await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith(7, { nickname: "새닉", bio: "새 소개" }));
  expect(await screen.findByRole("status")).toHaveTextContent("프로필을 저장했습니다.");
});

test("자기소개가 300자를 넘으면 서버를 부르지 않고 안내한다", async () => {
  loginAs(7, "ACTIVE");
  render(<App />);
  await screen.findByRole("form", { name: "프로필 수정" });
  fireEvent.change(screen.getByLabelText(/자기소개/), { target: { value: "나".repeat(BIO_MAX + 1) } });
  fireEvent.submit(screen.getByRole("form", { name: "프로필 수정" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(`자기소개는 ${BIO_MAX}자 이하로 입력하세요.`);
  expect(mocked.updateProfile).not.toHaveBeenCalled();
});

test("정지 중인 본인에게는 수정 폼 대신 안내가 보인다", async () => {
  loginAs(7, "SUSPENDED");
  render(<App />);
  await screen.findByRole("heading", { name: "테스터" });
  expect(screen.queryByRole("form", { name: "프로필 수정" })).toBeNull();
  expect(screen.getByText(/정지 중에는 프로필을 수정할 수 없습니다/)).toBeInTheDocument();
});

test("없는 회원은 404 안내를 보여 준다", async () => {
  mocked.getUserProfile.mockRejectedValue({ response: { status: 404 } });
  render(<App />);
  expect(await screen.findByText("회원을 찾을 수 없습니다.")).toBeInTheDocument();
});
