// 게시판 글쓰기 폼은 로그인한 활성 회원에게만 보인다. API는 모두 목으로 바꾼다.
import { render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  window.history.pushState({}, "", "/posts");
});

test("비로그인 상태에는 글쓰기 폼을 숨기고 로그인 안내와 링크를 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  expect(await screen.findByText(/글쓰기는 로그인 후 이용할 수 있습니다/)).toBeInTheDocument();
  // 헤더에도 로그인 링크가 있으므로 본문 안의 링크로 범위를 좁힌다
  expect(within(screen.getByRole("main")).getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  expect(screen.queryByRole("button", { name: "글쓰기" })).toBeNull();
  expect(screen.queryByRole("textbox", { name: "제목" })).toBeNull();
});

test("로그인한 활성 회원에게는 글쓰기 폼을 보여 준다", async () => {
  mocked.fetchMe.mockResolvedValue({
    user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  });
  render(<App />);
  expect(await screen.findByRole("button", { name: "글쓰기" })).toBeInTheDocument();
  expect(screen.queryByText(/글쓰기는 로그인 후 이용할 수 있습니다/)).toBeNull();
});
