// 페이지 이동 (이전 · 다음). 전체 건수가 한 페이지 이하이면 그리지 않는다
import { PAGE_SIZE, totalPages } from "../utils/pagination";
import { button, pager as pagerCls } from "../ui/classes";

interface PagerProps {
  page: number;
  total: number;
  label: string;
  onChange: (page: number) => void;
}

function Pager({ page, total, label, onChange }: PagerProps) {
  if (total <= PAGE_SIZE) return null;
  const pages = totalPages(total);
  return (
    <nav className={`${pagerCls} pager`} aria-label={label}>
      <button
        type="button"
        className={button({ tone: "secondary", small: true })}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        이전
      </button>
      <span>
        {page} / {pages}
      </span>
      <button
        type="button"
        className={button({ tone: "secondary", small: true })}
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        다음
      </button>
    </nav>
  );
}

export default Pager;
