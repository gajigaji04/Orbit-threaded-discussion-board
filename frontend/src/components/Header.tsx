import { Link, NavLink } from "react-router-dom";
import { loginState } from "../utils/returnTo";
import { SiStardock } from "react-icons/si";
import { useAuth, useLogout } from "../queries/auth";
import NotificationLink from "./NotificationLink";
import { button, siteHeader, siteHeaderNav, siteHeaderTop, siteNavLink, siteTitle } from "../ui/classes";

// 머리글: 위 줄은 이름·계정·글쓰기, 아래 줄은 메뉴 띠. 현재 페이지는 NavLink가 aria-current="page"를 붙인다
// 소개와 문의는 머리글에 두지 않는다 (주소는 유지, 문의는 푸터에서 연결)
const menuItems = [
  { to: "/", label: "피드", end: true },
  { to: "/posts", label: "게시판", end: false },
  { to: "/search", label: "검색", end: false },
];

// 로그인 상태에 따라 계정 메뉴가 바뀐다. 확인 중(undefined)에는 그리지 않는다
function AccountMenu() {
  const auth = useAuth();
  const logout = useLogout();
  if (auth.data === undefined) return null;
  if (auth.data) {
    return (
      <>
        {/* 본인 프로필 (docs/10 4-4절). 수정은 프로필 페이지에서 한다 */}
        <NavLink to={`/users/${auth.data.user.id}`} className={siteNavLink}>
          내 프로필
        </NavLink>
        <button
          type="button"
          className={`${siteNavLink} bg-transparent`}
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
        >
          로그아웃
        </button>
      </>
    );
  }
  // 비로그인에는 로그인만 둔다. 회원가입은 로그인 화면 하단에서 연결한다
  return (
    <NavLink to="/login" state={loginState()} className={siteNavLink}>
      로그인
    </NavLink>
  );
}

function Header() {
  return (
    <header className={siteHeader}>
      <div className={siteHeaderTop}>
        <Link to="/" className={siteTitle}>
          {/* 행성 아이콘 (Orbit 로고). 2023년부터 쓰던 심볼을 되돌렸다 */}
          <SiStardock aria-hidden="true" className="size-[1.1em] shrink-0 text-brand" />
          Orbit
        </Link>
        {/* 좁은 화면(390px)에서 글자가 꺾이지 않도록 항목은 줄바꿈하지 않고, 공간이 모자라면 항목 단위로 다음 줄로 간다 */}
        <div className="flex flex-wrap items-center justify-end gap-2 max-[420px]:gap-1 [&>a]:whitespace-nowrap">
          <NotificationLink />
          <AccountMenu />
          <Link to="/write" className={button({ tone: "secondary", small: true })}>
            글쓰기
          </Link>
        </div>
      </div>
      <nav aria-label="주 메뉴" className={siteHeaderNav}>
        {menuItems.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={siteNavLink}>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}

export default Header;
