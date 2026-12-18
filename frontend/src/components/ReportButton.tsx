// 신고 버튼 (2026-12-17). 활성 회원에게만 보이고, 본인 글에는 보이지 않는다. 서버가 같은 규칙을 다시 검사한다.
// 사유가 "기타"면 상세 내용이 필요하다. 접수 후에는 신고가 끝났다는 문구만 남는다.
import { useState, type FormEvent } from "react";
import { useAuth } from "../queries/auth";
import { useCreateReport } from "../queries/reports";
import { getErrorMessage } from "../utils/apiError";
import {
  button,
  buttonRow,
  error as errorCls,
  field,
  fieldLabel,
  formColumn,
  select,
  success,
  textarea,
} from "../ui/classes";
import type { ReportReason, ReportTargetType } from "../types";

const REASONS: { value: ReportReason; label: string }[] = [
  { value: "SPAM", label: "광고·도배" },
  { value: "ABUSE", label: "욕설·비방" },
  { value: "ILLEGAL", label: "불법·저작권 침해" },
  { value: "OTHER", label: "기타 (상세 내용 필요)" },
];

interface ReportButtonProps {
  targetType: ReportTargetType;
  targetId: number;
  // 작성자 회원 id. 본인 글이면 버튼을 숨긴다. 비회원 글이면 null
  ownerId?: number | null;
}

function ReportButton({ targetType, targetId, ownerId = null }: ReportButtonProps) {
  const auth = useAuth();
  const report = useCreateReport();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("SPAM");
  const [detail, setDetail] = useState("");
  const [done, setDone] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const user = auth.data?.user;
  if (!user || user.status !== "ACTIVE" || user.id === ownerId) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = detail.trim();
    if (reason === "OTHER" && trimmed === "") {
      setLocalError("기타 사유는 상세 내용을 적어 주세요.");
      return;
    }
    setLocalError(null);
    report.mutate(
      { targetType, targetId, reason, detail: trimmed === "" ? undefined : trimmed },
      {
        onSuccess: () => {
          setDone(true);
          setOpen(false);
        },
      },
    );
  };

  if (done) return <p className={success}>신고가 접수되었습니다. 관리자가 확인합니다.</p>;

  if (!open) {
    return (
      <button type="button" className={button({ tone: "tertiary", small: true })} onClick={() => setOpen(true)}>
        신고
      </button>
    );
  }

  return (
    <form onSubmit={submit} className={formColumn} aria-label="신고 양식">
      <label className={field}>
        <span className={fieldLabel}>신고 사유</span>
        <select className={select} value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        <span className={fieldLabel}>상세 내용 {reason === "OTHER" ? "(필수)" : "(선택)"}</span>
        <textarea className={textarea} value={detail} maxLength={300} onChange={(e) => setDetail(e.target.value)} />
      </label>
      {localError && <p className={errorCls}>{localError}</p>}
      {report.isError && (
        <p className={errorCls}>{getErrorMessage(report.error, "신고하지 못했습니다. 잠시 후 다시 시도하세요.")}</p>
      )}
      <div className={buttonRow}>
        <button type="submit" className={button()} disabled={report.isPending}>
          신고 접수
        </button>
        <button type="button" className={button({ tone: "tertiary", small: true })} onClick={() => setOpen(false)}>
          취소
        </button>
      </div>
    </form>
  );
}

export default ReportButton;
