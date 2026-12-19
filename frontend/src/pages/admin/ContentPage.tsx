// 게시글·댓글 관리 (/admin/content). 삭제된 항목도 본문을 보여 준다 (관리자 목록).
// 삭제는 소프트 삭제이며 사유가 필요하다. 복구는 삭제 후 30일 이내, 사유 필수 (Q2·Q4 확정 2026-12-19).
// 복구 가능 여부는 서버 응답의 restorable(DB 시각 기준)만 쓴다.
import { useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorText, Pager, ReasonForm } from "../../components/admin/AdminUi";
import {
  useAdminComments,
  useAdminPosts,
  useDeleteAdminComment,
  useDeleteAdminPost,
  useRestoreAdminComment,
  useRestoreAdminPost,
} from "../../queries/admin";
import type { DeleteStatus } from "../../api";
import {
  badge,
  button,
  deletedText,
  field,
  fieldLabel,
  filterRow,
  input,
  loading,
  adminNavLink,
  pageTitle,
  postList,
  postListEmpty,
  rowSub,
  select,
  success,
} from "../../ui/classes";
import { deleteLogLabel, postAuthorLabel, shortDateTime } from "../../utils/adminFormat";
import { PAGE_SIZE, parsePage } from "../../utils/pagination";
import { useDocumentTitle } from "../../utils/useDocumentTitle";

type Tab = "posts" | "comments";
type Action = "delete" | "restore";
type Target = { kind: Tab; id: number; action: Action } | null;

const STATUS_OPTIONS: { value: DeleteStatus; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "ACTIVE", label: "게시 중" },
  { value: "DELETED", label: "삭제됨" },
];

export default function ContentPage() {
  useDocumentTitle("게시글·댓글 관리");
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "comments" ? "comments" : "posts";
  const page = parsePage(params.get("page"));
  const status = (params.get("status") as DeleteStatus | null) ?? "ALL";
  const q = params.get("q") ?? "";
  const postId = params.get("postId") ?? "";

  const [draft, setDraft] = useState({ status, q, postId });
  const [target, setTarget] = useState<Target>(null);
  const [done, setDone] = useState<string | null>(null);

  const posts = useAdminPosts({ status, q: q || undefined, page, limit: PAGE_SIZE });
  const comments = useAdminComments({ status, postId: postId || undefined, page, limit: PAGE_SIZE });
  const deletePost = useDeleteAdminPost();
  const deleteComment = useDeleteAdminComment();
  const restorePost = useRestoreAdminPost();
  const restoreComment = useRestoreAdminComment();

  const setTab = (next: Tab) => {
    setTarget(null);
    setDone(null);
    setParams(new URLSearchParams({ tab: next }));
    setDraft({ status: "ALL", q: "", postId: "" });
  };

  const apply = (e: FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams({ tab });
    if (draft.status !== "ALL") next.set("status", draft.status);
    if (tab === "posts" && draft.q.trim()) next.set("q", draft.q.trim());
    if (tab === "comments" && draft.postId.trim()) next.set("postId", draft.postId.trim());
    setTarget(null);
    setParams(next);
  };

  const goPage = (p: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    setParams(next);
  };

  const onDone = (message: string) => {
    setTarget(null);
    setDone(message);
  };

  const current = tab === "posts" ? posts : comments;

  return (
    <div>
      <h2 className={pageTitle}>게시글·댓글</h2>

      <nav aria-label="콘텐츠 종류" className="mb-4 flex gap-4 font-pixel text-[0.9rem]">
        <button
          className={`${adminNavLink} bg-transparent p-0`}
          aria-current={tab === "posts" ? "page" : undefined}
          onClick={() => setTab("posts")}
        >
          게시글
        </button>
        <button
          className={`${adminNavLink} bg-transparent p-0`}
          aria-current={tab === "comments" ? "page" : undefined}
          onClick={() => setTab("comments")}
        >
          댓글
        </button>
      </nav>

      <form onSubmit={apply} className={filterRow} aria-label="검색 조건">
        <label className={field}>
          <span className={fieldLabel}>상태</span>
          <select
            className={select}
            value={draft.status}
            onChange={(e) => setDraft({ ...draft, status: e.target.value as DeleteStatus })}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {tab === "posts" ? (
          <label className={field}>
            <span className={fieldLabel}>제목</span>
            <input
              className={input}
              value={draft.q}
              maxLength={200}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            />
          </label>
        ) : (
          <label className={field}>
            <span className={fieldLabel}>게시글 번호</span>
            <input
              className={input}
              value={draft.postId}
              inputMode="numeric"
              onChange={(e) => setDraft({ ...draft, postId: e.target.value })}
            />
          </label>
        )}
        <button type="submit" className={button()}>
          검색
        </button>
      </form>

      {done && <p className={success}>{done}</p>}
      <ErrorText error={deletePost.error ?? deleteComment.error} fallback="삭제에 실패했습니다." />
      <ErrorText error={restorePost.error ?? restoreComment.error} fallback="복구에 실패했습니다." />

      {current.isPending && <p className={loading}>불러오는 중</p>}
      <ErrorText error={current.error} fallback="목록을 불러오지 못했습니다." />

      {tab === "posts" && posts.data && (
        <ContentList
          empty="조건에 맞는 게시글이 없습니다."
          rows={posts.data.items.map((p) => ({
            key: `post-${p.id}`,
            id: p.id,
            deletedAt: p.deletedAt,
            heading: `#${p.id} ${p.title}`,
            body: p.content,
            meta: `${postAuthorLabel(p)} · ${shortDateTime(p.createdAt)}`,
            deleteInfo: p.deletedAt ? deleteLogLabel(p.deleteLog) : null,
            restorable: p.restorable === true,
          }))}
          isTarget={(id) => target?.kind === "posts" && target.id === id}
          onStart={(id, action) => {
            setDone(null);
            setTarget({ kind: "posts", id, action });
          }}
          form={(id) =>
            target?.action === "restore" ? (
              <ReasonForm
                label="복구 사유"
                submitLabel="복구"
                pending={restorePost.isPending}
                onCancel={() => setTarget(null)}
                onSubmit={(reason) =>
                  restorePost.mutate({ id, reason }, { onSuccess: () => onDone("게시글을 복구했습니다.") })
                }
              />
            ) : (
              <ReasonForm
                label="삭제 사유"
                submitLabel="삭제"
                tone="danger"
                pending={deletePost.isPending}
                onCancel={() => setTarget(null)}
                onSubmit={(reason) =>
                  deletePost.mutate({ id, reason }, { onSuccess: () => onDone("게시글을 삭제했습니다.") })
                }
              />
            )
          }
        />
      )}

      {tab === "comments" && comments.data && (
        <ContentList
          empty="조건에 맞는 댓글이 없습니다."
          rows={comments.data.items.map((c) => ({
            key: `comment-${c.id}`,
            id: c.id,
            deletedAt: c.deletedAt,
            heading: `댓글 #${c.id} (게시글 #${c.postId})`,
            body: c.content,
            meta: `${postAuthorLabel(c)} · ${shortDateTime(c.createdAt)}`,
            deleteInfo: c.deletedAt ? deleteLogLabel(c.deleteLog) : null,
            restorable: c.restorable === true,
          }))}
          isTarget={(id) => target?.kind === "comments" && target.id === id}
          onStart={(id, action) => {
            setDone(null);
            setTarget({ kind: "comments", id, action });
          }}
          form={(id) =>
            target?.action === "restore" ? (
              <ReasonForm
                label="복구 사유"
                submitLabel="복구"
                pending={restoreComment.isPending}
                onCancel={() => setTarget(null)}
                onSubmit={(reason) =>
                  restoreComment.mutate({ id, reason }, { onSuccess: () => onDone("댓글을 복구했습니다.") })
                }
              />
            ) : (
              <ReasonForm
                label="삭제 사유"
                submitLabel="삭제"
                tone="danger"
                pending={deleteComment.isPending}
                onCancel={() => setTarget(null)}
                onSubmit={(reason) =>
                  deleteComment.mutate({ id, reason }, { onSuccess: () => onDone("댓글을 삭제했습니다.") })
                }
              />
            )
          }
        />
      )}

      {current.data && <Pager page={page} limit={PAGE_SIZE} total={current.data.total} onPage={goPage} />}
    </div>
  );
}

interface Row {
  key: string;
  id: number;
  deletedAt: string | null;
  heading: string;
  body: string;
  meta: string;
  // 삭제된 항목의 삭제자·사유 (감사 로그 기준). 삭제되지 않았으면 null
  deleteInfo: string | null;
  // 삭제 후 30일 이내라 복구할 수 있는지 (서버 판단)
  restorable: boolean;
}

function ContentList({
  rows,
  empty,
  isTarget,
  onStart,
  form,
}: {
  rows: Row[];
  empty: string;
  isTarget: (id: number) => boolean;
  onStart: (id: number, action: Action) => void;
  form: (id: number) => ReactNode;
}) {
  if (rows.length === 0) return <p className={postListEmpty}>{empty}</p>;
  return (
    <ul className={postList}>
      {rows.map((row) => {
        const deleted = row.deletedAt !== null;
        return (
          <li key={row.key} className="border-b border-dotted border-rule py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <strong className="min-w-0 break-words">{row.heading}</strong>
              <span className="flex items-center gap-2">
                {deleted && <span className={badge}>삭제됨 {shortDateTime(row.deletedAt)}</span>}
                {deleted && row.restorable && !isTarget(row.id) && (
                  <button className={button({ small: true })} onClick={() => onStart(row.id, "restore")}>
                    복구
                  </button>
                )}
                {deleted && !row.restorable && <span className={rowSub}>복구 기한 지남</span>}
                {!deleted && !isTarget(row.id) && (
                  <button className={button({ small: true, tone: "danger" })} onClick={() => onStart(row.id, "delete")}>
                    삭제
                  </button>
                )}
              </span>
            </div>
            <p className={`m-0 mt-1 whitespace-pre-wrap break-words text-[0.95rem] ${deleted ? deletedText : ""}`}>
              {/* 보관 기간(30일)이 지나 purge가 본문만 비운 댓글 (남는 답글이 있어 행은 유지) */}
              {deleted && row.body === "" ? "보관 기간이 지나 본문을 파기했습니다." : row.body}
            </p>
            <p className={rowSub}>{row.meta}</p>
            {row.deleteInfo && <p className={rowSub}>{row.deleteInfo}</p>}
            {isTarget(row.id) && <div className="mt-2">{form(row.id)}</div>}
          </li>
        );
      })}
    </ul>
  );
}
