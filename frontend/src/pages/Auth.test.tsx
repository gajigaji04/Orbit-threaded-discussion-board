// 일반 회원 로그인·회원가입 화면 테스트. API는 모두 목으로 바꾼다.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import App from "../App";
import * as api from "../api";
import { queryClient } from "../lib/queryClient";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMe: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
}));

const mocked = vi.mocked(api);

// 서버 오류 응답 모양 (axios 오류의 response)
const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } });

function goTo(path: string) {
  window.history.pushState({}, "", path);
}

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  // 기본: 로그인 안 된 상태
  mocked.fetchMe.mockRejectedValue(httpError(401, { error: "Unauthorized" }));
});

describe("로그인 화면", () => {
  test("빈 입력은 서버를 부르지 않고 안내한다", async () => {
    goTo("/login");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "로그인" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("이메일과 비밀번호를 입력하세요.");
    expect(mocked.login).not.toHaveBeenCalled();
  });

  test("성공하면 입력한 이메일을 공백 없이 보내고 홈으로 간다", async () => {
    mocked.login.mockResolvedValue({
      user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
    });
    goTo("/login");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("이메일"), { target: { value: "  a@example.com " } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "secret-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    await waitFor(() => expect(mocked.login).toHaveBeenCalledWith("a@example.com", "secret-pass"));
    await waitFor(() => expect(window.location.pathname).toBe("/"));
  });

  test("잘못된 자격 증명은 한국어 문구를 보여 준다 (서버 영문 문구는 쓰지 않는다)", async () => {
    mocked.login.mockRejectedValue(httpError(401, { error: "Invalid email or password", code: "INVALID_CREDENTIALS" }));
    goTo("/login");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("이메일"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    expect(await screen.findByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeInTheDocument();
    expect(screen.queryByText(/Invalid email/)).toBeNull();
  });

  test("정지 계정은 사유와 해제 예정을 보여 준다", async () => {
    mocked.login.mockRejectedValue(
      httpError(403, {
        error: "Account is suspended",
        code: "ACCOUNT_SUSPENDED",
        suspendReason: "반복 광고",
        suspendedUntil: null,
      }),
    );
    goTo("/login");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("이메일"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    expect(await screen.findByText("사유: 반복 광고")).toBeInTheDocument();
    expect(screen.getByText("해제 예정: 무기한")).toBeInTheDocument();
  });

  test("이미 로그인된 활성 회원은 로그인 화면 대신 홈으로 간다", async () => {
    mocked.fetchMe.mockResolvedValue({
      user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
    });
    goTo("/login");
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe("/"));
  });
});

describe("회원가입 화면", () => {
  test("빈 아이디는 서버를 부르지 않고 안내한다", async () => {
    goTo("/signup");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "회원가입" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("아이디를 입력하세요.");
    expect(mocked.signup).not.toHaveBeenCalled();
  });

  test("형식이 틀린 이메일은 서버를 부르지 않는다", async () => {
    goTo("/signup");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("아이디"), { target: { value: "newbie" } });
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "not-an-email" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "회원가입" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("이메일 형식이 올바르지 않습니다.");
    expect(mocked.signup).not.toHaveBeenCalled();
  });

  test("아이디는 50자, 닉네임은 50자를 넘으면 안내한다", async () => {
    goTo("/signup");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("아이디"), { target: { value: "a".repeat(51) } });
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "회원가입" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("아이디는 50자 이하로 입력하세요.");
  });

  test("성공하면 공백을 제거해 보내고, 세션 없이 로그인 안내를 보여 준다", async () => {
    mocked.signup.mockResolvedValue({
      id: 7,
      username: "newbie",
      email: "new@example.com",
      nickname: "newbie",
      bio: null,
      createdAt: "2026-12-05 10:00:00",
    });
    goTo("/signup");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("아이디"), { target: { value: " newbie " } });
    fireEvent.change(screen.getByLabelText("닉네임 (선택)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: " new@example.com " } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw-1234" } });
    fireEvent.click(screen.getByRole("button", { name: "회원가입" }));
    await waitFor(() =>
      expect(mocked.signup).toHaveBeenCalledWith({ username: "newbie", email: "new@example.com", password: "pw-1234" }),
    );
    expect(await screen.findByText("가입이 완료되었습니다. 이제 로그인할 수 있습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하러 가기" })).toHaveAttribute("href", "/login");
  });

  test("재가입 차단과 중복은 같은 일반 문구로 보여 준다 (차단 여부를 드러내지 않는다)", async () => {
    mocked.signup.mockRejectedValue(httpError(409, { error: "Duplicate entry" }));
    goTo("/signup");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("아이디"), { target: { value: "newbie" } });
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "회원가입" }));
    expect(await screen.findByText("이미 사용 중이거나 사용할 수 없는 아이디 또는 이메일입니다.")).toBeInTheDocument();
    expect(screen.queryByText(/Duplicate/)).toBeNull();
  });

  test("보이지 않는 문자가 든 아이디는 서버 코드에 맞는 한국어 문구를 보여 준다", async () => {
    mocked.signup.mockRejectedValue(
      httpError(400, { error: "username contains invalid characters", code: "USERNAME_INVALID_CHARS" }),
    );
    goTo("/signup");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("아이디"), { target: { value: "new\u200bbie" } });
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "회원가입" }));
    expect(await screen.findByText(/아이디에 사용할 수 없는 문자가 있습니다/)).toBeInTheDocument();
    expect(screen.queryByText(/invalid characters/)).toBeNull();
  });
});

describe("헤더 계정 메뉴", () => {
  test("로그인 안 된 상태의 헤더에는 로그인만 보여 준다 (회원가입은 로그인 화면에서 연결)", async () => {
    goTo("/");
    render(<App />);
    expect(await screen.findByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("link", { name: "회원가입" })).toBeNull();
  });

  test("로그인 화면 하단에서 회원가입 화면으로 갈 수 있다", async () => {
    goTo("/login");
    render(<App />);
    expect(await screen.findByRole("link", { name: "회원가입" })).toHaveAttribute("href", "/signup");
  });

  test("로그인된 상태에는 로그아웃 버튼을 보여 준다", async () => {
    mocked.fetchMe.mockResolvedValue({
      user: { id: 1, username: "tester", email: "a@example.com", role: "USER", status: "ACTIVE" },
      csrfToken: "csrf",
      adminTerm: { adminExpiresAt: null, remainingDays: null, pendingNomination: null },
    });
    goTo("/");
    render(<App />);
    expect(await screen.findByRole("button", { name: "로그아웃" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "로그인" })).toBeNull();
  });
});
