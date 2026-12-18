// 게시글 표 (번호 · 제목 · 좋아요 · 작성자 · 날짜). 게시판과 검색 결과가 같이 쓴다
// 로딩·오류·빈 목록은 표 본문 안의 한 칸으로 보여 준다 (표 밖에 따로 두지 않는다)
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Post } from "../types";
import { formatDate } from "../utils/formatDate";
import { authorName } from "../utils/authorLabel";
import {
  button,
  boardAuthor,
  boardDate,
  boardHead,
  boardNum,
  boardRow,
  boardStatusCell,
  boardStatusText,
  boardTable,
  boardTitle,
  boardWrap,
  error as errorCls,
  loading as loadingCls,
  postLink,
  postLinkTitle,
  stale as staleCls,
} from "../ui/classes";
import LikeButton from "./LikeButton";

export interface PostTableError {
  message: string;
  onRetry: () => void;
}

interface PostTableProps {
  posts: Post[];
  // 행 번호 (index는 이 페이지 안의 줄 번호). 최신순은 큰 번호부터, 인기순은 순위대로 매긴다
  numberOf: (index: number) => number;
  stale: boolean;
  // 첫 로딩처럼 표시할 줄이 없을 때만 로딩 칸을 보인다
  loading: boolean;
  // 목록을 가져오지 못했을 때. 주어지면 빈 목록 칸 대신 오류 칸을 보인다
  error?: PostTableError | null;
  // 줄이 없고 로딩·오류도 아닐 때 보일 문구. null이면 빈 칸을 그리지 않는다
  emptyText: ReactNode | null;
}

function PostTable({ posts, numberOf, stale, loading, error = null, emptyText }: PostTableProps) {
  // 표에 줄이 하나도 없을 때 본문에 보일 칸 (로딩 → 오류 → 빈 목록 순서)
  const statusRow = (() => {
    if (posts.length > 0) return null;
    if (loading) {
      return (
        <p role="status" className={`${loadingCls} m-0`}>
          불러오는 중...
        </p>
      );
    }
    if (error) {
      return (
        <div role="alert" className="mx-auto flex max-w-[30rem] flex-col items-center gap-3">
          <p className={`${errorCls} m-0 w-full`}>{error.message}</p>
          <button type="button" className={button({ tone: "secondary", small: true })} onClick={error.onRetry}>
            다시 시도
          </button>
        </div>
      );
    }
    if (emptyText !== null) return <p className={boardStatusText}>{emptyText}</p>;
    return null;
  })();

  return (
    <div className={`${boardWrap}${stale ? ` ${staleCls}` : ""}`}>
      <table className={boardTable}>
        <thead>
          <tr>
            <th scope="col" className={`${boardHead} w-[64px] text-center`}>
              번호
            </th>
            <th scope="col" className={boardHead}>
              제목
            </th>
            <th scope="col" className={`${boardHead} w-[120px] text-center`}>
              좋아요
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
              <td className={boardNum}>{numberOf(index)}</td>
              <td className={boardTitle}>
                <Link to={`/posts/${post.id}`} className={postLink}>
                  <span className={postLinkTitle}>{post.title}</span>
                </Link>
                {/* 좁은 화면에서는 작성자와 날짜를 제목 아래에 붙인다 */}
                <span className="block text-[0.8rem] text-ink-soft min-[721px]:hidden">{authorName(post)}</span>
                <time
                  className="block font-mono text-[0.75rem] text-ink-faint min-[721px]:hidden"
                  dateTime={post.createdAt}
                >
                  {formatDate(post.createdAt)}
                </time>
              </td>
              <td className="px-2 py-2 text-center align-middle">
                <LikeButton postId={post.id} likeCount={post.likeCount} likedByMe={post.likedByMe} />
              </td>
              <td className={boardAuthor}>{authorName(post)}</td>
              <td className={boardDate}>
                <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
              </td>
            </tr>
          ))}
          {statusRow !== null && (
            <tr>
              <td colSpan={5} className={boardStatusCell}>
                {statusRow}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default PostTable;
