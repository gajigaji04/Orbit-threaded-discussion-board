// 게시글 표 (번호 · 제목 · 좋아요 · 작성자 · 날짜). 게시판과 검색 결과가 같이 쓴다
import { Link } from "react-router-dom";
import type { Post } from "../types";
import { formatDate } from "../utils/formatDate";
import { authorName } from "../utils/authorLabel";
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
  postLink,
  postLinkTitle,
  stale as staleCls,
} from "../ui/classes";
import LikeButton from "./LikeButton";

interface PostTableProps {
  posts: Post[];
  // 행 번호 (index는 이 페이지 안의 줄 번호). 최신순은 큰 번호부터, 인기순은 순위대로 매긴다
  numberOf: (index: number) => number;
  stale: boolean;
  // 로딩 중에는 빈 줄 안내를 띄우지 않는다
  loading: boolean;
  // null이면 빈 줄을 그리지 않는다 (오류 화면에서 쓴다)
  emptyText: string | null;
}

function PostTable({ posts, numberOf, stale, loading, emptyText }: PostTableProps) {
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
                <time className="block font-mono text-[0.75rem] text-ink-faint min-[721px]:hidden" dateTime={post.createdAt}>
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
          {!loading && posts.length === 0 && emptyText !== null && (
            <tr>
              <td colSpan={5} className={boardEmpty}>
                {emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default PostTable;
