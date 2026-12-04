import { Link } from "react-router-dom";
import { FiAlignJustify } from "react-icons/fi";
import { SiStardock } from "react-icons/si";

interface HeaderProps {
  toggleSidebar: () => void;
}

// 마스트헤드: 아이보리 바탕 + 이중 괘선
const headerCls =
  "sticky top-0 z-20 flex h-14 items-center justify-between border-b-[3px] border-double border-ink bg-paper pr-4 pl-2 max-[720px]:h-[52px] max-[720px]:pr-2 max-[720px]:pl-1";
const contentCls = "flex items-center gap-1";
// 사이드바 토글 버튼: 평평하고 hover 때만 테두리가 생김
const toggleCls =
  "m-0 inline-flex size-10 cursor-pointer items-center justify-center border border-transparent bg-transparent p-0 text-[1.35rem] text-ink transition-[background-color,border-color] duration-(--duration-fast) ease-std hover:border-ink hover:bg-paper-deep active:bg-rule-soft";
// 제목 링크: 픽셀 글꼴, 끝에 깜빡이는 커서
const titleCls =
  "flex items-center gap-2 px-1.5 py-0.5 font-pixel text-[1.25rem] font-bold tracking-[0.02em] text-ink no-underline visited:text-ink hover:bg-mark hover:text-ink after:inline-block after:ml-0.5 after:h-[1em] after:w-2 after:bg-ink after:content-[''] after:animate-header-cursor max-[720px]:text-[1.1rem]";
const logoIconCls = "m-0 text-[1.1rem] text-ink";

function Header({ toggleSidebar }: HeaderProps) {
  return (
    <header className={headerCls}>
      <div className={contentCls}>
        {/* 사이드바 토글 버튼 */}
        <button onClick={toggleSidebar} className={toggleCls} aria-label="사이드바 열기/닫기">
          <FiAlignJustify />
        </button>

        {/* 헤더 타이틀 */}
        <Link to="/" className={titleCls}>
          <SiStardock className={logoIconCls} />
          Orbit
        </Link>
      </div>
    </header>
  );
}

export default Header;
