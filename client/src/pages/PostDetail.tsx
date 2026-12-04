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
import { getErrorMessage } from "../utils/apiError";
import {
  articleBox,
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
  postContent,
  sectionTitle,
  submitStretch,
  textarea,
} from "../ui/classes";

function PostDetail() {
  const { postId = "" } = useParams();
  const navigate = useNavigate();

  const postQuery = usePost(postId);
  const commentsQuery = useComments(postId);
  const updateMutation = useUpdatePost(postId);
  const deleteMutation = useDeletePost(postId);
  const createCommentMutation = useCreateComment(postId);
  const deleteCommentMutation = useDeleteComment(postId);

  const [actionError, setActionError] = useState("");
  const [newComment, setNewComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");

  // 다른 글로 이동하면 편집과 오류 상태를 초기화한다
  useEffect(() => {
    setEditing(false);
    setActionError("");
  }, [postId]);

  const post = postQuery.data ?? null;
  const comments = commentsQuery.data ?? [];
  const loadError = postQuery.isError || commentsQuery.isError ? "게시글을 찾을 수 없습니다." : "";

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
    try {
      await createCommentMutation.mutateAsync(newComment);
      setNewComment("");
      setActionError("");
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

  if (loadError) return <p className={errorCls}>{loadError}</p>;
  if (!post) return <p className={loadingCls}>불러오는 중...</p>;

  const isDeleted = Boolean(post.isDeleted);

  return (
    <div>
      <Link to="/posts" className={backLink}>
        ← 목록으로
      </Link>

      <article className={articleBox}>
        {isDeleted ? (
          <>
            <h2 className={articleTitle}>삭제된 게시글입니다</h2>
            {post.deletedAt && (
              <p className={detailMeta}>
                삭제일 <time dateTime={post.deletedAt}>{formatDate(post.deletedAt)}</time>
              </p>
            )}
            <p className={notice}>이 글은 삭제되어 내용을 볼 수 없습니다. 아래 댓글은 계속 볼 수 있습니다.</p>
          </>
        ) : editing ? (
          <form className={formColumn} onSubmit={handleSaveEdit}>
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
            <h2 className={articleTitle}>{post.title}</h2>
            <p className={detailMeta}>
              <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
            </p>
            <p className={postContent}>{post.content}</p>
            <div className={buttonRow}>
              <button type="button" className={button({ small: true })} onClick={() => startEdit(post)}>
                수정
              </button>
              <button type="button" className={button({ tone: "danger" })} onClick={handleDeletePost}>
                삭제
              </button>
            </div>
          </>
        )}
      </article>

      {actionError && <p className={errorCls}>{actionError}</p>}

      <section>
        <h3 className={sectionTitle}>댓글 {comments.length}</h3>
        <ul className={`${commentList} commentList`}>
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

        {isDeleted ? (
          <p className={notice}>삭제된 게시글에는 댓글을 달 수 없습니다.</p>
        ) : (
          <form className={formRow} onSubmit={handleAddComment}>
            <input
              className={inlineInput}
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
