import { Link, NavLink } from "react-router-dom";
import { SiStardock } from "react-icons/si";
import { useAuth, useLogout } from "../queries/auth";
import { siteHeader, siteHeaderInner, siteNav, siteNavLink, siteTitle } from "../ui/classes";

// 사이트 메뉴: 상단 가로 메뉴 (사이드바 없음). 현재 페이지는 NavLink가 aria-current="page"를 붙인다
// 소개와 문의는 헤더에 두지 않는다 (주소는 유지, 문의는 푸터에서 연결)
const menuItems = [
  { to: "/", label: "홈", end: true },
  { to: "/posts", label: "게시판", end: false },
];

// 로그인 상태에 따라 메뉴가 바뀐다. 확인 중(undefined)에는 계정 메뉴를 그리지 않는다
function AccountMenu() {
  const auth = useAuth();
  const logout = useLogout();
  if (auth.data === undefined) return null;
  if (auth.data) {
    return (
      <button type="button" className={`${siteNavLink} bg-transparent`} onClick={() => logout.mutate()} disabled={logout.isPending}>
        로그아웃
      </button>
    );
  }
  // 비로그인에는 로그인만 둔다. 회원가입은 로그인 화면 하단에서 연결한다
  return (
    <NavLink to="/login" className={siteNavLink}>
      로그인
    </NavLink>
  );
}

function Header() {
  return (
    <header className={siteHeader}>
      <div className={siteHeaderInner}>
        <Link to="/" className={siteTitle}>
          <SiStardock className="mr-1.5 inline-block align-[-0.15em]" aria-hidden="true" />
          Orbit
        </Link>
        <nav aria-label="주 메뉴" className={siteNav}>
          {menuItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={siteNavLink}>
              {item.label}
            </NavLink>
          ))}
          <AccountMenu />
        </nav>
      </div>
    </header>
  );
}

export default Header;
