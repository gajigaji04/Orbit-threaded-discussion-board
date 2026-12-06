import { Link, useSearchParams } from "react-router-dom";
import Pager from "../components/Pager";
import PostTable from "../components/PostTable";
import SortTabs from "../components/SortTabs";
import { usePostsPage } from "../queries/posts";
import { PAGE_SIZE, parsePage } from "../utils/pagination";
import { listHref, listSearchParams, parseSort } from "../utils/postQuery";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import { button, pageHead, pageTitleInline } from "../ui/classes";

// 게시판: 번호 · 제목 · 좋아요 · 작성자 · 날짜 표. 정렬(최신순·인기순)을 바꿔도 페이지 수는 같은 조건으로 이어진다
// 제목 줄의 글쓰기가 이 화면의 주 동작이다 (헤더의 글쓰기는 보조). 글쓰기 화면은 별도 경로(/write)다
function Posts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));
  const sort = parseSort(searchParams.get("sort"));

  const pageQuery = usePostsPage({ page, sort });
  useDocumentTitle("게시판");

  const posts = pageQuery.data?.items ?? [];
  const total = pageQuery.data?.total ?? 0;
  // 첫 로딩이거나, 다른 페이지나 정렬로 옮기는 중이면 이전 목록을 흐리게 두고 안내한다
  const loading = pageQuery.isPending || pageQuery.isPlaceholderData;
  // 오류는 표 본문 안에서 다시 시도할 수 있게 보여 준다
  const error = pageQuery.isError
    ? { message: "게시글을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.", onRetry: () => void pageQuery.refetch() }
    : null;
  // 행 번호. 최신순은 전체 건수에서 앞 페이지 분량을 뺀 번호(최신 글이 가장 큼), 인기순은 순위(1위부터)
  const numberOf =
    sort === "popular"
      ? (index: number) => (page - 1) * PAGE_SIZE + index + 1
      : (index: number) => total - (page - 1) * PAGE_SIZE - index;

  // 페이지를 옮길 때는 현재 정렬을 유지한다 (정렬 전환은 SortTabs가 1페이지로 보낸다)
  const goToPage = (next: number) => setSearchParams(listSearchParams({ page: next, sort }));

  return (
    <div>
      <div className={pageHead}>
        <h2 className={pageTitleInline}>게시판</h2>
        <Link to="/write" className={button()}>
          글쓰기
        </Link>
      </div>

      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <SortTabs current={sort} hrefFor={(next) => listHref("/posts", { sort: next, page: 1 })} />
        {pageQuery.isSuccess && <p className="m-0 pb-1.5 font-mono text-[0.8rem] text-ink-faint">전체 {total}건</p>}
      </div>

      <PostTable
        posts={posts}
        numberOf={numberOf}
        stale={pageQuery.isPlaceholderData}
        loading={loading}
        error={error}
        emptyText={
          <>
            아직 글이 없습니다. <Link to="/write">첫 글을 남겨 보세요.</Link>
          </>
        }
      />

      <Pager page={page} total={total} label="게시글 페이지" onChange={goToPage} />
    </div>
  );
}

export default Posts;
