// 관리자 화면 공용 조각: 오류 문구, 페이저, 사유 입력 폼.
import { useState } from "react";
import { button, buttonRow, error as errorCls, field, fieldLabel, formColumn, pager, textarea } from "../../ui/classes";
import { getErrorMessage } from "../../utils/apiError";
import { totalPages } from "../../utils/pagination";

// 오류가 있을 때만 서버 코드에 맞는 한국어 문구를 보여 준다
export function ErrorText({ error, fallback }: { error: unknown; fallback: string }) {
  if (error === null || error === undefined) return null;
  return (
    <p role="alert" className={errorCls}>
      {getErrorMessage(error, fallback)}
    </p>
  );
}

export function Pager({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (total <= limit) return null;
  const pages = totalPages(total, limit);
  return (
    <nav aria-label="페이지" className={pager}>
      <button
        className={button({ tone: "secondary", small: true })}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        이전
      </button>
      <span>
        {page} / {pages}
      </span>
      <button
        className={button({ tone: "secondary", small: true })}
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        다음
      </button>
    </nav>
  );
}

// 사유를 적고 제출하는 폼. 사유는 공백만 있으면 보내지 않는다 (서버 규칙: 필수, 500자 이하)
export function ReasonForm({
  label,
  submitLabel,
  tone = "primary",
  pending = false,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  tone?: "primary" | "danger";
  pending?: boolean;
  onSubmit: (reason: string) => void;
  onCancel?: () => void;
}) {
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  return (
    <form
      className={formColumn}
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed !== "") onSubmit(trimmed);
      }}
    >
      <label className={field}>
        <span className={fieldLabel}>{label}</span>
        <textarea className={textarea} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className={buttonRow}>
        <button type="submit" className={button({ tone })} disabled={trimmed === "" || pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={button({ tone: "tertiary", small: true })} onClick={onCancel}>
            닫기
          </button>
        )}
      </div>
    </form>
  );
}
