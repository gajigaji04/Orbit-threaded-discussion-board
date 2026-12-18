import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import LikeButton from "../components/LikeButton";
import ReportButton from "../components/ReportButton";
import { useAuth } from "../queries/auth";
import {
  postKeys,
  useAllComments,
  useCreateComment,
  useDeleteComment,
  useDeletePost,
  usePost,
  useUpdateComment,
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
  markdownBody,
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
  // 비회원 댓글만 수정 버튼을 보인다 (회원 댓글 수정 UI는 아직 없다)
  canEdit?: boolean;
  onReply: () => void;
  onDelete: () => void;
  onEdit?: () => void;
}

// 비회원 댓글 수정·삭제 입력 폼 (비밀번호 필수, 수정은 내용도 받는다)
interface GuestActionFormProps {
  mode: "edit" | "delete";
  content: string;
  password: string;
  pending: boolean;
  onContentChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

function GuestActionForm({
  mode,
  content,
  password,
  pending,
  onContentChange,
  onPasswordChange,
  onSubmit,
  onCancel,
}: GuestActionFormProps) {
  return (
    <form className={replyForm} onSubmit={onSubmit}>
      {mode === "edit" && (
        <input
          className={inlineInput}
          aria-label="댓글 수정 내용"
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
        />
      )}
      <input
        className={inlineInput}
        type="password"
        aria-label="댓글 비밀번호"
        placeholder="비밀번호"
        value={password}
        onChange={(e) => onPasswordChange(e.target.value)}
      />
      <div className={buttonRow}>
        <button
          type="submit"
          disabled={pending}
          className={mode === "delete" ? button({ tone: "danger", small: true }) : button({ tone: "secondary", small: true })}
        >
          {mode === "edit" ? "저장" : "삭제 확인"}
        </button>
        <button type="button" className={button({ tone: "tertiary", small: true })} onClick={onCancel} disabled={pending}>
          취소
        </button>
      </div>
    </form>
  );
}

// 댓글 한 줄: 작성자·날짜, 본문, 답글·수정·삭제 버튼. 삭제된 댓글은 본문 자리에 안내만 둔다
function CommentRow({
  comment,
  isReply = false,
  isOrphan = false,
  canReply,
  canDelete,
  canEdit = false,
  onReply,
  onDelete,
  onEdit,
}: CommentRowProps) {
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
      {/* 댓글 신고 (2026-12-17). 활성 회원에게만 보이고, 본인 댓글에는 숨긴다 */}
      {!comment.isDeleted && (
        <div className="flex shrink-0 flex-wrap items-start gap-1.5">
          <ReportButton targetType="COMMENT" targetId={comment.id} ownerId={comment.author?.id ?? null} />
        </div>
      )}
      {(canReply || canDelete || canEdit) && (
        <div className="flex shrink-0 gap-1.5">
          {canReply && (
            <button type="button" className={button({ tone: "secondary", small: true })} onClick={onReply}>
              답글
            </button>
          )}
          {canEdit && (
            <button type="button" className={button({ tone: "secondary", small: true })} onClick={onEdit}>
              수정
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
  const updateCommentMutation = useUpdateComment(postId);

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
  // 비회원 댓글 작성 입력 (로그아웃 상태에서만 쓴다). 닉네임은 선택이며, 비우면 서버가 "ㅇㅇ"으로 저장한다
  const [guestNick, setGuestNick] = useState("");
  const [guestPw, setGuestPw] = useState("");
  // 비회원 댓글 수정·삭제 패널: 대상 댓글 id와 종류, 입력 중인 비밀번호와 수정 내용
  const [guestAction, setGuestAction] = useState<{ id: number; mode: "edit" | "delete" } | null>(null);
  const [guestActionPw, setGuestActionPw] = useState("");
  const [guestActionText, setGuestActionText] = useState("");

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
  // 댓글 작성·답글은 활성 회원 또는 로그아웃 상태(비회원)에서 연다. 정지 회원은 둘 다 막힌다 (서버 requireActiveIfSignedIn)
  const canComment = canWrite || isLoggedOut;
  // 비회원 댓글의 수정·삭제 버튼은 로그아웃 상태이거나 활성 회원일 때만 보인다
  const canGuestAct = isLoggedOut || canWrite;
  const isGuestComment = (c: Comment) => c.authorStatus === "GUEST";
  // 비회원 입력값 검사 (서버 규칙과 같다: 비밀번호 4자 이상. 닉네임은 선택)
  const guestInputError = (): string => {
    if (!isLoggedOut) return "";
    if (guestPw.length < 4) return "비밀번호는 4자 이상 입력하세요.";
    return "";
  };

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
    const guestError = guestInputError();
    if (guestError) {
      setActionError(guestError);
      return;
    }
    try {
      // 작성 후 목록 재조회가 끝난 뒤 mutateAsync가 돌아온다
      const created = await createCommentMutation.mutateAsync(
        isLoggedOut ? { content: newComment, nickname: guestNick, password: guestPw } : { content: newComment },
      );
      setNewComment("");
      setGuestPw("");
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
    const guestError = guestInputError();
    if (guestError) {
      setActionError(guestError);
      return;
    }
    try {
      await createCommentMutation.mutateAsync(
        isLoggedOut
          ? { content: replyText, parentId, nickname: guestNick, password: guestPw }
          : { content: replyText, parentId },
      );
      setReplyText("");
      setGuestPw("");
      setReplyTo(null);
      setActionError("");
    } catch (err) {
      setActionError(getErrorMessage(err, "답글 등록에 실패했습니다."));
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await deleteCommentMutation.mutateAsync({ commentId });
      setActionError("");
    } catch (err) {
      setActionError(getErrorMessage(err, "댓글 삭제에 실패했습니다."));
    }
  };

  // 비회원 댓글 수정·삭제 패널 열기 (한 번에 하나만 연다)
  const openGuestAction = (commentId: number, mode: "edit" | "delete", content: string | null) => {
    setGuestAction({ id: commentId, mode });
    setGuestActionPw("");
    setGuestActionText(content ?? "");
    setActionError("");
  };

  const closeGuestAction = () => {
    setGuestAction(null);
    setGuestActionPw("");
    setGuestActionText("");
  };

  // 비회원 댓글 수정·삭제 제출: 비밀번호는 요청 본문으로 보내고, 성공하면 패널을 닫는다
  const handleGuestActionSubmit = async (e: FormEvent<HTMLFormElement>, commentId: number) => {
    e.preventDefault();
    if (!guestActionPw) {
      setActionError("비밀번호를 입력하세요.");
      return;
    }
    const mode = guestAction?.mode;
    try {
      if (mode === "edit") {
        if (!guestActionText.trim()) {
          setActionError("내용을 입력하세요.");
          return;
        }
        await updateCommentMutation.mutateAsync({
          commentId,
          content: guestActionText,
          password: guestActionPw,
        });
      } else {
        await deleteCommentMutation.mutateAsync({ commentId, password: guestActionPw });
      }
      closeGuestAction();
      setActionError("");
    } catch (err) {
      setActionError(
        getErrorMessage(err, mode === "edit" ? "댓글 수정에 실패했습니다." : "댓글 삭제에 실패했습니다."),
      );
    }
  };

  // 해당 댓글 아래에 수정·삭제 패널을 펼친다
  const renderGuestAction = (commentId: number) =>
    guestAction && guestAction.id === commentId ? (
      <GuestActionForm
        mode={guestAction.mode}
        content={guestActionText}
        password={guestActionPw}
        pending={updateCommentMutation.isPending || deleteCommentMutation.isPending}
        onContentChange={setGuestActionText}
        onPasswordChange={setGuestActionPw}
        onSubmit={(e) => handleGuestActionSubmit(e, commentId)}
        onCancel={closeGuestAction}
      />
    ) : null;

  // 글을 불러오지 못한 경우: 없는 글(404)과 그 밖의 오류를 구분한다. 댓글 오류는 아래 댓글 영역에서 따로 보여 준다
  if (postQuery.isError) {
    // 400은 숫자가 아닌 글 번호 (INVALID_ID, 2026-12-18 승인)이므로 없는 글과 같게 안내한다
    const errorStatus = getErrorStatus(postQuery.error);
    const notFound = errorStatus === 404 || errorStatus === 400;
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
                className={button({ tone: "tertiary", small: true })}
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
              {/* 본문은 마크다운으로 그린다 (2026-12-17). react-markdown은 HTML 원문을 그리지 않아 안전하다 */}
              <div className={markdownBody}>
                <ReactMarkdown>{post.content ?? ""}</ReactMarkdown>
              </div>
            </div>
            {/* 좋아요는 글 본문 아래에 둔다. 누르기는 활성 회원만 되고, 나머지는 수만 본다 */}
            <div className={`${articleFoot} flex flex-wrap items-center gap-2`}>
              <LikeButton postId={post.id} likeCount={post.likeCount} likedByMe={post.likedByMe} />
              {/* 신고는 활성 회원만 보이며, 본인 글에는 숨긴다 (2026-12-17) */}
              <ReportButton targetType="POST" targetId={post.id} ownerId={post.author?.id ?? null} />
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
                <button type="button" className={button({ tone: "secondary", small: true })} onClick={() => startEdit(post)}>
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
                <button type="button" className={button({ tone: "secondary", small: true })} onClick={() => startEdit(post)}>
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
              <button type="button" className={button({ tone: "secondary", small: true })} onClick={() => commentsQuery.refetch()}>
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
                canReply={canComment && !isDeleted && !comment.isDeleted && !orphan}
                canDelete={isGuestComment(comment) ? canGuestAct : canWrite}
                canEdit={isGuestComment(comment) && canGuestAct}
                onEdit={() => openGuestAction(comment.id, "edit", comment.content)}
                onReply={() => {
                  setReplyTo(replyTo === comment.id ? null : comment.id);
                  setReplyText("");
                }}
                onDelete={() =>
                  isGuestComment(comment) ? openGuestAction(comment.id, "delete", null) : handleDeleteComment(comment.id)
                }
              />
              {renderGuestAction(comment.id)}
              {replies.length > 0 && (
                <ul className={replyList}>
                  {replies.map((reply) => (
                    <li key={reply.id} className="m-0 list-none">
                      <CommentRow
                        comment={reply}
                        isReply
                        // 대댓글에는 답글 버튼을 두고, 누르면 원댓글 아래 입력창을 열어 "@닉네임 "을 미리 넣는다 (깊이 2 유지, docs/10 3-9절)
                        canReply={canComment && !isDeleted && !reply.isDeleted}
                        canDelete={isGuestComment(reply) ? canGuestAct : canWrite}
                        canEdit={isGuestComment(reply) && canGuestAct}
                        onEdit={() => openGuestAction(reply.id, "edit", reply.content)}
                        onReply={() => {
                          setReplyTo(comment.id);
                          // 입력창은 비워 두고 placeholder("댓글을 입력하세요")가 보이게 한다
                          setReplyText("");
                        }}
                        onDelete={() =>
                          isGuestComment(reply) ? openGuestAction(reply.id, "delete", null) : handleDeleteComment(reply.id)
                        }
                      />
                      {renderGuestAction(reply.id)}
                    </li>
                  ))}
                </ul>
              )}
              {replyTo === comment.id && canComment && !isDeleted && (
                <form className={replyForm} onSubmit={(e) => handleAddReply(e, comment.id)}>
                  {isLoggedOut && (
                    <>
                      <input
                        className={inlineInput}
                        aria-label="답글 닉네임"
                        placeholder="닉네임"
                        maxLength={50}
                        value={guestNick}
                        onChange={(e) => setGuestNick(e.target.value)}
                      />
                      <input
                        className={inlineInput}
                        type="password"
                        aria-label="답글 비밀번호"
                        placeholder="비밀번호"
                        value={guestPw}
                        onChange={(e) => setGuestPw(e.target.value)}
                      />
                    </>
                  )}
                  <input
                    className={inlineInput}
                    aria-label="답글 내용"
                    placeholder="댓글을 입력하세요"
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
              className={button({ tone: "secondary", small: true })}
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
              className={button({ tone: "secondary", small: true })}
              disabled={commentPage >= rootPages}
              onClick={() => setCommentPage(commentPage + 1)}
            >
              다음
            </button>
          </nav>
        )}

        {isDeleted ? (
          <p className={notice}>삭제된 게시글에는 댓글을 달 수 없습니다.</p>
        ) : canComment ? (
          <form className={formColumn} onSubmit={handleAddComment}>
            {isLoggedOut && (
              <div className={formRow}>
                <input
                  className={inlineInput}
                  aria-label="닉네임"
                  placeholder="닉네임"
                  maxLength={50}
                  value={guestNick}
                  onChange={(e) => setGuestNick(e.target.value)}
                />
                <input
                  className={inlineInput}
                  type="password"
                  aria-label="댓글 비밀번호"
                  placeholder="비밀번호 (4자 이상, 수정·삭제에 씁니다)"
                  value={guestPw}
                  onChange={(e) => setGuestPw(e.target.value)}
                />
              </div>
            )}
            <div className={formRow}>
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
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}

export default PostDetail;
