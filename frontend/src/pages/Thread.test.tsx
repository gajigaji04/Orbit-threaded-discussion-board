// 상세 화면의 댓글·대댓글 트리, 원댓글 단위 페이지네이션, 로그인 여부별 댓글 UI 테스트. API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";
import type { AuthSession, Comment, Post } from "../types";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  getPost: vi.fn(),
  getComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);

const post: Post = {
  id: 5,
  title: "스레드 글",
  content: "본문",
  createdAt: "2026-12-05 10:00:00",
  updatedAt: "2026-12-05 10:00:00",
  author: null,
  authorStatus: "NONE",
};

const comments: Comment[] = [
  {
    id: 1,
    postId: 5,
    parentId: null,
    content: "원댓글",
    createdAt: "2026-12-05 10:01:00",
    author: { id: 2, username: "bob", nickname: "밥" },
    authorStatus: "ACTIVE",
  },
  {
    id: 2,
    postId: 5,
    parentId: 1,
    content: "대댓글",
    createdAt: "2026-12-05 10:02:00",
    author: null,
    authorStatus: "WITHDRAWN",
  },
  // 부모 원댓글이 목록에 없는 대댓글 (데이터 이상 상황, orphan)
  {
    id: 9,
    postId: 5,
    parentId: 99,
    content: "고아 답글",
    createdAt: "2026-12-05 10:03:00",
    author: null,
    authorStatus: "NONE",
  },
];

const activeSession: AuthSession = {
  user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
  csrfToken: "csrf",
  adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
};

// 원댓글 n개 (id 1000부터). 댓글 목록 페이지 조회를 흉내 낸다
const roots = (n: number): Comment[] =>
  Array.from({ length: n }, (_, i) => ({
    id: 1000 + i,
    postId: 5,
    parentId: null,
    content: `원댓글 ${i + 1}`,
    createdAt: "2026-12-05 10:00:00",
    author: null,
    authorStatus: "NONE" as const,
  }));

// 주어진 목록을 page·limit에 맞게 잘라 돌려준다 (서버 응답 모양)
const pageOf = (all: Comment[], opts?: { page?: number; limit?: number }) => {
  const page = opts?.page ?? 1;
  const limit = opts?.limit ?? 20;
  return {
    items: all.slice((page - 1) * limit, page * limit),
    total: all.length,
  };
};

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  mocked.fetchMe.mockResolvedValue(activeSession);
  mocked.getPost.mockResolvedValue(post);
  mocked.getComments.mockResolvedValue({ items: comments, total: comments.length });
  mocked.createComment.mockResolvedValue({ ...comments[0], id: 10, parentId: 1, content: "새 답글" });
  window.history.pushState({}, "", "/posts/5");
});

test("대댓글은 원댓글 아래에 들여쓰기로 묶이고, 작성자 표시명이 바르다", async () => {
  render(<App />);
  expect(await screen.findByText("원댓글")).toBeInTheDocument();
  expect(screen.getByText("밥")).toBeInTheDocument();
  // 탈퇴 회원의 댓글은 "탈퇴한 회원"으로 표시한다
  expect(screen.getByText("탈퇴한 회원")).toBeInTheDocument();
  // 작성자 연결이 없는 글은 "작성자 정보 없음"
  expect(screen.getAllByText("작성자 정보 없음").length).toBeGreaterThan(0);
  expect(screen.getByText("고아 답글")).toBeInTheDocument();
  expect(screen.getByText("· 원댓글을 찾을 수 없는 답글")).toBeInTheDocument();
});

test("답글 버튼은 원댓글과 대댓글에 있고, 원댓글이 없는 답글에는 없다", async () => {
  render(<App />);
  await screen.findByText("원댓글");
  // 원댓글(1)과 대댓글(2)에만 답글 버튼이 있다. orphan(9)에는 없다
  expect(screen.getAllByRole("button", { name: "답글" })).toHaveLength(2);
});

test("대댓글의 답글 버튼을 누르면 원댓글 아래 입력창이 비어 있고 placeholder가 보이며, 등록 시 부모는 원댓글이다", async () => {
  render(<App />);
  await screen.findByText("대댓글");
  const buttons = screen.getAllByRole("button", { name: "답글" });
  fireEvent.click(buttons[1]);
  const form = screen.getByRole("textbox", { name: "답글 내용" }).closest("form") as HTMLFormElement;
  const input = within(form).getByRole("textbox", { name: "답글 내용" }) as HTMLInputElement;
  expect(input.value).toBe("");
  expect(input).toHaveAttribute("placeholder", "댓글을 입력하세요");
  fireEvent.change(input, { target: { value: "확인 답글" } });
  fireEvent.click(within(form).getByRole("button", { name: "답글 등록" }));
  await waitFor(() =>
    expect(mocked.createComment).toHaveBeenCalledWith({ postId: "5", content: "확인 답글", parentId: 1 }),
  );
});

test("답글을 등록하면 부모 댓글 id가 parentId로 전달된다", async () => {
  render(<App />);
  await screen.findByText("원댓글");
  fireEvent.click(screen.getAllByRole("button", { name: "답글" })[0]);
  const form = screen.getByRole("textbox", { name: "답글 내용" }).closest("form") as HTMLFormElement;
  fireEvent.change(within(form).getByRole("textbox", { name: "답글 내용" }), { target: { value: "새 답글" } });
  fireEvent.click(within(form).getByRole("button", { name: "답글 등록" }));
  await waitFor(() =>
    expect(mocked.createComment).toHaveBeenCalledWith({ postId: "5", content: "새 답글", parentId: 1 }),
  );
});

// 비회원 댓글 허용 (docs/10 3-11절): 비로그인도 닉네임·비밀번호로 댓글과 답글을 쓸 수 있다. 회원 댓글의 삭제와 글 수정·삭제는 숨긴다
test("비로그인 상태에서는 닉네임·비밀번호 입력란과 답글 버튼을 보이고, 회원 댓글의 삭제·글 수정·삭제 버튼은 숨긴다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401 } });
  render(<App />);
  await screen.findByText("원댓글");
  expect(screen.getByRole("textbox", { name: "닉네임" })).toBeInTheDocument();
  expect(screen.getByLabelText("댓글 비밀번호")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "댓글 내용" })).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "답글" }).length).toBeGreaterThan(0);
  // 회원 댓글의 삭제 버튼과 글 수정·삭제 버튼은 숨겨진다
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
  expect(screen.queryByRole("button", { name: "수정" })).toBeNull();
  // 댓글 내용 자체는 그대로 보인다
  expect(screen.getByText("대댓글")).toBeInTheDocument();
});

test("로그인한 회원에게는 댓글 입력창과 삭제 버튼을 보여 준다", async () => {
  render(<App />);
  await screen.findByText("원댓글");
  expect(screen.getByRole("textbox", { name: "댓글 내용" })).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "삭제" }).length).toBeGreaterThan(0);
});

test("댓글이 100건을 넘으면 나머지 페이지까지 이어 받아 전체 개수를 표시한다", async () => {
  const many = roots(150);
  mocked.getComments.mockImplementation(async (_postId, opts) => pageOf(many, opts));
  render(<App />);
  expect(await screen.findByText("원댓글 1")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "댓글 150" })).toBeInTheDocument();
  expect(mocked.getComments).toHaveBeenCalledWith("5", { page: 1, limit: 100 });
  expect(mocked.getComments).toHaveBeenCalledWith("5", { page: 2, limit: 100 });
});

test("원댓글 20개 단위로 나누고, 대댓글은 원댓글과 같은 페이지에 둔다", async () => {
  // 원댓글 25개. 1번 원댓글에만 대댓글을 붙인다
  const many: Comment[] = [
    ...roots(25),
    {
      id: 2000,
      postId: 5,
      parentId: 1000,
      content: "첫 원댓글의 답글",
      createdAt: "2026-12-05 10:00:00",
      author: null,
      authorStatus: "NONE",
    },
  ];
  mocked.getComments.mockImplementation(async (_postId, opts) => pageOf(many, opts));
  render(<App />);
  expect(await screen.findByText("원댓글 1")).toBeInTheDocument();
  expect(screen.getByText("첫 원댓글의 답글")).toBeInTheDocument();
  expect(screen.queryByText("원댓글 21")).toBeNull();
  const pager = screen.getByRole("navigation", { name: "댓글 페이지" });
  expect(within(pager).getByText("1 / 2")).toBeInTheDocument();

  fireEvent.click(within(pager).getByRole("button", { name: "다음" }));
  expect(await screen.findByText("원댓글 21")).toBeInTheDocument();
  expect(screen.queryByText("원댓글 1")).toBeNull();
  // 앞 페이지의 답글은 2페이지에 나오지 않는다
  expect(screen.queryByText("첫 원댓글의 답글")).toBeNull();
});

test("댓글을 불러오지 못하면 불완전한 목록을 보여 주지 않는다", async () => {
  // 150건이면 2번째 요청(101~150)에서 실패한다. 앞 100건을 받았어도 목록으로 보이지 않아야 한다
  const many = roots(150);
  mocked.getComments.mockImplementation(async (_postId, opts) => {
    if (opts?.page === 2) throw new Error("network");
    return pageOf(many, opts);
  });
  render(<App />);
  // 공용 캐시는 네트워크 오류를 한 번 재시도하므로 기다리는 시간을 조금 늘린다
  expect(await screen.findByText("댓글을 불러오지 못했습니다.", undefined, { timeout: 4000 })).toBeInTheDocument();
  expect(screen.queryByText("원댓글 1")).toBeNull();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
});

test("새 원댓글을 등록하면 원댓글 기준 마지막 페이지로 이동한다", async () => {
  // 처음에는 원댓글 20개(한 페이지). 등록 후 재조회하면 21개가 된다
  let current = roots(20);
  mocked.getComments.mockImplementation(async (_postId, opts) => pageOf(current, opts));
  mocked.createComment.mockImplementation(async () => {
    current = [
      ...current,
      {
        id: 3000,
        postId: 5,
        parentId: null,
        content: "방금 쓴 원댓글",
        createdAt: "2026-12-05 11:00:00",
        author: null,
        authorStatus: "NONE",
      },
    ];
    return current[current.length - 1];
  });
  render(<App />);
  expect(await screen.findByText("원댓글 1")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "댓글 페이지" })).toBeNull();

  const form = screen.getByRole("textbox", { name: "댓글 내용" }).closest("form") as HTMLFormElement;
  fireEvent.change(within(form).getByRole("textbox", { name: "댓글 내용" }), { target: { value: "방금 쓴 원댓글" } });
  fireEvent.click(within(form).getByRole("button", { name: "등록" }));

  expect(await screen.findByText("방금 쓴 원댓글")).toBeInTheDocument();
  const pager = screen.getByRole("navigation", { name: "댓글 페이지" });
  expect(within(pager).getByText("2 / 2")).toBeInTheDocument();
});
