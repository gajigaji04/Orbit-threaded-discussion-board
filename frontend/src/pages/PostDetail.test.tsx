import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import PostDetail from "./PostDetail";
import * as api from "../api";
import type { Comment, Post } from "../types";

vi.mock("../api", () => ({
  fetchMe: vi.fn(),
  getPost: vi.fn(),
  getComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  deletePost: vi.fn(),
  updatePost: vi.fn(),
  updateComment: vi.fn(),
}));

const mocked = vi.mocked(api);

const basePost: Post = {
  id: 1,
  title: "제목",
  content: "본문",
  createdAt: "2026-12-01T10:00:00",
  updatedAt: "2026-12-01T10:00:00",
};

function makeComments(from: number, count: number): Comment[] {
  return Array.from({ length: count }, (_, i) => ({
    id: from + i,
    postId: 1,
    // 목록 머리글("댓글 N")과 겹치지 않도록 본문은 다른 말을 쓴다
    content: `내용 ${from + i}`,
    createdAt: "2026-12-01T11:00:00",
  }));
}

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

// 기본은 활성 로그인 회원. 댓글 작성·삭제 버튼은 로그인 회원에게만 보인다
beforeEach(() => {
  vi.clearAllMocks();
  mocked.fetchMe.mockResolvedValue({
    user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  });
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
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("heading", { name: "삭제된 게시글입니다" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
  expect(screen.getByText("삭제된 게시글에는 댓글을 달 수 없습니다.")).toBeInTheDocument();
});

test("삭제된 댓글은 문구로 표시되고 삭제 버튼이 없다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({
    items: [
      { id: 10, postId: 1, content: null, createdAt: "2026-12-01T11:00:00", isDeleted: true },
      { id: 11, postId: 1, content: "살아 있는 댓글", createdAt: "2026-12-01T11:05:00" },
    ],
    total: 2,
  });

  renderPage();

  expect(await screen.findByText("삭제된 댓글입니다.")).toBeInTheDocument();
  expect(screen.getByText("살아 있는 댓글")).toBeInTheDocument();
  // 삭제 버튼은 글 1개 + 살아 있는 댓글 1개
  expect(screen.getAllByRole("button", { name: "삭제" })).toHaveLength(2);
});

test("댓글 삭제가 실패하면 화면에 오류를 보여 주고 댓글은 남는다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({
    items: [{ id: 11, postId: 1, content: "댓글", createdAt: "2026-12-01T11:05:00" }],
    total: 1,
  });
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
    .mockResolvedValueOnce({
      items: [{ id: 11, postId: 1, content: "댓글", createdAt: "2026-12-01T11:05:00" }],
      total: 1,
    })
    .mockResolvedValueOnce({
      items: [{ id: 11, postId: 1, content: null, createdAt: "2026-12-01T11:05:00", isDeleted: true }],
      total: 1,
    });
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
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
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
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  mocked.updatePost.mockRejectedValue({
    response: { status: 409, data: { error: "Post is deleted", code: "POST_DELETED" } },
  });

  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: "수정" }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

  await waitFor(() => expect(screen.getByText("삭제된 게시글입니다.")).toBeInTheDocument());
});

// ───────── 1단계 추가: 댓글 페이지네이션 ─────────

test("댓글 개수는 전체 건수로 표시하고, 원댓글 21개면 페이저로 다음 페이지를 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  // 댓글은 100건씩 받아 전체를 모은 뒤 원댓글 20개 단위로 나눈다
  mocked.getComments.mockResolvedValue({ items: makeComments(1, 21), total: 21 });

  renderPage();

  expect(await screen.findByRole("heading", { name: "댓글 21" })).toBeInTheDocument();
  expect(mocked.getComments).toHaveBeenCalledWith("1", { page: 1, limit: 100 });
  expect(screen.getByText("1 / 2")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
  expect(screen.queryByText("내용 21")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "다음" }));

  expect(await screen.findByText("내용 21")).toBeInTheDocument();
  expect(screen.queryByText("내용 1")).toBeNull();
  expect(screen.getByText("2 / 2")).toBeInTheDocument();
});

test("댓글이 20건 이하면 댓글 페이저를 보여 주지 않는다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: makeComments(1, 3), total: 3 });

  renderPage();

  expect(await screen.findByText("댓글 3")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "댓글 페이지" })).toBeNull();
});

test("댓글을 쓰면 새 원댓글이 붙는 마지막 페이지로 옮긴다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  // 원댓글 20개는 1페이지뿐이다. 등록 후 재조회하면 21개가 되어 2페이지가 생긴다
  let saved = false;
  mocked.getComments.mockImplementation(async () => ({
    items: saved
      ? [...makeComments(1, 20), { id: 99, postId: 1, content: "새 댓글", createdAt: "2026-12-01T12:00:00" }]
      : makeComments(1, 20),
    total: saved ? 21 : 20,
  }));
  mocked.createComment.mockImplementation(async () => {
    saved = true;
    return { id: 99, postId: 1, content: "새 댓글", createdAt: "2026-12-01T12:00:00" };
  });

  renderPage();

  await screen.findByRole("heading", { name: "댓글 20" });
  fireEvent.change(screen.getByLabelText("댓글 내용"), { target: { value: "새 댓글" } });
  fireEvent.click(screen.getByRole("button", { name: "등록" }));

  expect(await screen.findByText("2 / 2")).toBeInTheDocument();
  expect(screen.getByText("새 댓글")).toBeInTheDocument();
  expect(mocked.createComment).toHaveBeenCalledWith({ postId: "1", content: "새 댓글" });
});

// ───────── 1단계 추가: 글과 댓글 오류 분리 ─────────

test("댓글을 불러오지 못해도 글 본문은 보이고, 댓글 영역에만 오류와 다시 시도 버튼을 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockRejectedValue({ response: { status: 500, data: {} } });

  renderPage();

  expect(await screen.findByRole("heading", { name: "제목" })).toBeInTheDocument();
  expect(await screen.findByRole("alert")).toHaveTextContent("댓글을 불러오지 못했습니다.");
  expect(screen.queryByText("게시글을 찾을 수 없습니다.")).toBeNull();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
});

test("글 번호가 숫자가 아니면(400 INVALID_ID) 찾을 수 없다는 안내를 보여 준다", async () => {
  mocked.getPost.mockRejectedValue({
    response: { status: 400, data: { error: "postId must be a positive integer", code: "INVALID_ID" } },
  });
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("게시글을 찾을 수 없습니다.");
});

test("글이 없으면(404) 찾을 수 없다는 안내를 보여 준다", async () => {
  mocked.getPost.mockRejectedValue({ response: { status: 404, data: { error: "Post not found" } } });
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent("게시글을 찾을 수 없습니다.");
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
});

test("글을 불러오다 서버 오류가 나면 찾을 수 없다고 하지 않고 다시 시도를 안내한다", async () => {
  mocked.getPost.mockRejectedValue({ response: { status: 500, data: {} } });
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent("게시글을 불러오지 못했습니다.");
  expect(screen.queryByText("게시글을 찾을 수 없습니다.")).toBeNull();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
});

// ───────── 1단계 추가: 인증·권한 오류 문구, 문서 제목, 접근성 ─────────

test("작성자가 아닌 사람이 수정하면 작성자 본인만 가능하다는 문구를 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  mocked.updatePost.mockRejectedValue({
    response: { status: 403, data: { error: "Only the author can modify this content", code: "NOT_AUTHOR" } },
  });

  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: "수정" }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("작성자 본인만 수정하거나 삭제할 수 있습니다.");
});

test("정지된 계정이 댓글을 달면 정지 안내 문구를 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  mocked.createComment.mockRejectedValue({
    response: { status: 403, data: { error: "Account is suspended", code: "ACCOUNT_SUSPENDED" } },
  });

  renderPage();

  await screen.findByRole("heading", { name: "댓글 0" });
  fireEvent.change(screen.getByLabelText("댓글 내용"), { target: { value: "안녕" } });
  fireEvent.click(screen.getByRole("button", { name: "등록" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("정지된 계정입니다.");
});

test("글을 보면 문서 제목이 글 제목으로 바뀐다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  await screen.findByRole("heading", { name: "제목" });
  expect(document.title).toBe("제목 · Orbit");
});

test("댓글 입력창은 이름(label)을 가진다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByLabelText("댓글 내용")).toBeInTheDocument();
});

// ───────── 2차 보정: 댓글 개수, 페이지 복귀, 글 전환, 로딩 표시 ─────────

// 글 전환을 테스트하려고 "다른 글" 버튼을 둔다 (글 상세 안에서 다른 글 번호로 이동)
function PostSwitcher() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/posts/2")}>
      다른 글
    </button>
  );
}

function renderWithSwitch() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/posts/1"]}>
        <PostSwitcher />
        <Routes>
          <Route path="/posts/:postId" element={<PostDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test("댓글 조회가 실패하면 실제 개수를 알 수 없으므로 '댓글 0'으로 표시하지 않는다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockRejectedValue({ response: { status: 500, data: {} } });

  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent("댓글을 불러오지 못했습니다.");
  expect(screen.getByRole("heading", { name: "댓글" })).toBeInTheDocument();
  expect(screen.queryByText("댓글 0")).toBeNull();
});

test("다른 글로 옮기면 이전 글의 댓글 페이지를 쓰지 않고 1페이지부터 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockImplementation(async () => ({ items: makeComments(1, 21), total: 21 }));

  renderWithSwitch();

  fireEvent.click(await screen.findByRole("button", { name: "다음" }));
  expect(await screen.findByText("내용 21")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "다른 글" }));

  await waitFor(() => expect(mocked.getComments).toHaveBeenCalledWith("2", { page: 1, limit: 100 }));
  // 새 글은 1페이지부터 보여 준다 (이전 글의 2페이지를 이어 쓰지 않는다)
  expect(await screen.findByText("1 / 2")).toBeInTheDocument();
  expect(screen.queryByText("내용 21")).toBeNull();
});

test("댓글 목록을 받는 동안에는 불러오는 중을 보여 주고, 다 받으면 목록을 보여 준다", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  let resolveComments: (value: { items: Comment[]; total: number }) => void = () => {};
  mocked.getComments.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveComments = resolve;
      }),
  );

  renderPage();

  expect(await screen.findByText("불러오는 중...")).toBeInTheDocument();
  expect(screen.queryByText("내용 1")).toBeNull();

  resolveComments({ items: makeComments(1, 3), total: 3 });

  expect(await screen.findByText("내용 1")).toBeInTheDocument();
  expect(screen.queryByText("불러오는 중...")).toBeNull();
});

// ───────── 글 수정·삭제 버튼: 로그인 상태별 노출 ─────────

const sessionWith = (status: "ACTIVE" | "SUSPENDED", role: "USER" | "ADMIN" = "USER") => ({
  user: { id: 1, username: "tester", email: "a@example.com", role, status },
  csrfToken: "csrf",
  adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
});

test("비로그인 상태에서는 글 수정·삭제 버튼을 보여 주지 않는다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("heading", { name: "제목" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
});

test("정지된 계정에는 글 수정·삭제 버튼을 보여 주지 않는다", async () => {
  mocked.fetchMe.mockResolvedValue(sessionWith("SUSPENDED"));
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("heading", { name: "제목" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
});

// 비회원 글: 로그인 없이 쓸 때 정한 비밀번호로 수정·삭제한다 (docs/10 3-10절)
const guestPost: Post = { ...basePost, title: "익명 제목", authorStatus: "GUEST", guestNickname: null, author: null };

test("비회원 글은 로그인하지 않아도 비밀번호 입력란과 수정·삭제 버튼을 보여 주고 닉네임이 없으면 작성자는 'ㅇㅇ'이다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getPost.mockResolvedValue(guestPost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("heading", { name: "익명 제목" })).toBeInTheDocument();
  expect(screen.getByText("ㅇㅇ")).toBeInTheDocument();
  expect(screen.getByLabelText("비밀번호")).toHaveAttribute("type", "password");
  expect(screen.getByRole("button", { name: "수정" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "삭제" })).toBeInTheDocument();
});

test("비회원 글 삭제는 입력한 비밀번호를 deletePost에 보낸다", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getPost.mockResolvedValue(guestPost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  mocked.deletePost.mockResolvedValue(undefined);

  renderPage();

  fireEvent.change(await screen.findByLabelText("비밀번호"), { target: { value: "pw-1234" } });
  fireEvent.click(screen.getByRole("button", { name: "삭제" }));

  expect(await screen.findByText("목록 화면")).toBeInTheDocument();
  expect(mocked.deletePost).toHaveBeenCalledWith("1", "pw-1234");
});

test("비회원 글 수정에 틀린 비밀번호를 쓰면 일치하지 않는다는 안내를 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  mocked.getPost.mockResolvedValue(guestPost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  mocked.updatePost.mockRejectedValue({
    response: { status: 403, data: { error: "Invalid password", code: "INVALID_PASSWORD" } },
  });

  renderPage();

  fireEvent.change(await screen.findByLabelText("비밀번호"), { target: { value: "wrong-1" } });
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("비밀번호가 일치하지 않습니다.");
  expect(mocked.updatePost).toHaveBeenCalledWith("1", { title: "익명 제목", content: "본문", password: "wrong-1" });
});

test("활성 회원에게는 글 수정·삭제 버튼을 보여 준다 (작성자 확인은 서버가 한다)", async () => {
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("button", { name: "수정" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "삭제" })).toBeInTheDocument();
});

test("활성 관리자에게는 글 수정·삭제 버튼을 보여 준다", async () => {
  mocked.fetchMe.mockResolvedValue(sessionWith("ACTIVE", "ADMIN"));
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();

  expect(await screen.findByRole("button", { name: "수정" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "삭제" })).toBeInTheDocument();
});

// ───────── 비회원 댓글 (docs/10 3-11절) ─────────

const guestComment: Comment = {
  id: 11,
  postId: 1,
  content: "손님 댓글",
  createdAt: "2026-12-01T11:05:00",
  author: null,
  authorStatus: "GUEST",
  guestNickname: "손님",
};

// 비로그인 상태 (fetchMe가 401이면 auth.data가 null이 된다)
function asLoggedOut() {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
}

test("비로그인 상태에서 닉네임과 비밀번호를 적어 댓글을 쓰면 비회원 댓글로 보낸다", async () => {
  asLoggedOut();
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });
  mocked.createComment.mockResolvedValue({
    id: 20,
    postId: 1,
    content: "안녕하세요",
    createdAt: "2026-12-05T10:00:00",
  });

  renderPage();
  await screen.findByRole("heading", { name: "댓글 0" });
  fireEvent.change(screen.getByRole("textbox", { name: "닉네임" }), { target: { value: "손님" } });
  fireEvent.change(screen.getByLabelText("댓글 비밀번호"), { target: { value: "1234" } });
  fireEvent.change(screen.getByRole("textbox", { name: "댓글 내용" }), { target: { value: "안녕하세요" } });
  fireEvent.click(screen.getByRole("button", { name: "등록" }));

  await waitFor(() =>
    expect(mocked.createComment).toHaveBeenCalledWith(
      expect.objectContaining({ postId: "1", content: "안녕하세요", nickname: "손님", password: "1234" }),
    ),
  );
});

test("비회원 댓글은 비밀번호가 4자 미만이면 요청을 보내지 않고 안내한다", async () => {
  asLoggedOut();
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [], total: 0 });

  renderPage();
  await screen.findByRole("heading", { name: "댓글 0" });
  fireEvent.change(screen.getByRole("textbox", { name: "닉네임" }), { target: { value: "손님" } });
  fireEvent.change(screen.getByLabelText("댓글 비밀번호"), { target: { value: "123" } });
  fireEvent.change(screen.getByRole("textbox", { name: "댓글 내용" }), { target: { value: "내용" } });
  fireEvent.click(screen.getByRole("button", { name: "등록" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("비밀번호는 4자 이상 입력하세요.");
  expect(mocked.createComment).not.toHaveBeenCalled();
});

test("비회원 댓글은 쓴 비밀번호로 수정한다 (본문에 password를 담아 보낸다)", async () => {
  asLoggedOut();
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [guestComment], total: 1 });
  mocked.updateComment.mockResolvedValue({ ...guestComment, content: "고친 내용" });

  renderPage();
  await screen.findByText("손님 댓글");
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const editInput = screen.getByLabelText("댓글 수정 내용");
  fireEvent.change(editInput, { target: { value: "고친 내용" } });
  const form = editInput.closest("form") as HTMLFormElement;
  fireEvent.change(form.querySelector('input[type="password"]') as HTMLInputElement, { target: { value: "1234" } });
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

  await waitFor(() => expect(api.updateComment).toHaveBeenCalledWith(11, { content: "고친 내용", password: "1234" }));
});

test("비회원 댓글은 비밀번호를 입력해 삭제한다 (password를 함께 보낸다)", async () => {
  asLoggedOut();
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [guestComment], total: 1 });
  mocked.deleteComment.mockResolvedValue(undefined);

  renderPage();
  await screen.findByText("손님 댓글");
  fireEvent.click(screen.getByRole("button", { name: "삭제" }));
  const form = screen.getByRole("button", { name: "삭제 확인" }).closest("form") as HTMLFormElement;
  fireEvent.change(form.querySelector('input[type="password"]') as HTMLInputElement, { target: { value: "1234" } });
  fireEvent.click(screen.getByRole("button", { name: "삭제 확인" }));

  await waitFor(() => expect(mocked.deleteComment).toHaveBeenCalledWith(11, "1234"));
});

test("정지된 로그인 회원에게는 댓글 입력란과 비회원 댓글의 수정·삭제 버튼을 보여 주지 않는다", async () => {
  mocked.fetchMe.mockResolvedValue({
    user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "SUSPENDED" },
    csrfToken: "csrf",
    adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
  });
  mocked.getPost.mockResolvedValue(basePost);
  mocked.getComments.mockResolvedValue({ items: [guestComment], total: 1 });

  renderPage();
  await screen.findByText("손님 댓글");
  expect(screen.queryByRole("textbox", { name: "댓글 내용" })).toBeNull();
  expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
});
