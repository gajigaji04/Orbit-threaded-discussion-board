// 게시판 화면 테스트 (2026-12-17): 글쓰기의 게시판 선택은 내가 쓸 수 있는 게시판만 보이고,
// 게시판 목록은 주소의 board로 글을 거른다. API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { AuthSession, Board } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getBoards: vi.fn(),
  getPostsPage: vi.fn(),
  createPost: vi.fn(),
  createBoard: vi.fn(),
}));

const mocked = vi.mocked(api);

const BOARDS: Board[] = [
  { id: 2, slug: "notice", name: "공지", description: null, writeRole: "ADMIN" },
  { id: 1, slug: "free", name: "자유 게시판", description: null, writeRole: "ANY" },
];

function session(role: "USER" | "ADMIN"): AuthSession {
  return {
    user: { id: 7, username: "me", email: "me@example.com", role, status: "ACTIVE" },
    csrfToken: "csrf-token",
    adminTerm: { active: false },
  } as unknown as AuthSession;
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  mocked.getBoards.mockResolvedValue(BOARDS);
  mocked.getPostsPage.mockResolvedValue({ items: [], total: 0 });
});

test("일반 회원의 글쓰기에는 공지가 보이지 않는다 (게시판 선택도 숨긴다: 쓸 곳이 하나뿐)", async () => {
  mocked.fetchMe.mockResolvedValue(session("USER"));
  window.history.pushState({}, "", "/write");
  render(<App />);

  await screen.findByRole("textbox", { name: "제목" });
  expect(screen.queryByRole("combobox", { name: "게시판" })).toBeNull();
  expect(screen.queryByRole("option", { name: "공지" })).toBeNull();
});

test("관리자의 글쓰기는 공지를 고를 수 있고, 고른 게시판 번호를 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ADMIN"));
  mocked.createPost.mockResolvedValue({
    id: 9,
    title: "공지 제목",
    content: "본문",
    createdAt: "",
    updatedAt: "",
  } as never);
  window.history.pushState({}, "", "/write");
  render(<App />);

  const select = await screen.findByRole("combobox", { name: "게시판" });
  expect(within(select).getByRole("option", { name: "공지" })).toBeInTheDocument();
  fireEvent.change(select, { target: { value: "2" } });
  fireEvent.change(screen.getByRole("textbox", { name: "제목" }), { target: { value: "공지 제목" } });
  fireEvent.change(screen.getByRole("textbox", { name: "내용" }), { target: { value: "본문" } });
  fireEvent.click(screen.getByRole("button", { name: "글쓰기" }));

  await waitFor(() =>
    expect(mocked.createPost).toHaveBeenCalledWith({ title: "공지 제목", content: "본문", boardId: 2 }),
  );
});

test("비회원의 글쓰기는 자유 게시판 번호(1)를 보낸다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.createPost.mockResolvedValue({ id: 3, title: "t", content: "c", createdAt: "", updatedAt: "" } as never);
  window.history.pushState({}, "", "/write");
  render(<App />);

  fireEvent.change(await screen.findByRole("textbox", { name: "제목" }), { target: { value: "비회원 글" } });
  fireEvent.change(screen.getByRole("textbox", { name: "내용" }), { target: { value: "본문" } });
  fireEvent.change(screen.getByPlaceholderText("비밀번호 (4자 이상, 수정·삭제 때 필요)"), {
    target: { value: "guest-1234" },
  });
  fireEvent.click(screen.getByRole("button", { name: "글쓰기" }));

  await waitFor(() => expect(mocked.createPost).toHaveBeenCalled());
  expect(mocked.createPost.mock.calls[0][0]).toMatchObject({ title: "비회원 글", boardId: 1 });
});

test("게시판 목록: 주소의 board로 그 게시판의 글만 요청하고, 탭이 현재 게시판을 표시한다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  window.history.pushState({}, "", "/posts?board=notice");
  render(<App />);

  const nav = await screen.findByRole("navigation", { name: "게시판 선택" });
  expect(within(nav).getByRole("link", { name: "공지" })).toHaveAttribute("aria-current", "true");
  await waitFor(() => expect(mocked.getPostsPage).toHaveBeenLastCalledWith(expect.objectContaining({ boardId: 2 })));
});

test("게시판 목록: 전체 탭은 boardId 없이 요청한다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  window.history.pushState({}, "", "/posts");
  render(<App />);

  const nav = await screen.findByRole("navigation", { name: "게시판 선택" });
  expect(within(nav).getByRole("link", { name: "전체" })).toHaveAttribute("aria-current", "true");
  await waitFor(() => expect(mocked.getPostsPage).toHaveBeenCalled());
  expect(mocked.getPostsPage.mock.calls[0]?.[0]?.boardId).toBeUndefined();
});

test("게시판 만들기: 이름을 적으면 서버에 보내고, 이름이 비면 보내지 않는다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.createBoard.mockResolvedValue({
    id: 5,
    slug: "u1",
    name: "새 게시판",
    description: null,
    writeRole: "ANY",
  } as never);
  window.history.pushState({}, "", "/posts");
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "게시판 만들기" }));
  const form = screen.getByRole("form", { name: "게시판 만들기 양식" });
  fireEvent.click(within(form).getByRole("button", { name: "만들기" }));
  expect(await within(form).findByText("게시판 이름을 입력하세요.")).toBeInTheDocument();
  expect(mocked.createBoard).not.toHaveBeenCalled();

  fireEvent.change(within(form).getByRole("textbox", { name: /게시판 이름/ }), { target: { value: "새 게시판" } });
  fireEvent.change(within(form).getByRole("textbox", { name: /닉네임/ }), { target: { value: "익명이" } });
  fireEvent.click(within(form).getByRole("button", { name: "만들기" }));

  await waitFor(() =>
    expect(mocked.createBoard).toHaveBeenCalledWith({ name: "새 게시판", description: undefined, nickname: "익명이" }),
  );
});
