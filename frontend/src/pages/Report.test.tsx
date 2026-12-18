// 신고 화면 테스트 (2026-12-17): 활성 회원에게만 보이고, 본인 글에는 숨긴다.
// 기타 사유는 상세 내용이 필요하고, 접수하면 서버에 신고를 보낸다. API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { AuthSession, Post } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPost: vi.fn(),
  getComments: vi.fn(async () => ({ items: [], total: 0 })),
  createReport: vi.fn(),
}));

const mocked = vi.mocked(api);

function post(over: Partial<Post> = {}): Post {
  return {
    id: 1,
    title: "신고 대상 글",
    content: "본문",
    createdAt: "2026-12-17T10:00:00",
    updatedAt: "2026-12-17T10:00:00",
    author: { id: 2, username: "writer", nickname: "작성자" },
    likeCount: 0,
    likedByMe: false,
    ...over,
  } as Post;
}

function session(status: "ACTIVE" | "SUSPENDED" = "ACTIVE"): AuthSession {
  return {
    user: { id: 7, username: "me", email: "me@example.com", role: "USER", status },
    csrfToken: "csrf-token",
    adminTerm: { active: false },
  } as unknown as AuthSession;
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  window.history.pushState({}, "", "/posts/1");
});

test("활성 회원은 다른 사람의 글에서 신고 버튼을 보고, 접수하면 서버에 신고를 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPost.mockResolvedValue(post());
  mocked.createReport.mockResolvedValue({ id: 1, status: "OPEN" } as never);
  render(<App />);

  const main = await screen.findByRole("main");
  fireEvent.click(await within(main).findByRole("button", { name: "신고" }));
  const form = screen.getByRole("form", { name: "신고 양식" });
  fireEvent.change(within(form).getByRole("combobox"), { target: { value: "ABUSE" } });
  fireEvent.click(within(form).getByRole("button", { name: "신고 접수" }));

  await waitFor(() => expect(screen.getByText("신고가 접수되었습니다. 관리자가 확인합니다.")).toBeInTheDocument());
  expect(mocked.createReport).toHaveBeenCalledWith({
    targetType: "POST",
    targetId: 1,
    reason: "ABUSE",
    detail: undefined,
  });
});

test("기타 사유는 상세 내용이 없으면 보내지 않는다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPost.mockResolvedValue(post());
  render(<App />);

  const main = await screen.findByRole("main");
  fireEvent.click(await within(main).findByRole("button", { name: "신고" }));
  const form = screen.getByRole("form", { name: "신고 양식" });
  fireEvent.change(within(form).getByRole("combobox"), { target: { value: "OTHER" } });
  fireEvent.click(within(form).getByRole("button", { name: "신고 접수" }));

  expect(await screen.findByText("기타 사유는 상세 내용을 적어 주세요.")).toBeInTheDocument();
  expect(mocked.createReport).not.toHaveBeenCalled();
});

test("본인 글에는 신고 버튼이 없다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPost.mockResolvedValue(post({ author: { id: 7, username: "me", nickname: "나" } }));
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByText("신고 대상 글")).toBeInTheDocument();
  expect(within(main).queryByRole("button", { name: "신고" })).toBeNull();
});

test("정지된 회원에게는 신고 버튼이 없다", async () => {
  mocked.fetchMe.mockResolvedValue(session("SUSPENDED"));
  mocked.getPost.mockResolvedValue(post());
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByText("신고 대상 글")).toBeInTheDocument();
  expect(within(main).queryByRole("button", { name: "신고" })).toBeNull();
});

test("다른 회원의 댓글에도 신고 버튼이 있고, 신고하면 댓글 번호로 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPost.mockResolvedValue(post());
  mocked.getComments.mockResolvedValue({
    items: [
      {
        id: 5,
        postId: 1,
        content: "신고할 댓글",
        createdAt: "2026-12-17T10:00:00",
        author: { id: 3, username: "c", nickname: "댓글쓴이" },
      },
    ],
    total: 1,
  } as never);
  mocked.createReport.mockResolvedValue({ id: 2, status: "OPEN" } as never);
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByText("신고할 댓글")).toBeInTheDocument();
  // 글 신고 버튼과 댓글 신고 버튼 두 개
  const buttons = within(main).getAllByRole("button", { name: "신고" });
  expect(buttons).toHaveLength(2);
  fireEvent.click(buttons[1]);
  const form = screen.getByRole("form", { name: "신고 양식" });
  fireEvent.click(within(form).getByRole("button", { name: "신고 접수" }));

  await waitFor(() =>
    expect(mocked.createReport).toHaveBeenCalledWith(expect.objectContaining({ targetType: "COMMENT", targetId: 5 })),
  );
});

test("본인 댓글에는 댓글 신고 버튼이 없다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getPost.mockResolvedValue(post());
  mocked.getComments.mockResolvedValue({
    items: [
      {
        id: 6,
        postId: 1,
        content: "내 댓글",
        createdAt: "2026-12-17T10:00:00",
        author: { id: 7, username: "me", nickname: "나" },
      },
    ],
    total: 1,
  } as never);
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByText("내 댓글")).toBeInTheDocument();
  // 글 신고 버튼만 남는다
  expect(within(main).getAllByRole("button", { name: "신고" })).toHaveLength(1);
});
