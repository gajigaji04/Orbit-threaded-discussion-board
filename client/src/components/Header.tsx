import { Link, NavLink } from "react-router-dom";
import { SiStardock } from "react-icons/si";
import { siteHeader, siteHeaderInner, siteNav, siteNavLink, siteTitle } from "../ui/classes";

// 사이트 메뉴: 상단 가로 메뉴 (사이드바 없음). 현재 페이지는 NavLink가 aria-current="page"를 붙인다
const menuItems = [
  { to: "/", label: "홈", end: true },
  { to: "/posts", label: "게시판", end: false },
  { to: "/about", label: "소개", end: false },
  { to: "/contact", label: "문의", end: false },
];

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
        </nav>
      </div>
    </header>
  );
}

export default Header;
