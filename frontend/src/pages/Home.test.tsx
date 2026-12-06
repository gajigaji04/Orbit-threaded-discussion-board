// 홈 피드 테스트: 실제 글 목록과 미리보기, 정렬 탭, 인기 열, 오류·빈 상태(가짜 데이터 없음). API는 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    id: 1,
    title: "첫 글",
    content: "## 소개\n본문 **내용**입니다.",
    createdAt: "2026-12-05T10:00:00",
    updatedAt: "2026-12-05T10:00:00",
    author: { id: 2, username: "writer", nickname: "작성자" },
    likeCount: 3,
    likedByMe: false,
    ...over,
  };
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  window.history.pushState({}, "", "/");
});

test("홈은 점선 소개 상자 없이 실제 글 목록을 보여 주고, 미리보기는 마크다운 기호를 뺀다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  render(<App />);
  const main = await screen.findByRole("main");
  // 피드와 인기 열에 같은 글이 함께 나오므로 첫 번째(피드)를 본다
  expect((await within(main).findAllByRole("link", { name: "첫 글" }))[0]).toHaveAttribute("href", "/posts/1");
  expect(within(main).getByText("소개 본문 내용입니다.")).toBeInTheDocument();
  expect(within(main).queryByText("커뮤니티 입구")).toBeNull();
  // 인기 열에도 같은 수가 있으므로 피드 영역 안에서 본다
  expect(within(screen.getByRole("region", { name: "글 목록" })).getByText("좋아요 3")).toBeInTheDocument();
});

test("인기 탭은 sort=popular로 피드를 받고 현재 탭을 표시한다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [post()], total: 1 });
  render(<App />);
  const main = await screen.findByRole("main");
  const popularTab = within(main).getByRole("link", { name: "인기" });
  expect(popularTab).toHaveAttribute("href", "/?sort=popular");

  fireEvent.click(popularTab);

  await waitFor(() =>
    expect(mocked.getPostsPage).toHaveBeenCalledWith(expect.objectContaining({ sort: "popular", page: 1 })),
  );
  expect(within(main).getByRole("link", { name: "인기" })).toHaveAttribute("aria-current", "true");
});

test("피드 요청이 실패하면 실제 오류 문구와 다시 시도 버튼을 보여 준다", async () => {
  mocked.getPostsPage.mockRejectedValueOnce({ response: { status: 400, data: { error: "bad" } } });
  mocked.getPostsPage.mockResolvedValueOnce({ items: [post({ title: "다시 받은 글" })], total: 1 });
  render(<App />);
  const main = await screen.findByRole("main");
  expect(await within(main).findByRole("alert")).toHaveTextContent("최신 글을 불러오지 못했습니다.");

  fireEvent.click(within(main).getByRole("button", { name: "다시 시도" }));

  expect(await within(main).findByRole("link", { name: "다시 받은 글" })).toBeInTheDocument();
});

test("글이 없으면 빈 상태와 첫 글 쓰기 링크를 보여 준다 (가짜 글은 넣지 않는다)", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [], total: 0 });
  render(<App />);
  const main = await screen.findByRole("main");
  expect(await within(main).findByText(/아직 글이 없습니다/)).toBeInTheDocument();
  expect(within(main).getByRole("link", { name: "첫 글을 남겨 보세요." })).toHaveAttribute("href", "/write");
});

test("인기 열은 인기순 상위 글을 순위와 좋아요 수로 보여 준다", async () => {
  mocked.getPostsPage.mockImplementation(async (params) =>
    params?.sort === "popular"
      ? { items: [post({ id: 9, title: "인기 1위", likeCount: 12 })], total: 1 }
      : { items: [post()], total: 1 },
  );
  render(<App />);
  const aside = await screen.findByRole("complementary");
  expect(await within(aside).findByRole("link", { name: "인기 1위" })).toHaveAttribute("href", "/posts/9");
  expect(within(aside).getByText("좋아요 12")).toBeInTheDocument();
});
