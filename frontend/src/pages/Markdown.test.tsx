// 본문 마크다운 테스트 (2026-12-17): 제목과 굵은 글자는 그리고, HTML 원문(img 등)은 그리지 않는다.
import { render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { Post } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPost: vi.fn(),
  getComments: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);

test("본문은 마크다운으로 그리고, HTML 원문은 요소로 만들지 않는다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  const post: Post = {
    id: 1,
    title: "마크다운",
    content: "# 큰 제목\n\n**굵게** 본문\n\n<img src=\"x\" alt=\"위험\">",
    createdAt: "2026-12-17T10:00:00",
    updatedAt: "2026-12-17T10:00:00",
    author: { id: 2, username: "writer", nickname: "작성자" },
    likeCount: 0,
    likedByMe: false,
  } as Post;
  mocked.getPost.mockResolvedValue(post);
  queryClient.clear();
  window.history.pushState({}, "", "/posts/1");
  render(<App />);

  const main = await screen.findByRole("main");
  expect(await within(main).findByRole("heading", { level: 1, name: "큰 제목" })).toBeInTheDocument();
  expect(within(main).getByText("굵게").tagName).toBe("STRONG");
  expect(main.querySelector("img")).toBeNull();
});
