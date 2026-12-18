// 댓글 한 줄 (2026-12-18 분리). 작성자·날짜, 본문, 신고·답글·수정·삭제 버튼. 삭제된 댓글은 안내만 보인다.
import ReportButton from "../ReportButton";
import type { Comment } from "../../types";
import { authorName } from "../../utils/authorLabel";
import { formatDate } from "../../utils/formatDate";
import { button, commentMeta, commentRoot, commentText, deletedText, replyItem } from "../../ui/classes";

export interface CommentRowProps {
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

// 댓글 한 줄: 작성자·날짜, 본문, 답글·수정·삭제 버튼. 삭제된 댓글은 본문 자리에 안내만 둔다
export function CommentRow({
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
