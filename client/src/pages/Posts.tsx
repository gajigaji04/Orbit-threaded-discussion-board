import { FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../queries/auth";
import { useCreatePost, usePostsPage } from "../queries/posts";
import { formatDate } from "../utils/formatDate";
import { authorName } from "../utils/authorLabel";
import { getErrorMessage } from "../utils/apiError";
import { PAGE_SIZE, parsePage, totalPages } from "../utils/pagination";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import {
  boardAuthor,
  boardDate,
  boardEmpty,
  boardHead,
  boardNum,
  boardRow,
  boardTable,
  boardTitle,
  boardWrap,
  button,
  error as errorCls,
  formCard,
  input,
  loading as loadingCls,
  notice,
  pager as pagerCls,
  pageTitle,
  postLink,
  postLinkTitle,
  stale,
  submitEnd,
  textarea,
} from "../ui/classes";

// 스레드 게시판: 번호 · 제목 · 날짜 표. 번호는 최신 글이 가장 큰 번호로 매겨진다
function Posts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));

  const pageQuery = usePostsPage(page);
  const auth = useAuth();
  const createMutation = useCreatePost();
  useDocumentTitle("게시판");

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  // 비회원 글쓰기 전용 (로그인하지 않은 방문자에게만 보인다)
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState("");
  // 로그인하지 않은 방문자는 비회원 글을 쓴다 (docs/10 3-10절). 확인 중(undefined)에는 폼을 보이지 않는다
  const isGuestWriter = auth.data === null;
  const canWrite = isGuestWriter || auth.data?.user.status === "ACTIVE";

  const posts = pageQuery.data?.items ?? [];
  const total = pageQuery.data?.total ?? 0;
  const listError = pageQuery.isError ? "게시글을 불러오지 못했습니다. 서버를 확인하세요." : "";
  const error = formError || listError;
  // 첫 로딩이거나, 다른 페이지로 옮기는 중이면 이전 목록을 흐리게 두고 안내한다
  const loading = pageQuery.isPending || pageQuery.isPlaceholderData;
  const pages = totalPages(total);
  // 이 페이지 첫 줄의 번호 (최신순이므로 전체 건수에서 앞 페이지 분량을 뺀다)
  const firstNumber = total - (page - 1) * PAGE_SIZE;

  const goToPage = (next: number) => {
    setSearchParams(next === 1 ? {} : { page: String(next) });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setFormError("제목과 내용을 모두 입력하세요.");
      return;
    }
    if (isGuestWriter && password.length < 4) {
      setFormError("비밀번호는 4자 이상 입력하세요. 수정과 삭제에 필요합니다.");
      return;
    }
    try {
      await createMutation.mutateAsync(isGuestWriter ? { title, content, password, nickname } : { title, content });
      setTitle("");
      setContent("");
      setNickname("");
      setPassword("");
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

      {/* 로그인하지 않으면 비회원 글로 쓴다. 로그인하면 회원 글로 쓴다. 확인 중에는 아무것도 보이지 않는다 */}
      {isGuestWriter && (
        <p role="status" className={notice}>
          로그인하지 않아도 글을 쓸 수 있습니다. 글은 쓸 때 정한 비밀번호로 수정·삭제합니다. <Link to="/login">로그인</Link>하면 회원 글로 씁니다.
        </p>
      )}
      {canWrite && (
      <form className={formCard} onSubmit={handleSubmit}>
        <input
          className={input}
          aria-label="제목"
          placeholder="제목"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className={textarea}
          aria-label="내용"
          placeholder="내용"
          rows={4}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        {isGuestWriter && (
          <>
            <input
              className={input}
              aria-label="닉네임"
              placeholder="닉네임 (선택, 비워 두면 비회원으로 표시)"
              maxLength={50}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
            <input
              className={input}
              type="password"
              aria-label="비밀번호"
              placeholder="비밀번호 (4자 이상, 수정·삭제 때 필요)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </>
        )}
        <button type="submit" disabled={createMutation.isPending} className={`${button()} ${submitEnd}`}>
          글쓰기
        </button>
      </form>
      )}

      {error && (
        <p role="alert" className={errorCls}>
          {error}
        </p>
      )}

      <div className={`${boardWrap}${pageQuery.isPlaceholderData ? ` ${stale}` : ""}`}>
        <table className={boardTable}>
          <thead>
            <tr>
              <th scope="col" className={`${boardHead} w-[64px] text-center`}>
                번호
              </th>
              <th scope="col" className={boardHead}>
                제목
              </th>
              <th scope="col" className={`${boardHead} w-[140px] max-[720px]:hidden`}>
                작성자
              </th>
              <th scope="col" className={`${boardHead} w-[120px] text-right max-[720px]:hidden`}>
                날짜
              </th>
            </tr>
          </thead>
          <tbody>
            {posts.map((post, index) => (
              <tr key={post.id} className={boardRow}>
                <td className={boardNum}>{firstNumber - index}</td>
                <td className={boardTitle}>
                  <Link to={`/posts/${post.id}`} className={postLink}>
                    <span className={postLinkTitle}>{post.title}</span>
                  </Link>
                  {/* 좁은 화면에서는 작성자와 날짜를 제목 아래에 붙인다 */}
                  <span className="block text-[0.8rem] text-ink-soft min-[721px]:hidden">{authorName(post)}</span>
                  <time className="block font-mono text-[0.75rem] text-ink-faint min-[721px]:hidden" dateTime={post.createdAt}>
                    {formatDate(post.createdAt)}
                  </time>
                </td>
                <td className={boardAuthor}>{authorName(post)}</td>
                <td className={boardDate}>
                  <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
                </td>
              </tr>
            ))}
            {!loading && posts.length === 0 && !error && (
              <tr>
                <td colSpan={4} className={boardEmpty}>
                  아직 게시글이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {loading && (
        <p role="status" className={`${loadingCls} mt-3`}>
          불러오는 중...
        </p>
      )}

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
