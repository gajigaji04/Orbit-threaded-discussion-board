// 로그인 후 원래 화면으로 돌아가기 (2026-12-18). 로그인 전 위치는 history 상태(usr.from)로 넘긴다.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);
const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } });

// react-router는 location.state를 history.state.usr에 둔다
function goTo(path: string, from?: string) {
  window.history.pushState(from === undefined ? {} : { usr: { from } }, "", path);
}

async function fillAndSubmit() {
  fireEvent.change(await screen.findByLabelText("이메일"), { target: { value: "a@example.com" } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw-123456" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  mocked.fetchMe.mockRejectedValue(httpError(401, { error: "Unauthorized" }));
});

describe("회원 로그인 후 돌아가기", () => {
  test("로그인 전에 보던 검색 화면(검색어 포함)으로 돌아간다", async () => {
    mocked.login.mockResolvedValue({
      user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
    });
    goTo("/login", "/search?q=abc");
    render(<App />);
    await fillAndSubmit();
    await waitFor(() => expect(window.location.pathname).toBe("/search"));
    expect(window.location.search).toBe("?q=abc");
  });

  test("돌아갈 곳이 없으면 홈으로 간다", async () => {
    mocked.login.mockResolvedValue({
      user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
    });
    goTo("/login");
    render(<App />);
    await fillAndSubmit();
    await waitFor(() => expect(window.location.pathname).toBe("/"));
  });

  test("외부 주소가 들어 있으면 무시하고 홈으로 간다", async () => {
    mocked.login.mockResolvedValue({
      user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
    });
    goTo("/login", "//evil.example");
    render(<App />);
    await fillAndSubmit();
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(window.location.host).not.toContain("evil");
  });
});

describe("관리자 로그인 후 돌아가기", () => {
  test("관리자는 가드가 보낸 관리자 화면(회원 목록)으로 돌아간다", async () => {
    mocked.login.mockResolvedValue({
      user: { id: 9, username: "admin", email: "a@example.com", role: "ADMIN", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: "2099-01-01 00:00:00", remainingDays: 10000, pendingNomination: null },
    } as never);
    goTo("/admin/login", "/admin/members");
    render(<App />);
    await fillAndSubmit();
    await waitFor(() => expect(window.location.pathname).toBe("/admin/members"));
  });
});
