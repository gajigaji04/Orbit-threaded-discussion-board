import { FaGithub } from "react-icons/fa";
import { Link } from "react-router-dom";

// 문서 바닥에 붙는 간결한 콜로폰
const footerCls =
  "flex items-center justify-center gap-3 border-t border-ink bg-paper px-4 py-3.5 font-pixel text-[0.75rem] tracking-[0.04em] text-ink-soft";
const githubCls =
  "inline-flex size-7 items-center justify-center border border-transparent text-base text-ink visited:text-ink transition-[background-color,border-color] duration-(--duration-fast) ease-std hover:border-ink hover:bg-mark";

function Footer() {
  return (
    <footer className={footerCls}>
      <p className="m-0">&copy; 2023&ndash;2026 Orbit</p>
      <Link to="/contact" className="text-ink-soft no-underline hover:text-link">
        문의
      </Link>
      <a
        href="https://github.com/gajigaji04/Orbit-threaded-discussion-board"
        target="_blank"
        rel="noreferrer"
        aria-label="GitHub"
        className={githubCls}
      >
        <FaGithub />
      </a>
    </footer>
  );
}

export default Footer;
