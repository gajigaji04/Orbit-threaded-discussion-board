import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Posts from "./Posts";
import * as api from "../api";
import type { Post } from "../types";

vi.mock("../api", () => ({
  getPostsPage: vi.fn(),
  createPost: vi.fn(),
}));

const mocked = vi.mocked(api);

function makePosts(from: number, count: number): Post[] {
  return Array.from({ length: count }, (_, i) => ({
    id: from + i,
    title: `글 ${from + i}`,
    content: "본문",
    createdAt: "2026-12-01T10:00:00",
    updatedAt: "2026-12-01T10:00:00",
  }));
}

function renderPage(url = "/posts") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/posts" element={<Posts />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("21건이면 페이저를 보여 주고 다음 페이지를 요청한다", async () => {
  mocked.getPostsPage.mockImplementation(async (args) =>
    args?.page === 2 ? { items: makePosts(1, 1), total: 21 } : { items: makePosts(21, 20), total: 21 },
  );

  renderPage();

  expect(await screen.findByText("1 / 2")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  expect(await screen.findByText("글 1")).toBeInTheDocument();
  expect(mocked.getPostsPage).toHaveBeenCalledWith({ page: 2, limit: 20 });
  expect(screen.getByText("2 / 2")).toBeInTheDocument();
});

test("20건 이하면 페이저를 보여 주지 않는다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: makePosts(1, 3), total: 3 });

  renderPage();

  expect(await screen.findByText("글 1")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "게시글 페이지" })).toBeNull();
});

test("글 작성이 실패하면 오류 문구를 보여 준다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [], total: 0 });
  mocked.createPost.mockRejectedValue(new Error("network"));

  renderPage();

  fireEvent.change(screen.getByPlaceholderText("제목"), { target: { value: "제목" } });
  fireEvent.change(screen.getByPlaceholderText("내용"), { target: { value: "내용" } });
  fireEvent.click(screen.getByRole("button", { name: "글쓰기" }));

  await waitFor(() => expect(screen.getByText("게시글 작성에 실패했습니다.")).toBeInTheDocument());
});

test("목록 조회가 실패하면 서버 확인 안내를 보여 준다", async () => {
  mocked.getPostsPage.mockRejectedValue(new Error("network"));

  renderPage();

  expect(await screen.findByText("게시글을 불러오지 못했습니다. 서버를 확인하세요.")).toBeInTheDocument();
});

test("입력창에는 이름(label)이 있고, 정지된 계정의 글 작성 오류는 alert로 알린다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [], total: 0 });
  mocked.createPost.mockRejectedValue({
    response: { status: 403, data: { error: "Account is suspended", code: "ACCOUNT_SUSPENDED" } },
  });

  renderPage();

  expect(screen.getByLabelText("제목")).toBeInTheDocument();
  expect(screen.getByLabelText("내용")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("제목"), { target: { value: "제목" } });
  fireEvent.change(screen.getByLabelText("내용"), { target: { value: "내용" } });
  fireEvent.click(screen.getByRole("button", { name: "글쓰기" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "정지된 계정입니다. 글과 댓글을 쓰거나 바꿀 수 없습니다.",
  );
});

test("게시판 화면은 문서 제목을 게시판으로 바꾼다", async () => {
  mocked.getPostsPage.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByText("아직 게시글이 없습니다.")).toBeInTheDocument();
  expect(document.title).toBe("게시판 · Orbit");
});
