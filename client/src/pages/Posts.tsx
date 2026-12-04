import { FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useCreatePost, usePostsPage } from "../queries/posts";
import { formatDate } from "../utils/formatDate";
import { getErrorMessage } from "../utils/apiError";
import { PAGE_SIZE, parsePage, totalPages } from "../utils/pagination";
import {
  button,
  error as errorCls,
  formCard,
  input,
  listMeta,
  loading as loadingCls,
  pager as pagerCls,
  pageTitle,
  postItem,
  postLink,
  postLinkTitle,
  postList,
  postListEmpty,
  stale,
  submitEnd,
  textarea,
} from "../ui/classes";

function Posts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));

  const pageQuery = usePostsPage(page);
  const createMutation = useCreatePost();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [formError, setFormError] = useState("");

  const posts = pageQuery.data?.items ?? [];
  const total = pageQuery.data?.total ?? 0;
  const listError = pageQuery.isError ? "게시글을 불러오지 못했습니다. 서버를 확인하세요." : "";
  const error = formError || listError;
  // 첫 로딩이거나, 다른 페이지로 옮기는 중이면 이전 목록을 흐리게 두고 안내한다
  const loading = pageQuery.isPending || pageQuery.isPlaceholderData;
  const pages = totalPages(total);

  const goToPage = (next: number) => {
    setSearchParams(next === 1 ? {} : { page: String(next) });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setFormError("제목과 내용을 모두 입력하세요.");
      return;
    }
    try {
      await createMutation.mutateAsync({ title, content });
      setTitle("");
      setContent("");
      setFormError("");
      // 새 글은 1페이지 맨 위에 보이므로 1페이지로 이동한다 (목록은 무효화되어 다시 받는다)
      if (page !== 1) goToPage(1);
    } catch (err) {
      setFormError(getErrorMessage(err, "게시글 작성에 실패했습니다."));
    }
  };

  return (
    <div>
      <h2 className={pageTitle}>게시판</h2>

      <form className={formCard} onSubmit={handleSubmit}>
        <input
          className={input}
          placeholder="제목"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className={textarea}
          placeholder="내용"
          rows={4}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <button type="submit" disabled={createMutation.isPending} className={`${button()} ${submitEnd}`}>
          글쓰기
        </button>
      </form>

      {error && <p className={errorCls}>{error}</p>}

      <ul className={`${postList} postList${pageQuery.isPlaceholderData ? ` ${stale}` : ""}`}>
        {posts.map((post) => (
          <li key={post.id} className={postItem}>
            <Link to={`/posts/${post.id}`} className={postLink}>
              <strong className={postLinkTitle}>{post.title}</strong>
            </Link>
            <time className={listMeta} dateTime={post.createdAt}>
              {formatDate(post.createdAt)}
            </time>
          </li>
        ))}
        {!loading && posts.length === 0 && !error && <p className={postListEmpty}>아직 게시글이 없습니다.</p>}
      </ul>

      {loading && <p className={loadingCls}>불러오는 중...</p>}

      {total > PAGE_SIZE && (
        <nav className={`${pagerCls} pager`} aria-label="게시글 페이지">
          <button type="button" className={button({ small: true })} disabled={page <= 1} onClick={() => goToPage(page - 1)}>
            이전
          </button>
          <span>
            {page} / {pages}
          </span>
          <button
            type="button"
            className={button({ small: true })}
            disabled={page >= pages}
            onClick={() => goToPage(page + 1)}
          >
            다음
          </button>
        </nav>
      )}
    </div>
  );
}

export default Posts;
