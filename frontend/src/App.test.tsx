import { render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import App from "./App";

// 홈이 최신 글을 불러오므로 네트워크 호출 대신 빈 목록을 돌려준다
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  getPostsPage: vi.fn(async () => ({ items: [], total: 0 })),
}));

// App은 BrowserRouter를 쓰므로 jsdom의 주소를 바꿔 경로를 정한다
function goTo(path: string) {
  window.history.pushState({}, "", path);
}

beforeEach(() => {
  goTo("/");
});

test("renders header title", () => {
  render(<App />);
  expect(screen.getByText("Orbit")).toBeInTheDocument();
});

test("헤더 메뉴는 피드·게시판·검색을 두고, 소개와 문의는 헤더에 없다", () => {
  render(<App />);
  const header = screen.getByRole("banner");
  expect(within(header).getByRole("link", { name: "피드" })).toBeInTheDocument();
  expect(within(header).getByRole("link", { name: "검색" })).toBeInTheDocument();
  expect(within(header).getByRole("link", { name: "게시판" })).toBeInTheDocument();
  expect(within(header).queryByRole("link", { name: "소개" })).toBeNull();
  expect(within(header).queryByRole("link", { name: "문의" })).toBeNull();
});

test("푸터에서 문의 화면으로 갈 수 있다", () => {
  render(<App />);
  const footer = screen.getByRole("contentinfo");
  expect(within(footer).getByRole("link", { name: "문의" })).toHaveAttribute("href", "/contact");
});

test("푸터 저장소 링크는 현재 GitHub 저장소를 가리킨다", () => {
  render(<App />);
  expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/gajigaji04/Orbit-threaded-discussion-board",
  );
});

test("등록되지 않은 주소는 404 화면을 보여 준다", () => {
  goTo("/no-such-page");
  render(<App />);
  expect(screen.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "홈으로 돌아가기" })).toHaveAttribute("href", "/");
  // 문서 제목도 본문 문구와 같은 "페이지를 찾을 수 없습니다"를 쓴다
  expect(document.title).toBe("페이지를 찾을 수 없습니다 · Orbit");
});

test("페이지마다 문서 제목이 바뀐다", () => {
  goTo("/about");
  const { unmount } = render(<App />);
  expect(document.title).toBe("소개 · Orbit");
  unmount();

  goTo("/contact");
  render(<App />);
  expect(document.title).toBe("문의 · Orbit");
});

test("소개와 문의는 영문 placeholder 대신 한국어 문구를 보여 준다", () => {
  goTo("/about");
  const { unmount } = render(<App />);
  expect(screen.getByRole("heading", { name: "소개" })).toBeInTheDocument();
  expect(screen.queryByText(/This is/)).toBeNull();
  unmount();

  goTo("/contact");
  render(<App />);
  expect(screen.getByRole("heading", { name: "문의" })).toBeInTheDocument();
  expect(screen.queryByText(/This is/)).toBeNull();
});
