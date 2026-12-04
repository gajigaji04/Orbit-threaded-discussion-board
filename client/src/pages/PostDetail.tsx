import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  useDeletePost,
  usePost,
  useUpdatePost,
} from "../queries/posts";
import type { Post } from "../types";
import { formatDate } from "../utils/formatDate";
import { getErrorMessage, getErrorStatus } from "../utils/apiError";
import { COMMENT_PAGE_SIZE, totalPages } from "../utils/pagination";
import { useDocumentTitle } from "../utils/useDocumentTitle";
import {
  articleBody,
  articleBox,
  articleFoot,
  articleHead,
  articleTitle,
  backLink,
  button,
  buttonRow,
  commentItem,
  commentList,
  commentText,
  deletedText,
  detailMeta,
  error as errorCls,
  formColumn,
  formRow,
  inlineInput,
  input,
  loading as loadingCls,
  notice,
  pager as pagerCls,
  postContent,
  sectionTitle,
  stale,
  submitStretch,
  textarea,
} from "../ui/classes";

function PostDetail() {
  const { postId = "" } = useParams();
  const navigate = useNavigate();

  const postQuery = usePost(postId);
  // 댓글 페이지는 글 번호와 함께 저장한다. 글이 바뀌면 이전 글의 페이지를 쓰지 않고 1페이지부터 시작한다
  const [commentPageState, setCommentPageState] = useState({ postId, page: 1 });
  const commentPage = commentPageState.postId === postId ? commentPageState.page : 1;
  const setCommentPage = (page: number) => setCommentPageState({ postId, page });
  const commentsQuery = useComments(postId, commentPage);
  // 마지막으로 확인된 댓글 총수. 2페이지 조회가 실패해도 페이지 이동이 가능하도록 남겨 둔다 (글 번호가 같을 때만 쓴다)
  const [knownTotal, setKnownTotal] = useState<{ postId: string; total: number } | null>(null);
  const updateMutation = useUpdatePost(postId);
  const deleteMutation = useDeletePost(postId);
  const createCommentMutation = useCreateComment(postId);
  const deleteCommentMutation = useDeleteComment(postId);

  const [actionError, setActionError] = useState("");
  const [newComment, setNewComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");

  // 다른 글로 이동하면 편집과 오류 상태를 초기화한다 (댓글 페이지는 글 번호와 함께 저장되어 따로 초기화하지 않는다)
  useEffect(() => {
    setEditing(false);
    setActionError("");
  }, [postId]);

  // 조회에 성공할 때마다 총수를 기억한다
  useEffect(() => {
    if (commentsQuery.data) setKnownTotal({ postId, total: commentsQuery.data.total });
  }, [commentsQuery.data, postId]);

  const post = postQuery.data ?? null;
  const comments = commentsQuery.data?.items ?? [];
  const knownCommentTotal = knownTotal?.postId === postId ? knownTotal.total : null;
  // 실제 총수를 알 수 없으면 null. 이때 '0'으로 보이지 않도록 숫자를 감춘다
  const commentTotal: number | null = commentsQuery.data?.total ?? knownCommentTotal;
  // 첫 조회 중이거나 페이지를 옮기는 중이면 로딩 상태 (오류 상태에서는 로딩이 아니다)
  const commentsLoading = !commentsQuery.isError && (commentsQuery.isPending || commentsQuery.isPlaceholderData);

  // 훅은 모든 조기 반환보다 먼저 호출해야 한다
  useDocumentTitle(post ? (post.isDeleted ? "삭제된 게시글" : (post.title ?? "게시글")) : "게시글");

  const startEdit = (current: Post) => {
    setEditTitle(current.title ?? "");
    setEditContent(current.content ?? "");
    setActionError("");
    setEditing(true);
  };

  const handleSaveEdit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editTitle.trim() || !editContent.trim()) {
      setActionError("제목과 내용을 모두 입력하세요.");
      return;
    }
    try {
      await updateMutation.mutateAsync({ title: editTitle, content: editContent });
      setEditing(false);
      setActionError("");
    } catch (err) {
      setActionError(getErrorMessage(err, "게시글 수정에 실패했습니다."));
    }
  };

  const handleDeletePost = async () => {
    if (!window.confirm("이 게시글을 삭제할까요?")) return;
    try {
      await deleteMutation.mutateAsync();
      navigate("/posts");
    } catch (err) {
      setActionError(getErrorMessage(err, "게시글 삭제에 실패했습니다."));
    }
  };

  const handleAddComment = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    // 댓글은 작성순(오름차순)이라 새 댓글은 마지막 페이지에 붙는다. 총수를 모르면 페이지를 바꾸지 않는다
    const nextTotal = commentTotal === null ? null : commentTotal + 1;
    try {
      await createCommentMutation.mutateAsync(newComment);
      setNewComment("");
      setActionError("");
      if (nextTotal !== null) setCommentPage(totalPages(nextTotal, COMMENT_PAGE_SIZE));
    } catch (err) {
      setActionError(getErrorMessage(err, "댓글 등록에 실패했습니다."));
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await deleteCommentMutation.mutateAsync(commentId);
      setActionError("");
    } catch (err) {
      setActionError(getErrorMessage(err, "댓글 삭제에 실패했습니다."));
    }
  };

  // 글을 불러오지 못한 경우: 없는 글(404)과 그 밖의 오류를 구분한다. 댓글 오류는 아래 댓글 영역에서 따로 보여 준다
  if (postQuery.isError) {
    const notFound = getErrorStatus(postQuery.error) === 404;
    return (
      <div>
        <Link to="/posts" className={backLink}>
          ← 목록으로
        </Link>
        <p role="alert" className={errorCls}>
          {notFound ? "게시글을 찾을 수 없습니다." : "게시글을 불러오지 못했습니다. 잠시 후 다시 시도하세요."}
        </p>
        {!notFound && (
          <div className={buttonRow}>
            <button type="button" className={button()} onClick={() => postQuery.refetch()}>
              다시 시도
            </button>
          </div>
        )}
      </div>
    );
  }
  if (!post) return <p role="status" className={loadingCls}>불러오는 중...</p>;

  const isDeleted = Boolean(post.isDeleted);
  const commentPages = totalPages(commentTotal ?? 0, COMMENT_PAGE_SIZE);

  return (
    <div>
      <Link to="/posts" className={backLink}>
        ← 목록으로
      </Link>

      {/* 원글: 머리글(제목·날짜) → 본문 → 버튼. 아래 댓글 줄기가 이 상자에서 이어진다 */}
      <article className={articleBox}>
        {isDeleted ? (
          <>
            <div className={articleHead}>
              <h2 className={articleTitle}>삭제된 게시글입니다</h2>
              {post.deletedAt && (
                <p className={detailMeta}>
                  삭제일 <time dateTime={post.deletedAt}>{formatDate(post.deletedAt)}</time>
                </p>
              )}
            </div>
            <div className={articleBody}>
              <p className={notice}>이 글은 삭제되어 내용을 볼 수 없습니다. 아래 댓글은 계속 볼 수 있습니다.</p>
            </div>
          </>
        ) : editing ? (
          <form className={`${formColumn} ${articleBody}`} onSubmit={handleSaveEdit}>
            <input
              className={input}
              aria-label="제목"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
            <textarea
              className={textarea}
              aria-label="내용"
              rows={8}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
            />
            <div className={buttonRow}>
              <button type="submit" disabled={updateMutation.isPending} className={button()}>
                {updateMutation.isPending ? "저장 중..." : "저장"}
              </button>
              <button
                type="button"
                className={button({ small: true })}
                onClick={() => setEditing(false)}
                disabled={updateMutation.isPending}
              >
                취소
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className={articleHead}>
              <h2 className={articleTitle}>{post.title}</h2>
              <p className={detailMeta}>
                <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
              </p>
            </div>
            <div className={articleBody}>
              <p className={postContent}>{post.content}</p>
            </div>
            <div className={`${articleFoot} flex flex-wrap gap-2`}>
              <button type="button" className={button({ small: true })} onClick={() => startEdit(post)}>
                수정
              </button>
              <button type="button" className={button({ tone: "danger", small: true })} onClick={handleDeletePost}>
                삭제
              </button>
            </div>
          </>
        )}
      </article>

      {actionError && (
        <p role="alert" className={errorCls}>
          {actionError}
        </p>
      )}

      <section>
        <h3 className={sectionTitle}>댓글{commentTotal === null ? "" : ` ${commentTotal}`}</h3>

        {commentsQuery.isError && (
          <div className="mb-4">
            <p role="alert" className={errorCls}>
              댓글을 불러오지 못했습니다.
            </p>
            <div className={buttonRow}>
              <button type="button" className={button({ small: true })} onClick={() => commentsQuery.refetch()}>
                다시 시도
              </button>
            </div>
          </div>
        )}

        {commentsLoading && (
          <p role="status" className={loadingCls}>
            불러오는 중...
          </p>
        )}

        <ul className={`${commentList} commentList${commentsQuery.isPlaceholderData ? ` ${stale}` : ""}`}>
          {comments.map((comment) =>
            comment.isDeleted ? (
              <li key={comment.id} className={commentItem}>
                <span className={`${commentText} ${deletedText}`}>삭제된 댓글입니다.</span>
              </li>
            ) : (
              <li key={comment.id} className={commentItem}>
                <span className={commentText}>{comment.content}</span>
                <button
                  type="button"
                  className={button({ tone: "danger", small: true })}
                  onClick={() => handleDeleteComment(comment.id)}
                >
                  삭제
                </button>
              </li>
            ),
          )}
        </ul>

        {(commentTotal ?? 0) > COMMENT_PAGE_SIZE && (
          <nav className={`${pagerCls} pager`} aria-label="댓글 페이지">
            <button
              type="button"
              className={button({ small: true })}
              disabled={commentsLoading || commentPage <= 1}
              onClick={() => setCommentPage(commentPage - 1)}
            >
              이전
            </button>
            <span>
              {commentPage} / {commentPages}
            </span>
            <button
              type="button"
              className={button({ small: true })}
              disabled={commentsLoading || commentPage >= commentPages}
              onClick={() => setCommentPage(commentPage + 1)}
            >
              다음
            </button>
          </nav>
        )}

        {isDeleted ? (
          <p className={notice}>삭제된 게시글에는 댓글을 달 수 없습니다.</p>
        ) : (
          <form className={formRow} onSubmit={handleAddComment}>
            <input
              className={inlineInput}
              aria-label="댓글 내용"
              placeholder="댓글을 입력하세요"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
            />
            <button
              type="submit"
              disabled={createCommentMutation.isPending}
              className={`${button()} ${submitStretch}`}
            >
              등록
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default PostDetail;
