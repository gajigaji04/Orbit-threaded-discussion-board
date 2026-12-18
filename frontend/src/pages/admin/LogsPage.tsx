// 관리자 감사 로그 (/admin/logs). 조회 전용이며 최신순이다. 더 보기는 서버가 준 nextCursor로 이어 받는다.
import { useState, type FormEvent } from "react";
import { ErrorText } from "../../components/admin/AdminUi";
import { useActionLogs } from "../../queries/admin";
import type { LogQuery } from "../../api";
import {
  badge,
  button,
  buttonRow,
  field,
  fieldLabel,
  filterRow,
  input,
  loading,
  pageTitle,
  postList,
  postListEmpty,
  rowSub,
  select,
} from "../../ui/classes";
import { ACTION_LABEL, ACTOR_LABEL, DATETIME_PATTERN, shortDateTime } from "../../utils/adminFormat";
import { useDocumentTitle } from "../../utils/useDocumentTitle";

const EMPTY: Record<"adminId" | "targetType" | "targetId" | "action" | "from" | "to", string> = {
  adminId: "",
  targetType: "",
  targetId: "",
  action: "",
  from: "",
  to: "",
};

export default function LogsPage() {
  useDocumentTitle("감사 로그");
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState<Omit<LogQuery, "cursor">>({});
  const [validation, setValidation] = useState<string | null>(null);

  const logs = useActionLogs(applied);
  const items = logs.data?.pages.flatMap((p) => p.items) ?? [];

  const apply = (e: FormEvent) => {
    e.preventDefault();
    if ((draft.from && !DATETIME_PATTERN.test(draft.from)) || (draft.to && !DATETIME_PATTERN.test(draft.to))) {
      setValidation("시각은 YYYY-MM-DD HH:MM:SS 형식으로 입력하세요.");
      return;
    }
    setValidation(null);
    const next: Omit<LogQuery, "cursor"> = {};
    (Object.keys(draft) as (keyof typeof draft)[]).forEach((key) => {
      const value = draft[key].trim();
      if (value !== "") next[key] = value;
    });
    setApplied(next);
  };

  return (
    <div>
      <h2 className={pageTitle}>감사 로그</h2>

      <form onSubmit={apply} className={filterRow} aria-label="로그 조건">
        <label className={field}>
          <span className={fieldLabel}>관리자 번호</span>
          <input
            className={input}
            inputMode="numeric"
            value={draft.adminId}
            onChange={(e) => setDraft({ ...draft, adminId: e.target.value })}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>대상 종류</span>
          <select
            className={select}
            value={draft.targetType}
            onChange={(e) => setDraft({ ...draft, targetType: e.target.value })}
          >
            <option value="">전체</option>
            <option value="USER">회원</option>
            <option value="POST">게시글</option>
            <option value="COMMENT">댓글</option>
          </select>
        </label>
        <label className={field}>
          <span className={fieldLabel}>대상 번호</span>
          <input
            className={input}
            inputMode="numeric"
            value={draft.targetId}
            onChange={(e) => setDraft({ ...draft, targetId: e.target.value })}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>작업 코드</span>
          <input
            className={input}
            value={draft.action}
            maxLength={40}
            onChange={(e) => setDraft({ ...draft, action: e.target.value })}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>시작 (서버 시각)</span>
          <input
            className={input}
            placeholder="YYYY-MM-DD HH:MM:SS"
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label className={field}>
          <span className={fieldLabel}>끝 (서버 시각)</span>
          <input
            className={input}
            placeholder="YYYY-MM-DD HH:MM:SS"
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <button type="submit" className={button()}>
          조회
        </button>
      </form>

      {validation && (
        <p role="alert" className="my-2 text-[0.9rem] text-accent">
          {validation}
        </p>
      )}
      <ErrorText error={logs.error} fallback="감사 로그를 불러오지 못했습니다." />
      {logs.isPending && <p className={loading}>불러오는 중</p>}

      {logs.data && items.length === 0 && <p className={postListEmpty}>조건에 맞는 기록이 없습니다.</p>}
      {items.length > 0 && (
        <ul className={postList}>
          {items.map((log) => (
            <li key={log.id} className="border-b border-dotted border-rule py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={rowSub}>{shortDateTime(log.createdAt)}</span>
                <span className={badge}>{ACTION_LABEL[log.action] ?? log.action}</span>
                <span className={rowSub}>
                  {ACTOR_LABEL[log.actorType]}
                  {log.adminUserId !== null && ` #${log.adminUserId}`} → {log.targetType} #{log.targetId}
                </span>
              </div>
              <p className="m-0 mt-1 break-words text-[0.95rem]">사유: {log.reason}</p>
            </li>
          ))}
        </ul>
      )}

      {logs.hasNextPage && (
        <div className={buttonRow}>
          <button className={button()} disabled={logs.isFetchingNextPage} onClick={() => logs.fetchNextPage()}>
            더 보기
          </button>
        </div>
      )}
    </div>
  );
}
