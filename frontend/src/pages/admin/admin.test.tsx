// 관리자 화면 통합 테스트. API 함수만 가짜로 바꾸고, 가드·화면·캐시는 실제 코드를 쓴다.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as api from "../../api";
import AdminGuard from "../../components/admin/AdminGuard";
import LoginPage from "./LoginPage";
import DashboardPage from "./DashboardPage";
import MemberDetailPage from "./MemberDetailPage";
import ContentPage from "./ContentPage";
import LogsPage from "./LogsPage";
import TermPage from "./TermPage";
import type { AdminTerm, AuthSession, CurrentUser, DashboardData, MemberDetail } from "../../types";

vi.mock("../../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api")>();
  return {
    ...actual,
    fetchMe: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    getDashboard: vi.fn(),
    getMember: vi.fn(),
    suspendMember: vi.fn(),
    acceptNomination: vi.fn(),
    getAdminPosts: vi.fn(),
    getAdminComments: vi.fn(),
    deleteAdminPost: vi.fn(),
    restoreAdminPost: vi.fn(),
    getActionLogs: vi.fn(),
    getAdminRequests: vi.fn(),
  };
});

const mocked = vi.mocked(api);

function session(overrides: { user?: Partial<CurrentUser>; adminTerm?: AdminTerm } = {}): AuthSession {
  return {
    csrfToken: "csrf-test",
    adminTerm: overrides.adminTerm ?? {
      adminExpiresAt: "2027-06-01 00:00:00",
      remainingDays: 180,
      pendingNomination: null,
    },
    user: { id: 1, username: "boss", email: "boss@example.com", role: "ADMIN", status: "ACTIVE", ...overrides.user },
  };
}

const dashboard: DashboardData = {
  serverNow: "2026-12-04 10:00:00",
  members: { total: 3, active: 2, suspended: 1, withdrawn: 0, admins: 1 },
  requests: { pendingNominations: 0, pendingRenewals: 0 },
  me: { adminExpiresAt: "2027-06-01 00:00:00", remainingDays: 180, pendingNomination: null },
  activeAdminCount: 1,
  warnings: { lastAdmin: true, successorNominationExpiresAt: null, renewalAvailable: false },
};

function member(overrides: Partial<MemberDetail> = {}): MemberDetail {
  return {
    id: 5,
    username: "writer",
    email: "writer@example.com",
    createdAt: "2026-11-01 09:00:00",
    role: "USER",
    status: "ACTIVE",
    adminExpiresAt: null,
    suspendedUntil: null,
    suspendedAt: null,
    suspendReason: null,
    suspendedBy: null,
    ...overrides,
  };
}

function renderAt(url: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/admin/login" element={<LoginPage />} />
          <Route path="/admin" element={<AdminGuard />}>
            <Route index element={<DashboardPage />} />
            <Route path="members/:memberId" element={<MemberDetailPage />} />
            <Route path="content" element={<ContentPage />} />
            <Route path="logs" element={<LogsPage />} />
            <Route path="term" element={<TermPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.getAdminRequests.mockResolvedValue({ items: [], total: 0 });
});

test("로그인 안 된 상태에서 관리자 화면에 가면 로그인 화면을 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401, data: { error: "Authentication required" } } });

  renderAt("/admin");

  expect(await screen.findByRole("heading", { name: "관리자 로그인" })).toBeInTheDocument();
});

test("로그인 실패 문구는 서버 코드로 고른다 (영어 원문을 쓰지 않는다)", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401, data: { error: "Authentication required" } } });
  mocked.login.mockRejectedValue({
    response: { status: 401, data: { error: "Invalid email or password", code: "INVALID_CREDENTIALS" } },
  });

  renderAt("/admin/login");
  fireEvent.change(await screen.findByLabelText("이메일"), { target: { value: "boss@example.com" } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "wrong" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));

  expect(await screen.findByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeInTheDocument();
  expect(screen.queryByText(/Invalid email/)).toBeNull();
});

test("정지된 계정의 로그인 실패는 사유와 해제 예정 시각을 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 401, data: { error: "Authentication required" } } });
  mocked.login.mockRejectedValue({
    response: {
      status: 403,
      data: {
        error: "Account is suspended",
        code: "ACCOUNT_SUSPENDED",
        suspendReason: "스팸 반복",
        suspendedUntil: "2026-12-10 09:00:00",
      },
    },
  });

  renderAt("/admin/login");
  fireEvent.change(await screen.findByLabelText("이메일"), { target: { value: "writer@example.com" } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));

  expect(await screen.findByText("사유: 스팸 반복")).toBeInTheDocument();
  expect(screen.getByText("해제 예정: 2026-12-10 09:00")).toBeInTheDocument();
});

test("관리자가 아닌 로그인 회원은 지명 수락 안내를 보고 수락할 수 있다", async () => {
  mocked.fetchMe.mockResolvedValue(
    session({
      user: { id: 9, role: "USER" },
      adminTerm: {
        adminExpiresAt: null,
        remainingDays: null,
        pendingNomination: { id: 7, expiresAt: "2026-12-18 00:00:00" },
      },
    }),
  );
  mocked.acceptNomination.mockResolvedValue({} as never);

  renderAt("/admin");

  expect(await screen.findByText(/관리자 지명을 받았습니다/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "수락" }));
  await waitFor(() => expect(mocked.acceptNomination).toHaveBeenCalledWith(7));
});

test("대시보드는 서버가 준 경고와 집계를 그대로 보여 준다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);

  renderAt("/admin");

  expect(await screen.findByText("활성 관리자가 1명뿐입니다. 후임 관리자를 지명하세요.")).toBeInTheDocument();
  expect(screen.getByText(/서버 기준 시각 2026-12-04 10:00/)).toBeInTheDocument();
  const stats = screen.getByRole("region", { name: "회원 현황" });
  expect(within(stats).getByText("3명")).toBeInTheDocument();
});

test("본인 계정 상세에서는 정지 등 작업이 모두 비활성화된다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);
  mocked.getMember.mockResolvedValue(
    member({
      id: 1,
      username: "boss",
      email: "boss@example.com",
      role: "ADMIN",
      adminExpiresAt: "2027-06-01 00:00:00",
    }),
  );

  renderAt("/admin/members/1");

  expect(await screen.findByText("본인 계정은 이 화면에서 정지·해제·강등할 수 없습니다.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "정지" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "강등" })).toBeDisabled();
});

test("프리셋 기간으로 정지하면 사유와 기간을 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);
  mocked.getMember.mockResolvedValue(member());
  mocked.suspendMember.mockResolvedValue(member({ status: "SUSPENDED" }));

  renderAt("/admin/members/5");

  await screen.findByRole("heading", { name: "writer" });
  fireEvent.change(screen.getByLabelText("프리셋 기간"), { target: { value: "7D" } });
  fireEvent.change(screen.getByLabelText("정지 사유 (2–500자)"), { target: { value: "스팸 반복" } });
  fireEvent.click(screen.getByRole("button", { name: "정지" }));

  await waitFor(() => expect(mocked.suspendMember).toHaveBeenCalledWith(5, { reason: "스팸 반복", duration: "7D" }));
});

test("종료 시각 형식이 틀리면 서버에 보내지 않고 안내한다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);
  mocked.getMember.mockResolvedValue(member());

  renderAt("/admin/members/5");

  await screen.findByRole("heading", { name: "writer" });
  fireEvent.click(screen.getByRole("radio", { name: "종료 시각 지정" }));
  fireEvent.change(screen.getByLabelText("종료 시각"), { target: { value: "2026-12-10" } });
  fireEvent.change(screen.getByLabelText("정지 사유 (2–500자)"), { target: { value: "스팸 반복" } });
  fireEvent.click(screen.getByRole("button", { name: "정지" }));

  expect(await screen.findByText("종료 시각은 YYYY-MM-DD HH:MM:SS 형식으로 입력하세요.")).toBeInTheDocument();
  expect(mocked.suspendMember).not.toHaveBeenCalled();
});

test("삭제된 게시글도 본문을 보여 주고 삭제 버튼은 없다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getAdminPosts.mockResolvedValue({
    items: [
      {
        id: 3,
        title: "지운 글",
        content: "지워진 본문 내용",
        createdAt: "2026-12-01 10:00:00",
        deletedAt: "2026-12-03 09:00:00",
        authorId: 2,
        authorUsername: "writer",
      },
    ],
    total: 1,
  });

  renderAt("/admin/content");

  expect(await screen.findByText("지워진 본문 내용")).toBeInTheDocument();
  expect(screen.getByText(/삭제됨 2026-12-03 09:00/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
});

test("삭제된 비회원 글은 닉네임 대신 '삭제된 비회원 글'로, 삭제 기록은 감사 로그 기준으로 보여 준다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getAdminPosts.mockResolvedValue({
    items: [
      {
        id: 7,
        title: "광고",
        content: "광고 본문",
        createdAt: "2026-12-01 10:00:00",
        deletedAt: "2026-12-18 09:00:00",
        authorId: null,
        authorUsername: null,
        isGuest: true,
        guestNickname: "남은닉",
        guestIpMasked: null,
        deleteLog: {
          actorType: "USER",
          adminUserId: 6,
          adminUsername: "관리자1",
          reason: "광고 글",
          createdAt: "2026-12-18 09:00:00",
        },
      },
      {
        id: 8,
        title: "본인 삭제",
        content: "본문",
        createdAt: "2026-12-01 10:00:00",
        deletedAt: "2026-12-18 09:30:00",
        authorId: null,
        authorUsername: null,
        isGuest: true,
        guestNickname: "또닉",
        guestIpMasked: null,
        deleteLog: null,
      },
    ],
    total: 2,
  });

  renderAt("/admin/content");

  expect(await screen.findByText("광고 본문")).toBeInTheDocument();
  expect(screen.getAllByText(/^삭제된 비회원 글 · /)).toHaveLength(2);
  expect(screen.queryByText(/남은닉|또닉/)).toBeNull();
  expect(screen.getByText("삭제: 관리자1 · 사유: 광고 글 · 2026-12-18 09:00")).toBeInTheDocument();
  expect(screen.getByText("삭제 기록 없음")).toBeInTheDocument();
});

test("삭제 후 30일 이내(restorable) 게시글만 복구 버튼이 있고, 사유와 함께 복구 요청을 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getAdminPosts.mockResolvedValue({
    items: [
      {
        id: 11,
        title: "최근 삭제",
        content: "복구 가능 본문",
        createdAt: "2026-12-01 10:00:00",
        deletedAt: "2026-12-18 09:00:00",
        authorId: 2,
        authorUsername: "writer",
        restorable: true,
      },
      {
        id: 12,
        title: "오래된 삭제",
        content: "기한 지난 본문",
        createdAt: "2026-10-01 10:00:00",
        deletedAt: "2026-10-02 09:00:00",
        authorId: 2,
        authorUsername: "writer",
        restorable: false,
      },
    ],
    total: 2,
  });
  mocked.restoreAdminPost.mockResolvedValue({ id: 11, isDeleted: false });

  renderAt("/admin/content");

  expect(await screen.findByText("복구 가능 본문")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "복구" })).toHaveLength(1);
  expect(screen.getByText("복구 기한 지남")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "복구" }));
  const submit = screen.getByRole("button", { name: "복구" });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText("복구 사유"), { target: { value: "오삭제" } });
  fireEvent.click(screen.getByRole("button", { name: "복구" }));

  await waitFor(() => expect(mocked.restoreAdminPost).toHaveBeenCalledWith(11, "오삭제"));
  expect(await screen.findByText("게시글을 복구했습니다.")).toBeInTheDocument();
});

test("보관 기간이 지나 본문이 비워진 삭제 댓글은 안내 문구로 보여 준다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getAdminPosts.mockResolvedValue({ items: [], total: 0 });
  mocked.getAdminComments.mockResolvedValue({
    items: [
      {
        id: 21,
        postId: 5,
        content: "",
        createdAt: "2026-10-01 10:00:00",
        deletedAt: "2026-10-02 09:00:00",
        authorId: 2,
        authorUsername: "writer",
        restorable: false,
      },
    ],
    total: 1,
  });

  renderAt("/admin/content?tab=comments");

  expect(await screen.findByText("보관 기간이 지나 본문을 파기했습니다.")).toBeInTheDocument();
  expect(screen.getByText("복구 기한 지남")).toBeInTheDocument();
});

test("게시글 삭제는 사유를 적어야 제출되고, 사유와 함께 서버에 보낸다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getAdminPosts.mockResolvedValue({
    items: [
      {
        id: 4,
        title: "욕설 글",
        content: "본문",
        createdAt: "2026-12-01 10:00:00",
        deletedAt: null,
        authorId: 2,
        authorUsername: "writer",
      },
    ],
    total: 1,
  });
  mocked.deleteAdminPost.mockResolvedValue({ id: 4, isDeleted: true });

  renderAt("/admin/content");

  fireEvent.click(await screen.findByRole("button", { name: "삭제" }));
  // 행의 삭제 버튼은 폼으로 바뀌고, 남은 "삭제" 버튼은 사유가 비어 있는 동안 비활성이다
  const submit = screen.getByRole("button", { name: "삭제" });
  expect(submit).toBeDisabled();

  fireEvent.change(screen.getByLabelText("삭제 사유"), { target: { value: "욕설" } });
  fireEvent.click(screen.getByRole("button", { name: "삭제" }));

  await waitFor(() => expect(mocked.deleteAdminPost).toHaveBeenCalledWith(4, "욕설"));
  expect(await screen.findByText("게시글을 삭제했습니다.")).toBeInTheDocument();
});

test("감사 로그는 nextCursor로 다음 페이지를 이어 받는다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getActionLogs
    .mockResolvedValueOnce({
      items: [
        {
          id: 10,
          actorType: "USER",
          adminUserId: 1,
          action: "USER_SUSPEND",
          targetType: "USER",
          targetId: 5,
          reason: "스팸",
          createdAt: "2026-12-04 09:00:00",
        },
      ],
      nextCursor: 10,
    })
    .mockResolvedValueOnce({ items: [], nextCursor: null });

  renderAt("/admin/logs");

  expect(await screen.findByText("회원 정지")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));

  await waitFor(() => expect(mocked.getActionLogs).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 10 })));
  await waitFor(() => expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull());
});

test("갱신 가능 기간이 아니면 갱신 요청 폼 대신 안내를 보여 준다 (서버 판정)", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);

  renderAt("/admin/term");

  expect(await screen.findByText("임기 만료 30일 이내에만 갱신을 요청할 수 있습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "갱신 요청" })).toBeNull();
});

test("갱신 요청 목록은 20건씩 나눠 받고, 다음 쪽 버튼으로 page를 바꿔 요청한다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);
  mocked.getAdminRequests.mockResolvedValue({ items: [], total: 45 });

  renderAt("/admin/term");

  expect(await screen.findByText("1 / 3")).toBeInTheDocument();
  expect(mocked.getAdminRequests).toHaveBeenLastCalledWith({ type: "RENEWAL", page: 1, limit: 20 });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(await screen.findByText("2 / 3")).toBeInTheDocument();
  expect(mocked.getAdminRequests).toHaveBeenLastCalledWith({ type: "RENEWAL", page: 2, limit: 20 });
});

// 정지·탈퇴 계정의 세션은 상태 변경 때 무효화되어 정상 흐름에서는 나오지 않는다 (세션 무효화 정책 유지).
// 남아 있는 경우에도 안내 화면 없이 로그인 화면으로 보낸다.
test("정지·탈퇴 상태의 세션이 남아 있으면 관리자 화면 대신 로그인 화면으로 보낸다 (방어 경로)", async () => {
  mocked.fetchMe.mockResolvedValue(session({ user: { role: "ADMIN", status: "SUSPENDED" } }));

  renderAt("/admin");

  expect(await screen.findByRole("heading", { name: "관리자 로그인" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
});

// 로그아웃은 전역 머리글에만 있다. 관리자 화면 틀과 권한 없음 화면에 다시 두면 중복이 생긴다 (2026-12-18)
test("관리자 화면 틀과 권한 없음 화면에는 로그아웃 버튼을 따로 두지 않는다", async () => {
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);
  const admin = renderAt("/admin");
  expect(await screen.findByRole("navigation", { name: "관리자 메뉴" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
  admin.unmount();

  mocked.fetchMe.mockResolvedValue(
    session({
      user: { role: "USER" },
      adminTerm: {
        adminExpiresAt: null,
        remainingDays: null,
        pendingNomination: { id: 1, expiresAt: "2027-01-01 00:00:00" },
      },
    }),
  );
  renderAt("/admin");
  expect(await screen.findByText("이 계정에는 관리자 권한이 없습니다.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
});

test("관리자 가드의 상태 화면과 하위 화면은 각자 문서 제목을 쓴다", async () => {
  // 1) 확인 중: 응답이 오지 않는 동안
  mocked.fetchMe.mockReturnValue(new Promise(() => {}));
  const checking = renderAt("/admin");
  expect(document.title).toBe("관리자 확인 중 · Orbit");
  checking.unmount();

  // 2) 일반 회원: 권한 없음 안내
  mocked.fetchMe.mockResolvedValue(session({ user: { role: "USER", status: "ACTIVE" } }));
  const nominee = renderAt("/admin");
  expect(await screen.findByText("이 계정에는 관리자 권한이 없습니다.")).toBeInTheDocument();
  expect(document.title).toBe("관리자 권한 없음 · Orbit");
  nominee.unmount();

  // 3) 관리자: 가드는 제목을 덮지 않고 하위 페이지(대시보드)의 제목을 쓴다
  mocked.fetchMe.mockResolvedValue(session());
  mocked.getDashboard.mockResolvedValue(dashboard);
  renderAt("/admin");
  expect(await screen.findByRole("heading", { name: "대시보드" })).toBeInTheDocument();
  expect(document.title).toBe("관리자 대시보드 · Orbit");
});

test("관리자 가드가 세션을 확인하지 못하면 연결 오류 제목과 안내를 보여 준다", async () => {
  mocked.fetchMe.mockRejectedValue({ response: { status: 500, data: {} } });

  renderAt("/admin");

  expect(await screen.findByRole("alert")).toHaveTextContent("서버에 연결하지 못했습니다.");
  expect(document.title).toBe("관리자 연결 오류 · Orbit");
});
