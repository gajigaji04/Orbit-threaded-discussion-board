// 정렬 전환 (최신순 · 인기순). 링크라서 주소가 바뀌고, 검색어 같은 다른 조건은 호출하는 쪽이 이어 붙인다
import { Link } from "react-router-dom";
import type { PostSort } from "../types";
import { button } from "../ui/classes";

const SORTS: { value: PostSort; label: string }[] = [
  { value: "latest", label: "최신순" },
  { value: "popular", label: "인기순" },
];

interface SortTabsProps {
  current: PostSort;
  // 정렬을 바꾼 주소를 만든다 (페이지는 1로 돌아간다)
  hrefFor: (sort: PostSort) => string;
}

function SortTabs({ current, hrefFor }: SortTabsProps) {
  return (
    <nav aria-label="정렬" className="mb-3 flex flex-wrap gap-2">
      {SORTS.map((item) => {
        const active = item.value === current;
        return (
          <Link
            key={item.value}
            to={hrefFor(item.value)}
            aria-current={active ? "true" : undefined}
            className={`${button({ small: true })}${active ? "" : " opacity-60"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default SortTabs;
