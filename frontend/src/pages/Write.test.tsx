// 글쓰기 화면: 로그인한 활성 회원은 회원 글, 로그인하지 않은 방문자는 비회원 글(닉네임·비밀번호)을 쓴다. API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
  createPost: vi.fn(async (input: { title: string; content: string }) => ({
    id: 9,
    title: input.title,
    content: input.content,
    createdAt: "2026-12-05T10:00:00",
    updatedAt: "2026-12-05T10:00:00",
  })),
}));

const mocked = vi.mocked(api);

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  window.history.pushState({}, "", "/write");
});

test("비로그인 방문자는 비회원 글쓰기 폼(닉네임·비밀번호)을 보고 로그인 안내 링크도 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  expect(await screen.findByText(/로그인하지 않아도 글을 쓸 수 있습니다/)).toBeInTheDocument();
  // 헤더에도 로그인 링크가 있으므로 본문 안의 링크로 범위를 좁힌다
  expect(within(screen.getByRole("main")).getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  expect(screen.getByRole("button", { name: "글쓰기" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "닉네임" })).toBeInTheDocument();
  expect(screen.getByLabelText("비밀번호")).toHaveAttribute("type", "password");
});

test("비회원 글쓰기는 닉네임과 비밀번호를 함께 보내고, 쓴 뒤 입력란을 비우고 올린 글 링크를 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  fireEvent.change(await screen.findByRole("textbox", { name: "제목" }), { target: { value: "익명 글" } });
  fireEvent.change(screen.getByRole("textbox", { name: "내용" }), { target: { value: "본문" } });
  fireEvent.change(screen.getByRole("textbox", { name: "닉네임" }), { target: { value: "익명이" } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw-1234" } });
  fireEvent.click(screen.getByRole("button", { name: "글쓰기" }));

  await waitFor(() =>
    expect(mocked.createPost).toHaveBeenCalledWith({
      title: "익명 글",
      content: "본문",
      password: "pw-1234",
      nickname: "익명이",
    }),
  );
  await waitFor(() => expect(screen.getByRole("textbox", { name: "제목" })).toHaveValue(""));
  expect(screen.getByLabelText("비밀번호")).toHaveValue("");
  expect(screen.getByRole("link", { name: "올린 글 보기" })).toHaveAttribute("href", "/posts/9");
});

test("비회원 글쓰기는 비밀번호가 4자 미만이면 서버에 보내지 않고 안내한다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  fireEvent.change(await screen.findByRole("textbox", { name: "제목" }), { target: { value: "글" } });
  fireEvent.change(screen.getByRole("textbox", { name: "내용" }), { target: { value: "본문" } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "글쓰기" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("비밀번호는 4자 이상 입력하세요.");
  expect(mocked.createPost).not.toHaveBeenCalled();
});

test("본문 서식 도구는 선택한 글을 굵게 문법으로 감싼다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  const body = (await screen.findByRole("textbox", { name: "내용" })) as HTMLTextAreaElement;
  fireEvent.change(body, { target: { value: "가나다" } });
  body.setSelectionRange(1, 2);
  fireEvent.click(within(screen.getByRole("toolbar", { name: "본문 서식" })).getByRole("button", { name: "굵게" }));

  expect(body).toHaveValue("가**나**다");
});

test("로그인한 활성 회원에게는 글쓰기 폼을 보여 주고 비회원 입력란은 보이지 않는다", async () => {
  mocked.fetchMe.mockResolvedValue({
    user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  });
  render(<App />);
  expect(await screen.findByRole("button", { name: "글쓰기" })).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "닉네임" })).toBeNull();
});

test("정지된 회원에게는 글쓰기 폼 대신 안내를 보여 준다", async () => {
  mocked.fetchMe.mockResolvedValue({
    user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "SUSPENDED" },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  });
  render(<App />);
  expect(await screen.findByText("정지된 계정은 글을 쓸 수 없습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "제목" })).toBeNull();
});
