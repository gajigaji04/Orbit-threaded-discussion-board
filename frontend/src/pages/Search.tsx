// 검색 화면. 제목과 본문에서 찾고, 닉네임은 찾지 않는다 (docs/04 검색 절).
// 검색어·정렬·페이지는 주소에 둔다 (/search?q=...&sort=popular&page=2). 규칙에 맞지 않는 검색어는 서버에 보내지 않는다
import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Pager from "../components/Pager";
import PostTable from "../components/PostTable";
import SortTabs from "../components/SortTabs";
import { usePostsPage } from "../queries/posts";
import { PAGE_SIZE, parsePage } from "../utils/pagination";
import { listHref, listSearchParams, parseSort, searchError } from "../utils/postQuery";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import {
  button,
  error as errorCls,
  formRow,
  inlineInput,
  notice,
  pageTitle,
  submitEnd,
} from "../ui/classes";

function Search() {
  useDocumentTitle("검색");
  const [searchParams, setSearchParams] = useSearchParams();
  const term = (searchParams.get("q") ?? "").trim();
  const page = parsePage(searchParams.get("page"));
  const sort = parseSort(searchParams.get("sort"));

  // 입력칸은 주소의 검색어를 따라간다 (뒤로 가기로 바뀌어도 맞춘다)
  const [draft, setDraft] = useState(term);
  const [formError, setFormError] = useState("");
  useEffect(() => {
    setDraft(term);
  }, [term]);

  const hasTerm = term !== "";
  const invalid = hasTerm ? searchError(term) : null;
  const searchOn = hasTerm && invalid === null;
  const pageQuery = usePostsPage({ page, sort, q: term }, { enabled: searchOn });

  const posts = searchOn ? (pageQuery.data?.items ?? []) : [];
  const total = searchOn ? (pageQuery.data?.total ?? 0) : 0;
  // 첫 검색이거나 다른 페이지·정렬로 옮기는 중이면 이전 결과를 흐리게 둔다
  const loading = searchOn && (pageQuery.isPending || pageQuery.isPlaceholderData);
  const numberOf =
    sort === "popular"
      ? (index: number) => (page - 1) * PAGE_SIZE + index + 1
      : (index: number) => total - (page - 1) * PAGE_SIZE - index;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = draft.trim();
    const message = searchError(next);
    if (message) {
      setFormError(message);
      return;
    }
    setFormError("");
    // 새 검색은 1페이지부터, 정렬은 유지한다
    setSearchParams(listSearchParams({ q: next, sort }));
  };

  const shownError = formError || invalid || "";

  return (
    <div>
      <h2 className={pageTitle}>검색</h2>

      <form role="search" aria-label="게시글 검색" className={`${formRow} mb-4`} onSubmit={handleSubmit} noValidate>
        <input
          className={inlineInput}
          type="search"
          aria-label="검색어"
          placeholder="제목이나 본문에서 찾을 말 (2자 이상)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className={`${button()} ${submitEnd}`}>
          검색
        </button>
      </form>

      {shownError && (
        <p role="alert" className={errorCls}>
          {shownError}
        </p>
      )}

      {!hasTerm && (
        <p className={notice}>검색어를 입력하세요. 제목과 본문에서 찾으며, 닉네임으로는 찾지 않습니다.</p>
      )}

      {searchOn && pageQuery.isError && (
        <p role="alert" className={errorCls}>
          검색 결과를 불러오지 못했습니다. 서버를 확인하세요.
        </p>
      )}

      {searchOn && !pageQuery.isError && (
        <>
          <p className="mb-2 text-[0.9rem] text-ink-soft" role="status">
            {loading ? "검색 중..." : `검색 결과 ${total}건`}
          </p>
          <SortTabs current={sort} hrefFor={(next) => listHref("/search", { q: term, sort: next, page: 1 })} />
          <PostTable
            posts={posts}
            numberOf={numberOf}
            stale={pageQuery.isPlaceholderData}
            loading={loading}
            emptyText="검색 결과가 없습니다."
          />
          <Pager
            page={page}
            total={total}
            label="검색 결과 페이지"
            onChange={(next) => setSearchParams(listSearchParams({ q: term, sort, page: next }))}
          />
        </>
      )}
    </div>
  );
}

export default Search;
