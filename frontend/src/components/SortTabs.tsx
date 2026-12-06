// 정렬 전환 (최신순 · 인기순). 링크라서 주소가 바뀌고, 검색어 같은 다른 조건은 호출하는 쪽이 이어 붙인다
// 모양은 홈 피드의 밑줄 탭과 같다 (버튼이 아니므로 채움 버튼의 무게를 주지 않는다)
import { Link } from "react-router-dom";
import type { PostSort } from "../types";
import { feedTab, feedTabs } from "../ui/classes";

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
    <nav aria-label="정렬" className={feedTabs}>
      {SORTS.map((item) => {
        const active = item.value === current;
        return (
          <Link
            key={item.value}
            to={hrefFor(item.value)}
            aria-current={active ? "true" : undefined}
            className={feedTab}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default SortTabs;
