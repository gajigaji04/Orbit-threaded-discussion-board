// 검색 화면 테스트: 검색어 규칙, 주소에 남는 검색어·정렬·페이지, 결과·빈 결과·오류 상태. API는 목으로 바꾼다.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { Post } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPostsPage: vi.fn(),
  getComments: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);

function post(over: Partial<Post> = {}): Post {
  return {
    id: 2,
    title: "테스트 글",
    content: "본문",
    createdAt: "2026-12-05T10:00:00",
    updatedAt: "2026-12-05T10:00:00",
    author: { id: 3, username: "writer", nickname: "작성자" },
    likeCount: 0,
    likedByMe: false,
    ...over,
  };
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  window.history.pushState({}, "", "/search");
});

test("검색어가 없으면 안내만 보이고 서버에 묻지 않는다", async () => {
  render(<App />);
  expect(await screen.findByText(/검색어를 입력하세요/)).toBeInTheDocument();
  expect(mocked.getPostsPage).not.toHaveBeenCalled();
});

test("한 글자 검색어는 서버에 보내지 않고 안내한다", async () => {
  render(<App />);
  fireEvent.change(await screen.findByRole("searchbox", { name: "검색어" }), { target: { value: " a " } });
  fireEvent.click(screen.getByRole("button", { name: "검색" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("검색어는 2자 이상 입력하세요.");
  expect(mocked.getPostsPage).not.toHaveBeenCalled();
  expect(window.location.search).toBe("");
});

test("검색어를 제출하면 q로 조회하고 주소와 결과 건수, 목록을 보여 준다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  render(<App />);
  fireEvent.change(await screen.findByRole("searchbox", { name: "검색어" }), { target: { value: "  테스트  " } });
  fireEvent.click(screen.getByRole("button", { name: "검색" }));

  expect(await screen.findByText("검색 결과 1건")).toBeInTheDocument();
  expect(mocked.getPostsPage).toHaveBeenCalledWith(expect.objectContaining({ q: "테스트", page: 1 }));
  expect(screen.getByRole("link", { name: "테스트 글" })).toHaveAttribute("href", "/posts/2");
  expect(new URLSearchParams(window.location.search).get("q")).toBe("테스트");
});

test("인기순 탭은 검색어를 유지한 채 sort=popular로 다시 조회한다", async () => {
  window.history.pushState({}, "", "/search?q=테스트");
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  render(<App />);
  const tab = await screen.findByRole("link", { name: "인기순" });
  expect(tab.getAttribute("href")).toBe(`/search?${new URLSearchParams({ q: "테스트", sort: "popular" })}`);

  fireEvent.click(tab);

  await waitFor(() =>
    expect(mocked.getPostsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "테스트", sort: "popular", page: 1 }),
    ),
  );
});

test("결과가 없으면 빈 결과 안내를 보여 준다", async () => {
  window.history.pushState({}, "", "/search?q=없는말");
  mocked.getPostsPage.mockResolvedValue({ items: [], total: 0 });
  render(<App />);
  expect(await screen.findByText("검색 결과가 없습니다.")).toBeInTheDocument();
  expect(screen.getByText("검색 결과 0건")).toBeInTheDocument();
});

test("검색이 실패하면 오류를 보여 준다", async () => {
  window.history.pushState({}, "", "/search?q=테스트");
  // 4xx는 재시도하지 않으므로 테스트가 빨리 끝난다
  mocked.getPostsPage.mockRejectedValue({ response: { status: 400, data: { error: "bad" } } });
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("검색 결과를 불러오지 못했습니다.");
});

test("주소의 검색어가 규칙에 맞지 않으면 조회하지 않는다", async () => {
  window.history.pushState({}, "", "/search?q=a");
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("검색어는 2자 이상 입력하세요.");
  expect(mocked.getPostsPage).not.toHaveBeenCalled();
});
