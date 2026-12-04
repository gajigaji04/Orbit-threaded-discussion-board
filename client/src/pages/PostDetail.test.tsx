import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PostDetail from "./PostDetail";
import * as api from "../api";
import type { Post } from "../types";

vi.mock("../api", () => ({
  getPost: vi.fn(),
  getComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  deletePost: vi.fn(),
  updatePost: vi.fn(),
}));

const mocked = vi.mocked(api);

const basePost: Post = {
  id: 1,
  title: "제목",
  content: "본문",
  createdAt: "2026-12-01T10:00:00",
  updatedAt: "2026-12-01T10:00:00",
};

// 테스트마다 새 캐시를 쓰고, 실패 시 재시도하지 않아 오류 화면을 바로 확인한다
function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/posts/1"]}>
        <Routes>
          <Route path="/posts/:postId" element={<PostDetail />} />
          <Route path="/posts" element={<p>목록 화면</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("삭제된 글은 본문 대신 삭제 안내를 보여 주고 수정·삭제 버튼이 없다", async () => {
  mocked.getPost.mockResolvedValue({
    id: 1,
    title: null,
    content: null,
    createdAt: "2026-12-01T10:00:00",
    updatedAt: "2026-12-02T09:00:00",
    isDeleted: true,
    deletedAt: "2026-12-02T09:00:00",
  });
  mocked.getComments.mockResolvedValue([]);

  renderPage();

  expect(await screen.findByRole("heading", { name: "삭제된 게시글입니다" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
  expect(screen.getByText("삭제된 게시글에는 댓글을 달 수 없습니다.")).toBeInTheDocument();
});

test("삭제된 댓글은 문구로 표시되고 삭제 버튼이 없다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue([
    { id: 10, postId: 1, content: null, createdAt: "2026-12-01T11:00:00", isDeleted: true },
    { id: 11, postId: 1, content: "살아 있는 댓글", createdAt: "2026-12-01T11:05:00" },
  ]);

  renderPage();

  expect(await screen.findByText("삭제된 댓글입니다.")).toBeInTheDocument();
  expect(screen.getByText("살아 있는 댓글")).toBeInTheDocument();
  // 삭제 버튼은 글 1개 + 살아 있는 댓글 1개
  expect(screen.getAllByRole("button", { name: "삭제" })).toHaveLength(2);
});

test("댓글 삭제가 실패하면 화면에 오류를 보여 주고 댓글은 남는다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue([
    { id: 11, postId: 1, content: "댓글", createdAt: "2026-12-01T11:05:00" },
  ]);
  mocked.deleteComment.mockRejectedValue(new Error("network"));

  renderPage();

  await screen.findByText("댓글 1");
  // 댓글 삭제 버튼은 목록의 마지막 삭제 버튼이다 (글 삭제 버튼이 먼저 나옴)
  const buttons = screen.getAllByRole("button", { name: "삭제" });
  fireEvent.click(buttons[buttons.length - 1]);

  expect(await screen.findByText("댓글 삭제에 실패했습니다.")).toBeInTheDocument();
  expect(screen.getByText("댓글", { selector: "span" })).toBeInTheDocument();
});

test("댓글 삭제 성공 시 목록에서 사라지지 않고 삭제된 댓글로 바뀐다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  // 삭제 후 목록을 다시 받으므로 서버 응답 순서를 "삭제 전 → 삭제 후"로 준다
  mocked.getComments
    .mockResolvedValueOnce([{ id: 11, postId: 1, content: "댓글", createdAt: "2026-12-01T11:05:00" }])
    .mockResolvedValueOnce([{ id: 11, postId: 1, content: null, createdAt: "2026-12-01T11:05:00", isDeleted: true }]);
  mocked.deleteComment.mockResolvedValue(undefined);

  renderPage();

  await screen.findByText("댓글");
  const buttons = screen.getAllByRole("button", { name: "삭제" });
  fireEvent.click(buttons[buttons.length - 1]);

  expect(await screen.findByText("삭제된 댓글입니다.")).toBeInTheDocument();
  expect(mocked.deleteComment).toHaveBeenCalledWith(11);
});

test("수정 저장 시 updatePost를 호출하고 바뀐 제목을 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue([]);
  mocked.updatePost.mockResolvedValue({ ...basePost, title: "새 제목" });

  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: "수정" }));
  fireEvent.change(screen.getByLabelText("제목"), { target: { value: "새 제목" } });
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

  expect(await screen.findByRole("heading", { name: "새 제목" })).toBeInTheDocument();
  expect(mocked.updatePost).toHaveBeenCalledWith("1", { title: "새 제목", content: "본문" });
});

test("수정 중 서버가 삭제된 글이라고 답하면 한국어 문구를 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue([]);
  mocked.updatePost.mockRejectedValue({
    response: { status: 409, data: { error: "Post is deleted", code: "POST_DELETED" } },
  });

  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: "수정" }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

  await waitFor(() => expect(screen.getByText("삭제된 게시글입니다.")).toBeInTheDocument());
});
