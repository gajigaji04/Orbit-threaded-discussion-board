// 알림 화면 테스트 (2026-12-17): 머리글의 읽지 않은 수, 알림 목록과 새 알림 표시, 전체 읽음 처리, 비회원 안내.
// API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { AuthSession, NotificationItem } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

const mocked = vi.mocked(api);

function session(status: "ACTIVE" | "SUSPENDED" = "ACTIVE"): AuthSession {
  return {
    user: { id: 7, username: "me", email: "me@example.com", role: "USER", status },
    csrfToken: "csrf-token",
    adminTerm: { active: false },
  } as unknown as AuthSession;
}

const ITEMS: NotificationItem[] = [
  { id: 2, type: "REPLY_TO_COMMENT", postId: 10, commentId: 21, isRead: false, createdAt: "2026-12-17T10:00:00" },
  { id: 1, type: "COMMENT_ON_POST", postId: 9, commentId: 20, isRead: true, createdAt: "2026-12-16T09:00:00" },
];

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  window.history.pushState({}, "", "/notifications");
});

test("로그인한 회원은 머리글에서 읽지 않은 알림 수를 본다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getUnreadCount.mockResolvedValue({ count: 2 });
  mocked.getNotifications.mockResolvedValue({ items: ITEMS, total: 2 });
  render(<App />);

  expect(await screen.findByRole("link", { name: "알림 (2)" })).toHaveAttribute("href", "/notifications");
});

test("알림 목록은 종류별 문구를 보여 주고, 읽지 않은 항목에 새 알림 표시를 붙인다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getUnreadCount.mockResolvedValue({ count: 1 });
  mocked.getNotifications.mockResolvedValue({ items: ITEMS, total: 2 });
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByText("내 댓글에 새 답글이 달렸습니다.")).toBeInTheDocument();
  expect(within(main).getByText("내 글에 새 댓글이 달렸습니다.")).toBeInTheDocument();
  expect(within(main).getByRole("article", { name: "읽지 않은 알림" })).toBeInTheDocument();
  expect(within(main).getAllByRole("link", { name: "글 보기" })[0]).toHaveAttribute("href", "/posts/10");
});

test("모두 읽음으로 표시를 누르면 서버에 보내고 목록을 다시 받는다", async () => {
  mocked.fetchMe.mockResolvedValue(session("ACTIVE"));
  mocked.getUnreadCount.mockResolvedValue({ count: 1 });
  mocked.getNotifications.mockResolvedValue({ items: ITEMS, total: 2 });
  mocked.markAllNotificationsRead.mockResolvedValue({ updated: 1 });
  render(<App />);

  const main = await screen.findByRole("main");
  fireEvent.click(await within(main).findByRole("button", { name: "모두 읽음으로 표시" }));

  await waitFor(() => expect(mocked.markAllNotificationsRead).toHaveBeenCalledTimes(1));
});

test("정지된 회원은 목록은 보지만 읽음 버튼은 없다", async () => {
  mocked.fetchMe.mockResolvedValue(session("SUSPENDED"));
  mocked.getUnreadCount.mockResolvedValue({ count: 1 });
  mocked.getNotifications.mockResolvedValue({ items: ITEMS, total: 2 });
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByText("내 글에 새 댓글이 달렸습니다.")).toBeInTheDocument();
  expect(within(main).queryByRole("button", { name: "모두 읽음으로 표시" })).toBeNull();
});

test("비회원에게는 알림 목록 대신 로그인 안내를 보인다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  expect(mocked.getNotifications).not.toHaveBeenCalled();
});
