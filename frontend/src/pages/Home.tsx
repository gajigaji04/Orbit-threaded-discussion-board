import { Link, useSearchParams } from "react-router-dom";
import LikeButton from "../components/LikeButton";
import { usePostsPage } from "../queries/posts";
import type { Post, PostSort } from "../types";
import { authorName } from "../utils/authorLabel";
import { formatDate } from "../utils/formatDate";
import { listHref, parseSort } from "../utils/postQuery";
import { previewText } from "../utils/preview";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import {
  asideItem,
  asideList,
  asideMeta,
  asideRank,
  asideTitle,
  button,
  error as errorCls,
  feedAside,
  feedBar,
  feedEmpty,
  feedItem,
  feedLayout,
  feedList,
  feedMeta,
  feedPreview,
  feedTab,
  feedTabs,
  feedTitle,
  loading as loadingCls,
  postLink,
} from "../ui/classes";

// 홈: 실제 글 피드가 주인공이다. 최신순·인기순을 탭으로 바꾸고, 오른쪽(넓은 화면)에 인기 글을 함께 보여 준다
// 인기 글 열은 기존 sort=popular 조회를 쓴다. 댓글 수는 목록 응답에 없어 표시하지 않는다
const SORT_TABS: { value: PostSort; label: string }[] = [
  { value: "latest", label: "최신" },
  { value: "popular", label: "인기" },
];
const ASIDE_COUNT = 5;

function Home() {
  useDocumentTitle("홈");
  const [searchParams] = useSearchParams();
  const sort = parseSort(searchParams.get("sort"));

  const feed = usePostsPage({ page: 1, sort });
  const popular = usePostsPage({ page: 1, sort: "popular" });

  const items = (feed.data?.items ?? []).filter((post) => !post.isDeleted);
  const topPopular = (popular.data?.items ?? []).filter((post) => !post.isDeleted).slice(0, ASIDE_COUNT);
  // 정렬을 바꾸는 중에는 이전 피드를 흐리게 둔다
  const switching = feed.isPlaceholderData;

  return (
    <div>
      <div className={feedBar}>
        <nav aria-label="글 정렬" className={feedTabs}>
          {SORT_TABS.map((tab) => {
            const active = tab.value === sort;
            return (
              <Link
                key={tab.value}
                to={listHref("/", { sort: tab.value })}
                aria-current={active ? "true" : undefined}
                className={feedTab}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
        <Link to="/write" className={`${button({ small: true })} mb-2`}>
          글쓰기
        </Link>
      </div>

      <div className={`${feedLayout} mt-2`}>
        <section aria-label="글 목록" className={switching ? "opacity-50 transition-opacity" : undefined}>
          {feed.isPending && (
            <p role="status" className={`${loadingCls} py-6`}>
              불러오는 중...
            </p>
          )}

          {feed.isError && (
            <div className="py-5">
              <p role="alert" className={errorCls}>
                최신 글을 불러오지 못했습니다. 서버 상태를 확인한 뒤 다시 시도하세요.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className={button({ tone: "secondary", small: true })}
                  onClick={() => feed.refetch()}
                >
                  다시 시도
                </button>
              </div>
            </div>
          )}

          {feed.isSuccess && items.length === 0 && (
            <p className={feedEmpty}>
              아직 글이 없습니다. <Link to="/write">첫 글을 남겨 보세요.</Link>
            </p>
          )}

          {feed.isSuccess && items.length > 0 && (
            <ul className={feedList}>
              {items.map((post) => (
                <FeedRow key={post.id} post={post} />
              ))}
            </ul>
          )}

          {feed.isSuccess && (
            <p className="mt-4 text-[0.9rem]">
              <Link to="/posts" className={postLink}>
                게시판에서 전체 글 보기
              </Link>
            </p>
          )}
        </section>

        <aside aria-labelledby="popular-title" className={feedAside}>
          <h3 id="popular-title" className={asideTitle}>
            지금 인기
          </h3>
          {popular.isError && (
            <p role="alert" className={errorCls}>
              인기 글을 불러오지 못했습니다.
            </p>
          )}
          {popular.isSuccess && topPopular.length === 0 && (
            <p className="text-[0.9rem] text-ink-soft">아직 인기 글이 없습니다.</p>
          )}
          {popular.isSuccess && topPopular.length > 0 && (
            <ol className={asideList}>
              {topPopular.map((post, index) => (
                <li key={post.id} className={asideItem}>
                  <span className={asideRank}>{index + 1}</span>
                  <Link to={`/posts/${post.id}`} className="min-w-0 break-words">
                    {post.title}
                  </Link>
                  <span className={asideMeta}>좋아요 {post.likeCount ?? 0}</span>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
}

// 피드 한 줄: 제목, 본문 미리보기 두 줄, 작성자·시각·좋아요
function FeedRow({ post }: { post: Post }) {
  const preview = previewText(post.content);
  return (
    <li className={feedItem}>
      <Link to={`/posts/${post.id}`} className={feedTitle}>
        {post.title}
      </Link>
      {preview && <p className={feedPreview}>{preview}</p>}
      <p className={feedMeta}>
        <span>{authorName(post)}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
        <LikeButton postId={post.id} likeCount={post.likeCount} likedByMe={post.likedByMe} />
      </p>
    </li>
  );
}

export default Home;
