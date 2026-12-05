import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../queries/auth";
import {
  postKeys,
  useAllComments,
  useCreateComment,
  useDeleteComment,
  useDeletePost,
  usePost,
  useUpdatePost,
} from "../queries/posts";
import type { Comment, Post } from "../types";
import { formatDate } from "../utils/formatDate";
import { authorName } from "../utils/authorLabel";
import { buildCommentTree } from "../utils/commentTree";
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
  commentList,
  commentMeta,
  commentRoot,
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
  replyForm,
  replyItem,
  replyList,
  sectionTitle,
  submitStretch,
  textarea,
} from "../ui/classes";

interface CommentRowProps {
  comment: Comment;
  isReply?: boolean;
  isOrphan?: boolean;
  canReply: boolean;
  canDelete: boolean;
  onReply: () => void;
  onDelete: () => void;
}

// 댓글 한 줄: 작성자·날짜, 본문, 답글·삭제 버튼. 삭제된 댓글은 본문 자리에 안내만 둔다
function CommentRow({ comment, isReply = false, isOrphan = false, canReply, canDelete, onReply, onDelete }: CommentRowProps) {
  const rowCls = isReply ? replyItem : commentRoot;
  if (comment.isDeleted) {
    return (
      <div className={rowCls}>
        <span className={`${commentText} ${deletedText}`}>삭제된 댓글입니다.</span>
      </div>
    );
  }
  return (
    <div className={rowCls}>
      <div className="min-w-0 flex-1">
        <p className={commentMeta}>
          <span className="font-medium text-ink">{authorName(comment)}</span>
          <time dateTime={comment.createdAt} className="font-mono text-[0.75rem] text-ink-faint">
            {formatDate(comment.createdAt)}
          </time>
          {isOrphan && <span className="text-ink-faint">· 원댓글을 찾을 수 없는 답글</span>}
        </p>
        <span className={commentText}>{comment.content}</span>
      </div>
      {(canReply || canDelete) && (
        <div className="flex shrink-0 gap-1.5">
          {canReply && (
            <button type="button" className={button({ small: true })} onClick={onReply}>
              답글
            </button>
          )}
          {canDelete && (
            <button type="button" className={button({ tone: "danger", small: true })} onClick={onDelete}>
              삭제
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PostDetail() {
  const { postId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const postQuery = usePost(postId);
  const auth = useAuth();
  // 댓글 작성·답글·삭제는 활성 로그인 회원만 한다 (서버 권한과 같은 조건). 확인 중에는 숨긴다
  const canWrite = auth.data?.user.status === "ACTIVE";
  const isLoggedOut = auth.data === null;

  // 댓글 전체를 받아 트리를 만든 뒤, 원댓글 20개 단위로 나눠 보여 준다
  const commentsQuery = useAllComments(postId);
  // 조회 실패 시에는 이전에 받아 둔 목록도 보여 주지 않는다 (불완전한 목록을 정상 결과로 보이지 않게)
  const allComments = commentsQuery.isError ? undefined : commentsQuery.data;
  // 댓글 페이지는 글 번호와 함께 저장한다. 글이 바뀌면 이전 글의 페이지를 쓰지 않고 1페이지부터 시작한다
  const [commentPageState, setCommentPageState] = useState({ postId, page: 1 });
  const threads = allComments ? buildCommentTree(allComments) : [];
  const rootPages = totalPages(threads.length, COMMENT_PAGE_SIZE);
  const storedPage = commentPageState.postId === postId ? commentPageState.page : 1;
  // 댓글이 줄어들어도 페이지 번호가 범위를 벗어나지 않게 맞춘다
  const commentPage = Math.min(storedPage, rootPages);
  const setCommentPage = (page: number) => setCommentPageState({ postId, page });
  const pageThreads = threads.slice((commentPage - 1) * COMMENT_PAGE_SIZE, commentPage * COMMENT_PAGE_SIZE);

  const updateMutation = useUpdatePost(postId);
  const deleteMutation = useDeletePost(postId);
  const createCommentMutation = useCreateComment(postId);
  const deleteCommentMutation = useDeleteComment(postId);

  const [actionError, setActionError] = useState("");
  const [newComment, setNewComment] = useState("");
  // 답글 입력 중인 원댓글 id와 내용 (대댓글은 원댓글 아래에만 달린다, 서버 깊이 2 규칙)
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  // 비회원 글의 수정·삭제 비밀번호 (입력한 값은 저장 뒤에 지운다)
  const [guestPassword, setGuestPassword] = useState("");

  // 다른 글로 이동하면 편집과 오류 상태를 초기화한다 (댓글 페이지는 글 번호와 함께 저장되어 따로 초기화하지 않는다)
  useEffect(() => {
    setEditing(false);
    setActionError("");
    setGuestPassword("");
  }, [postId]);

  const post = postQuery.data ?? null;
  // 비회원 글은 로그인과 관계없이 비밀번호로 수정·삭제한다 (서버가 비밀번호로 판정한다)
  const isGuestPost = post?.authorStatus === "GUEST";
  // 실제 총수는 전체 목록의 길이다 (삭제된 댓글 포함). 목록을 받지 못했으면 숫자를 감춘다
  const commentTotal: number | null = allComments ? allComments.length : null;
  const commentsLoading = commentsQuery.isPending;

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
    if (isGuestPost && !guestPassword) {
      setActionError("비밀번호를 입력하세요.");
      return;
    }
    try {
      await updateMutation.mutateAsync(
        isGuestPost
          ? { title: editTitle, content: editContent, password: guestPassword }
          : { title: editTitle, content: editContent },
      );
      setGuestPassword("");
      setEditing(false);
      setActionError("");
    } catch (err) {
      setActionError(getErrorMessage(err, "게시글 수정에 실패했습니다."));
    }
  };

  const handleDeletePost = async () => {
    if (!window.confirm("이 게시글을 삭제할까요?")) return;
    if (isGuestPost && !guestPassword) {
      setActionError("비밀번호를 입력하세요.");
      return;
    }
    try {
      await deleteMutation.mutateAsync(isGuestPost ? guestPassword : undefined);
      navigate("/posts");
    } catch (err) {
      setActionError(getErrorMessage(err, "게시글 삭제에 실패했습니다."));
    }
  };

  const handleAddComment = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    try {
      // 작성 후 목록 재조회가 끝난 뒤 mutateAsync가 돌아온다
      const created = await createCommentMutation.mutateAsync({ content: newComment });
      setNewComment("");
      setActionError("");
      // 새 원댓글은 목록 맨 끝에 붙으므로 마지막 페이지로 옮긴다 (페이지 수는 원댓글 기준). 대댓글은 현재 페이지를 유지한다
      if (!created.parentId) {
        const latest = queryClient.getQueryData<Comment[]>(postKeys.allComments(postId));
        if (latest) setCommentPage(totalPages(buildCommentTree(latest).length, COMMENT_PAGE_SIZE));
      }
    } catch (err) {
      setActionError(getErrorMessage(err, "댓글 등록에 실패했습니다."));
    }
  };

  const handleAddReply = async (e: FormEvent<HTMLFormElement>, parentId: number) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    try {
      await createCommentMutation.mutateAsync({ content: replyText, parentId });
      setReplyText("");
      setReplyTo(null);
      setActionError("");
    } catch (err) {
      setActionError(getErrorMessage(err, "답글 등록에 실패했습니다."));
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
        ) : editing && (canWrite || isGuestPost) ? (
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
            {isGuestPost && (
              <input
                className={input}
                type="password"
                aria-label="비밀번호"
                placeholder="비밀번호 (글을 쓸 때 정한 값)"
                value={guestPassword}
                onChange={(e) => setGuestPassword(e.target.value)}
              />
            )}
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
                <span>{authorName(post)}</span> · <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
              </p>
            </div>
            <div className={articleBody}>
              <p className={postContent}>{post.content}</p>
            </div>
            {/* 비회원 글: 쓸 때 정한 비밀번호를 입력해 수정·삭제한다 */}
            {isGuestPost && (
              <div className={`${articleFoot} flex flex-wrap items-center gap-2`}>
                <input
                  className={inlineInput}
                  type="password"
                  aria-label="비밀번호"
                  placeholder="비밀번호"
                  value={guestPassword}
                  onChange={(e) => setGuestPassword(e.target.value)}
                />
                <button type="button" className={button({ small: true })} onClick={() => startEdit(post)}>
                  수정
                </button>
                <button type="button" className={button({ tone: "danger", small: true })} onClick={handleDeletePost}>
                  삭제
                </button>
              </div>
            )}
            {/* 회원 글의 수정·삭제는 활성 로그인 회원에게만 보인다. 작성자 본인 확인은 서버가 한다 (관리자 권한도 서버 기준) */}
            {!isGuestPost && canWrite && (
              <div className={`${articleFoot} flex flex-wrap gap-2`}>
                <button type="button" className={button({ small: true })} onClick={() => startEdit(post)}>
                  수정
                </button>
                <button type="button" className={button({ tone: "danger", small: true })} onClick={handleDeletePost}>
                  삭제
                </button>
              </div>
            )}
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

        <ul className={`${commentList} commentList`}>
          {pageThreads.map(({ comment, replies, orphan }) => (
            <li key={comment.id} className="m-0 list-none">
              <CommentRow
                comment={comment}
                isOrphan={orphan}
                // orphan은 실제로 대댓글이므로 답글을 달면 깊이 3이 된다 (서버가 거부하므로 버튼을 숨긴다)
                canReply={canWrite && !isDeleted && !comment.isDeleted && !orphan}
                canDelete={canWrite}
                onReply={() => {
                  setReplyTo(replyTo === comment.id ? null : comment.id);
                  setReplyText("");
                }}
                onDelete={() => handleDeleteComment(comment.id)}
              />
              {replies.length > 0 && (
                <ul className={replyList}>
                  {replies.map((reply) => (
                    <li key={reply.id} className="m-0 list-none">
                      <CommentRow
                        comment={reply}
                        isReply
                        canReply={false}
                        canDelete={canWrite}
                        onReply={() => undefined}
                        onDelete={() => handleDeleteComment(reply.id)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {replyTo === comment.id && canWrite && !isDeleted && (
                <form className={replyForm} onSubmit={(e) => handleAddReply(e, comment.id)}>
                  <input
                    className={inlineInput}
                    aria-label="답글 내용"
                    placeholder="답글을 입력하세요"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={createCommentMutation.isPending}
                    className={`${button()} ${submitStretch}`}
                  >
                    답글 등록
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>

        {threads.length > COMMENT_PAGE_SIZE && (
          <nav className={`${pagerCls} pager`} aria-label="댓글 페이지">
            <button
              type="button"
              className={button({ small: true })}
              disabled={commentPage <= 1}
              onClick={() => setCommentPage(commentPage - 1)}
            >
              이전
            </button>
            <span>
              {commentPage} / {rootPages}
            </span>
            <button
              type="button"
              className={button({ small: true })}
              disabled={commentPage >= rootPages}
              onClick={() => setCommentPage(commentPage + 1)}
            >
              다음
            </button>
          </nav>
        )}

        {isDeleted ? (
          <p className={notice}>삭제된 게시글에는 댓글을 달 수 없습니다.</p>
        ) : canWrite ? (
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
        ) : isLoggedOut ? (
          <p role="status" className={notice}>
            댓글과 답글은 로그인 후 이용할 수 있습니다. <Link to="/login">로그인</Link>
          </p>
        ) : null}
      </section>
    </div>
  );
}

export default PostDetail;
