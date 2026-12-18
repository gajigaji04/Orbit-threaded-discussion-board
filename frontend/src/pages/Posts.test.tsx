// 게시판 화면: 글쓰기 폼은 두지 않고 글쓰기 화면(/write)으로 가는 링크만 둔다. API는 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

test("게시판 화면에는 입력 폼이 없고 글쓰기 화면으로 가는 링크가 있다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  const main = await screen.findByRole("main");
  expect(within(main).getByRole("link", { name: "글쓰기" })).toHaveAttribute("href", "/write");
  expect(within(main).queryByRole("textbox", { name: "제목" })).toBeNull();
  expect(within(main).queryByRole("button", { name: "글쓰기" })).toBeNull();
});

function item(id: number, title: string) {
  return { id, title, content: "", createdAt: "2026-12-05T10:00:00", updatedAt: "2026-12-05T10:00:00", likeCount: 0 };
}

test("인기순 탭은 sort=popular로 받고, 행 번호를 순위로 매긴다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getPostsPage.mockResolvedValue({ items: [item(5, "가 글"), item(4, "나 글")], total: 2 });
  render(<App />);
  const main = await screen.findByRole("main");

  fireEvent.click(within(main).getByRole("link", { name: "인기순" }));

  await waitFor(() =>
    expect(mocked.getPostsPage).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "popular", page: 1 })),
  );
  const rows = await within(main).findAllByRole("row");
  // 첫 행은 머리글이므로 건너뛴다
  expect(rows[1].querySelector("td")).toHaveTextContent("1");
  expect(rows[2].querySelector("td")).toHaveTextContent("2");
});
