import { NavLink } from "react-router-dom";
import type { IconType } from "react-icons";

import { FaHouse } from "react-icons/fa6";
import { FaUser } from "react-icons/fa";
import { IoChatboxEllipses } from "react-icons/io5";
import { MdEmail } from "react-icons/md";

const menuItems: { to: string; label: string; icon: IconType }[] = [
  { to: "/", label: "Home", icon: FaHouse },
  { to: "/posts", label: "Posts", icon: IoChatboxEllipses },
  { to: "/about", label: "About", icon: FaUser },
  { to: "/contact", label: "Contact", icon: MdEmail },
];

// 옛 프레임 메뉴처럼 좁고 고정된 사이드바. 모바일에서는 상단 가로 메뉴가 된다
const sidebarOpenCls =
  "flex-[0_0_200px] w-[200px] overflow-clip border-r border-rule bg-paper-deep transition-[flex-basis,width,visibility] duration-(--duration-slow) ease-std max-[720px]:static max-[720px]:w-full max-[720px]:flex-none max-[720px]:border-r-0 max-[720px]:border-b max-[720px]:transition-none";
const sidebarClosedCls =
  "flex-[0_0_0px] w-0 overflow-clip border-r-0 bg-paper-deep invisible transition-[flex-basis,width,visibility] duration-(--duration-slow) ease-std max-[720px]:hidden";
const wrapperCls =
  "sticky top-14 w-[200px] px-4 py-6 text-ink-soft max-[720px]:static max-[720px]:w-full max-[720px]:py-2";
const menuCls = "mb-8 max-[720px]:m-0";
const titleCls =
  "m-0 mb-2.5 border-b border-dotted border-ink-faint px-2 pb-1.5 font-pixel text-[0.75rem] font-normal tracking-[0.12em] text-ink-faint uppercase max-[720px]:hidden";
const listCls = "m-0 list-none p-0 [&>li+li]:mt-0.5 max-[720px]:flex max-[720px]:flex-wrap max-[720px]:gap-1 max-[720px]:[&>li+li]:mt-0";
const iconCls = "flex-none !text-[14px] opacity-80";

const itemBase =
  "flex items-center gap-2.5 border border-transparent py-1.5 text-[0.95rem] text-ink no-underline visited:text-ink transition-[background-color,color,padding-left] duration-(--duration-fast) ease-std max-[720px]:py-1 max-[720px]:text-[0.9rem] max-[720px]:pr-2.5";
const itemIdle = `${itemBase} pl-2 pr-2 hover:bg-mark hover:pl-3 hover:text-ink max-[720px]:pl-2.5 max-[720px]:hover:pl-2.5`;
// 현재 페이지: 반전된 선택 막대
const itemActive = `${itemBase} bg-ink pl-3 text-paper visited:text-paper hover:bg-ink hover:text-paper max-[720px]:pl-2.5`;

interface SidebarProps {
  isOpen: boolean;
}

export default function Sidebar({ isOpen }: SidebarProps) {
  return (
    <aside className={isOpen ? sidebarOpenCls : sidebarClosedCls}>
      <div className={wrapperCls}>
        <div className={menuCls}>
          <h3 className={titleCls}>Dashboard</h3>
          <ul className={listCls}>
            {menuItems.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === "/"}
                  className={({ isActive }) => (isActive ? itemActive : itemIdle)}
                >
                  <Icon className={iconCls} />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
