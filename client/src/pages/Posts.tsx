import { Link, useSearchParams } from "react-router-dom";
import Pager from "../components/Pager";
import PostTable from "../components/PostTable";
import SortTabs from "../components/SortTabs";
import { usePostsPage } from "../queries/posts";
import { PAGE_SIZE, parsePage } from "../utils/pagination";
import { listHref, listSearchParams, parseSort } from "../utils/postQuery";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import { button, buttonRow, error as errorCls, loading as loadingCls, pageTitle } from "../ui/classes";

// 게시판: 번호 · 제목 · 좋아요 · 작성자 · 날짜 표. 정렬(최신순·인기순)을 바꿔도 페이지 수는 같은 조건으로 이어진다
// 글쓰기는 별도 화면(/write)에서 한다. 이 화면에는 입력 폼을 두지 않는다
function Posts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));
  const sort = parseSort(searchParams.get("sort"));

  const pageQuery = usePostsPage({ page, sort });
  useDocumentTitle("게시판");

  const posts = pageQuery.data?.items ?? [];
  const total = pageQuery.data?.total ?? 0;
  const error = pageQuery.isError ? "게시글을 불러오지 못했습니다. 서버를 확인하세요." : "";
  // 첫 로딩이거나, 다른 페이지나 정렬로 옮기는 중이면 이전 목록을 흐리게 두고 안내한다
  const loading = pageQuery.isPending || pageQuery.isPlaceholderData;
  // 행 번호. 최신순은 전체 건수에서 앞 페이지 분량을 뺀 번호(최신 글이 가장 큼), 인기순은 순위(1위부터)
  const numberOf =
    sort === "popular"
      ? (index: number) => (page - 1) * PAGE_SIZE + index + 1
      : (index: number) => total - (page - 1) * PAGE_SIZE - index;

  // 페이지를 옮길 때는 현재 정렬을 유지한다 (정렬 전환은 SortTabs가 1페이지로 보낸다)
  const goToPage = (next: number) => setSearchParams(listSearchParams({ page: next, sort }));

  return (
    <div>
      <h2 className={pageTitle}>게시판</h2>
      <div className={buttonRow}>
        <Link to="/write" className={button()}>
          글쓰기
        </Link>
      </div>

      <SortTabs current={sort} hrefFor={(next) => listHref("/posts", { sort: next, page: 1 })} />

      {error && (
        <p role="alert" className={errorCls}>
          {error}
        </p>
      )}

      <PostTable
        posts={posts}
        numberOf={numberOf}
        stale={pageQuery.isPlaceholderData}
        loading={loading}
        emptyText={error ? null : "아직 게시글이 없습니다."}
      />

      {loading && (
        <p role="status" className={`${loadingCls} mt-3`}>
          불러오는 중...
        </p>
      )}

      <Pager page={page} total={total} label="게시글 페이지" onChange={goToPage} />
    </div>
  );
}

export default Posts;
