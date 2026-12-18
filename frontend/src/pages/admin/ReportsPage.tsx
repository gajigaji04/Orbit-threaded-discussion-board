// 신고 처리 큐 (/admin/reports). 기본 화면은 처리 대기(OPEN)다.
// 처리는 두 가지: 대상 삭제(DELETE_CONTENT, 소프트 삭제 후 신고 처리) 또는 기각(DISMISS, 대상 유지).
// 두 경우 모두 사유를 필수로 받으며, 서버가 감사 로그를 남긴다.
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorText, Pager, ReasonForm } from "../../components/admin/AdminUi";
import { useAdminReports, useResolveReport } from "../../queries/admin";
import {
  adminNavLink,
  button,
  buttonRow,
  card,
  loading,
  pageTitle,
  rowSub,
  success,
} from "../../ui/classes";
import type { ReportFilter, ReportReason, ReportStatus } from "../../types";
import { shortDateTime } from "../../utils/adminFormat";
import { PAGE_SIZE, parsePage } from "../../utils/pagination";
import { useDocumentTitle } from "../../utils/useDocumentTitle";

const FILTERS: { value: ReportFilter; label: string }[] = [
  { value: "OPEN", label: "처리 대기" },
  { value: "RESOLVED", label: "삭제 처리됨" },
  { value: "DISMISSED", label: "기각됨" },
  { value: "ALL", label: "전체" },
];

const REASON_LABEL: Record<ReportReason, string> = {
  SPAM: "광고·도배",
  ABUSE: "욕설·비방",
  ILLEGAL: "불법·저작권",
  OTHER: "기타",
};

const STATUS_LABEL: Record<ReportStatus, string> = {
  OPEN: "처리 대기",
  RESOLVED: "삭제 처리됨",
  DISMISSED: "기각됨",
};

type PendingAction = { id: number; kind: "DELETE_CONTENT" | "DISMISS" } | null;

export default function ReportsPage() {
  useDocumentTitle("신고 처리");
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") as ReportFilter | null) ?? "OPEN";
  const page = parsePage(params.get("page"));

  const [action, setAction] = useState<PendingAction>(null);
  const [done, setDone] = useState<string | null>(null);

  const reports = useAdminReports({ status, page, limit: PAGE_SIZE });
  const resolve = useResolveReport();

  const setFilter = (next: ReportFilter) => {
    setAction(null);
    setDone(null);
    setParams(next === "OPEN" ? new URLSearchParams() : new URLSearchParams({ status: next }));
  };

  const goPage = (p: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    setParams(next);
  };

  const submit = (reason: string) => {
    if (!action) return;
    const current = action;
    resolve.mutate(
      { id: current.id, action: current.kind, reason },
      {
        onSuccess: () => {
          setDone(current.kind === "DISMISS" ? "신고를 기각했습니다." : "대상을 삭제하고 신고를 처리했습니다.");
          setAction(null);
        },
      },
    );
  };

  return (
    <div>
      <h2 className={pageTitle}>신고 처리</h2>

      <nav aria-label="신고 상태" className="mb-4 flex flex-wrap gap-4 font-pixel text-[0.9rem]">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            className={`${adminNavLink} bg-transparent p-0`}
            aria-current={status === f.value ? "page" : undefined}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </nav>

      {done && <p className={success}>{done}</p>}
      <ErrorText error={resolve.error} fallback="처리에 실패했습니다." />

      {reports.isPending && <p className={loading}>불러오는 중</p>}
      <ErrorText error={reports.error} fallback="신고 목록을 불러오지 못했습니다." />

      {reports.data && reports.data.items.length === 0 && <p className={rowSub}>해당하는 신고가 없습니다.</p>}

      {reports.data?.items.map((r) => (
        <article key={r.id} className={card} aria-label={`신고 ${r.id}`}>
          <p className="m-0 text-[0.95rem]">
            <strong>
              {r.targetType === "POST" ? "게시글" : "댓글"} #{r.targetId}
            </strong>{" "}
            · {REASON_LABEL[r.reason]} · {STATUS_LABEL[r.status]}
          </p>
          {r.detail && <p className={rowSub}>상세: {r.detail}</p>}
          <p className={rowSub}>
            신고 {shortDateTime(r.createdAt)}
            {r.resolvedAt && ` · 처리 ${shortDateTime(r.resolvedAt)}`}
          </p>
          {r.resolutionReason && <p className={rowSub}>처리 사유: {r.resolutionReason}</p>}

          {r.status === "OPEN" &&
            (action?.id === r.id ? (
              <ReasonForm
                label={action.kind === "DELETE_CONTENT" ? "삭제 사유" : "기각 사유"}
                submitLabel={action.kind === "DELETE_CONTENT" ? "삭제하고 처리" : "기각"}
                tone={action.kind === "DELETE_CONTENT" ? "danger" : "primary"}
                pending={resolve.isPending}
                onSubmit={submit}
                onCancel={() => setAction(null)}
              />
            ) : (
              <div className={buttonRow}>
                <button
                  type="button"
                  className={button({ tone: "danger", small: true })}
                  onClick={() => setAction({ id: r.id, kind: "DELETE_CONTENT" })}
                >
                  대상 삭제
                </button>
                <button
                  type="button"
                  className={button({ tone: "secondary", small: true })}
                  onClick={() => setAction({ id: r.id, kind: "DISMISS" })}
                >
                  기각
                </button>
              </div>
            ))}
        </article>
      ))}

      {reports.data && <Pager page={page} limit={PAGE_SIZE} total={reports.data.total} onPage={goPage} />}
    </div>
  );
}
