// 좋아요 화면 테스트: 비회원·활성 회원·정지 회원의 버튼 상태, 중복 클릭 방지, 실패 문구, 목록과 상세 캐시 맞춤.
// API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { AuthSession, Post } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPostsPage: vi.fn(),
  getPost: vi.fn(),
  getComments: vi.fn(async () => ({ items: [], total: 0 })),
  likePost: vi.fn(),
  unlikePost: vi.fn(),
}));

const mocked = vi.mocked(api);

function post(over: Partial<Post> = {}): Post {
  return {
    id: 1,
    title: "첫 글",
    content: "본문",
    createdAt: "2026-12-05T10:00:00",
    updatedAt: "2026-12-05T10:00:00",
    author: { id: 2, username: "writer", nickname: "작성자" },
    likeCount: 3,
    likedByMe: false,
    ...over,
  };
}

function session(status: "ACTIVE" | "SUSPENDED"): AuthSession {
  return {
    user: { id: 7, username: "me", email: "me@example.com", role: "USER", status },
    csrfToken: "csrf-token",
    adminTerm: { active: false },
  } as unknown as AuthSession;
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  window.history.pushState({}, "", "/posts");
});

test("비회원은 좋아요 수만 보고, 누를 수 있는 버튼 대신 로그인 링크를 본다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  render(<App />);
  const main = await screen.findByRole("main");
  expect(await within(main).findByText("좋아요 3")).toBeInTheDocument();
  expect(within(main).queryByRole("button", { name: "좋아요 3" })).toBeNull();
  expect(within(main).getByRole("link", { name: "로그인하고 좋아요 누르기" })).toHaveAttribute("href", "/login");
});

test("활성 회원이 좋아요를 누르면 서버 수치로 버튼이 바뀌고, 목록을 다시 받지 않는다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  mocked.likePost.mockResolvedValue({ liked: true, likeCount: 4 });
  render(<App />);
  const button = await screen.findByRole("button", { name: "좋아요 3" });
  expect(button).toHaveAttribute("aria-pressed", "false");

  fireEvent.click(button);

  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요 4" })).toHaveAttribute("aria-pressed", "true"));
  expect(mocked.likePost).toHaveBeenCalledWith("1");
  // 캐시의 수치만 바꾸고 목록은 다시 받지 않는다 (refetchType none)
  expect(mocked.getPostsPage).toHaveBeenCalledTimes(1);
});

test("좋아요를 이미 누른 상태에서 누르면 취소를 보내고 수가 줄어든다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPostsPage.mockResolvedValue({ items: [post({ likeCount: 4, likedByMe: true })], total: 1 });
  mocked.unlikePost.mockResolvedValue({ liked: false, likeCount: 3 });
  render(<App />);
  const button = await screen.findByRole("button", { name: "좋아요 4" });
  expect(button).toHaveAttribute("aria-pressed", "true");

  fireEvent.click(button);

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "좋아요 3" })).toHaveAttribute("aria-pressed", "false"),
  );
  expect(mocked.unlikePost).toHaveBeenCalledWith("1");
  expect(mocked.likePost).not.toHaveBeenCalled();
});

test("요청이 끝나기 전에는 버튼을 막아 두 번 눌러도 한 번만 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  let finish!: (value: { liked: boolean; likeCount: number }) => void;
  mocked.likePost.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  render(<App />);
  const button = await screen.findByRole("button", { name: "좋아요 3" });

  fireEvent.click(button);
  fireEvent.click(button);
  // 요청은 비동기로 시작하므로 첫 호출을 기다린 뒤 한 번뿐인지 본다
  await waitFor(() => expect(mocked.likePost).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요 3" })).toBeDisabled());

  finish({ liked: true, likeCount: 4 });
  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요 4" })).toBeEnabled());
});

test("좋아요가 실패하면 서버 문구를 보여 주고 수는 그대로 둔다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  mocked.likePost.mockRejectedValue({
    response: { status: 409, data: { error: "Post is deleted", code: "POST_DELETED" } },
  });
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "좋아요 3" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("삭제된 게시글입니다.");
  expect(screen.getByRole("button", { name: "좋아요 3" })).toHaveAttribute("aria-pressed", "false");
});

test("정지된 회원은 버튼을 보지 못하고 정지 안내만 본다", async () => {
  mocked.fetchMe.mockResolvedValue(session("SUSPENDED"));
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  render(<App />);
  const main = await screen.findByRole("main");
  expect(await within(main).findByText("정지 중에는 좋아요를 누를 수 없습니다.")).toBeInTheDocument();
  expect(within(main).queryByRole("button", { name: "좋아요 3" })).toBeNull();
  expect(mocked.likePost).not.toHaveBeenCalled();
});

test("글 상세에서도 활성 회원이 좋아요를 누르면 수가 바뀐다", async () => {
  window.history.pushState({}, "", "/posts/1");
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPost.mockResolvedValue(post());
  mocked.likePost.mockResolvedValue({ liked: true, likeCount: 4 });
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "좋아요 3" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요 4" })).toHaveAttribute("aria-pressed", "true"));
  expect(mocked.likePost).toHaveBeenCalledWith("1");
});
