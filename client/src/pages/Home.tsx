import { Link } from "react-router-dom";
import { usePostsPage } from "../queries/posts";
import { formatDate } from "../utils/formatDate";
import {
  boardDate,
  boardEmpty,
  boardHead,
  boardRow,
  boardTable,
  boardTitle,
  boardWrap,
  intro,
  loading as loadingCls,
  postLink,
  postLinkTitle,
  sectionTitle,
  shortcutRow,
} from "../ui/classes";
import { useDocumentTitle } from "../utils/useDocumentTitle";

// 커뮤니티 입구: 소개, 최신 글 5개, 바로가기. 메뉴 이름(홈·게시판·소개·문의)과 겹치지 않게 링크 이름을 정한다
const LATEST_COUNT = 5;

function Home() {
  useDocumentTitle("홈");
  const latest = usePostsPage(1);
  const posts = (latest.data?.items ?? []).slice(0, LATEST_COUNT);

  return (
    <div>
      <section className={intro} aria-labelledby="intro-title">
        <h2 id="intro-title" className="mb-2 font-head text-[1.5rem] font-bold text-brand">
          커뮤니티 입구
        </h2>
        <p className="m-0 text-ink-soft">
          자유롭게 글을 쓰고 댓글로 이야기하는 공간입니다. 글을 읽으려면 목록에서 제목을 고르고, 새 글을 쓰려면 아래
          바로가기를 쓰세요.
        </p>
        <div className={shortcutRow}>
          <Link to="/posts">전체 글 보기</Link>
          <Link to="/posts">새 글 쓰기</Link>
        </div>
      </section>

      <section aria-labelledby="latest-title">
        <h3 id="latest-title" className={sectionTitle}>
          최신 글
        </h3>

        {latest.isPending && (
          <p role="status" className={loadingCls}>
            불러오는 중...
          </p>
        )}
        {latest.isError && (
          <p role="alert" className="m-0 text-accent">
            최신 글을 불러오지 못했습니다.
          </p>
        )}

        {latest.isSuccess && (
          <div className={boardWrap}>
            <table className={boardTable}>
              <thead>
                <tr>
                  <th scope="col" className={boardHead}>
                    제목
                  </th>
                  <th scope="col" className={`${boardHead} w-[120px] text-right max-[720px]:hidden`}>
                    날짜
                  </th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => (
                  <tr key={post.id} className={boardRow}>
                    <td className={boardTitle}>
                      <Link to={`/posts/${post.id}`} className={postLink}>
                        <span className={postLinkTitle}>{post.title}</span>
                      </Link>
                    </td>
                    <td className={boardDate}>
                      <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
                    </td>
                  </tr>
                ))}
                {posts.length === 0 && (
                  <tr>
                    <td colSpan={2} className={boardEmpty}>
                      아직 게시글이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default Home;
