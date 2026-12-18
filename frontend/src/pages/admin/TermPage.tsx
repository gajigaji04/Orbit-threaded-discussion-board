// 임기와 갱신 (/admin/term). 갱신 가능 여부는 서버의 warnings.renewalAvailable을 따른다 (docs/10 2-9-7절).
import { useState } from "react";
import { ErrorText, Pager, ReasonForm } from "../../components/admin/AdminUi";
import { useAuth } from "../../queries/auth";
import {
  useAdminRequests,
  useApproveRenewal,
  useCancelRequest,
  useDashboard,
  useRejectRenewal,
  useRequestRenewal,
} from "../../queries/admin";
import type { AdminRequest } from "../../types";
import { memberLabel, REQUEST_STATUS_LABEL, shortDateTime } from "../../utils/adminFormat";
import { useDocumentTitle } from "../../utils/useDocumentTitle";
import { PAGE_SIZE } from "../../utils/pagination";
import {
  button,
  buttonRow,
  card,
  infoGrid,
  infoKey,
  infoValue,
  loading,
  notice,
  pageTitle,
  postList,
  postListEmpty,
  rowSub,
  sectionTitle,
  success,
} from "../../ui/classes";

type Pending = { id: number; kind: "approve" | "reject" | "cancel" } | null;

const ACTION_LABEL = { approve: "승인", reject: "거절", cancel: "요청 취소" } as const;

export default function TermPage() {
  useDocumentTitle("임기와 갱신");
  const dashboard = useDashboard();
  const session = useAuth().data;
  const myId = session?.user.id;

  const [page, setPage] = useState(1);
  const renewals = useAdminRequests({ type: "RENEWAL", page, limit: PAGE_SIZE });
  const renewRequest = useRequestRenewal();
  const approve = useApproveRenewal();
  const reject = useRejectRenewal();
  const cancel = useCancelRequest();
  const [pending, setPending] = useState<Pending>(null);
  const [done, setDone] = useState<string | null>(null);

  if (dashboard.isPending) return <p className={loading}>불러오는 중</p>;
  if (dashboard.isError) return <ErrorText error={dashboard.error} fallback="임기 정보를 불러오지 못했습니다." />;

  const { me, warnings } = dashboard.data;
  const busy = approve.isPending || reject.isPending || cancel.isPending;

  const runAction = (req: AdminRequest, reason: string) => {
    if (!pending) return;
    const vars = { id: req.id, reason };
    const onDone = (message: string) => {
      setPending(null);
      setDone(message);
    };
    if (pending.kind === "approve") approve.mutate(vars, { onSuccess: () => onDone("갱신을 승인했습니다.") });
    if (pending.kind === "reject") reject.mutate(vars, { onSuccess: () => onDone("갱신을 거절했습니다.") });
    if (pending.kind === "cancel") cancel.mutate(vars, { onSuccess: () => onDone("갱신 요청을 취소했습니다.") });
  };

  return (
    <div>
      <h2 className={pageTitle}>임기와 갱신</h2>

      <section aria-label="내 임기">
        <h3 className={sectionTitle}>내 임기</h3>
        <dl className={infoGrid}>
          <dt className={infoKey}>임기 종료</dt>
          <dd className={infoValue}>{shortDateTime(me.adminExpiresAt)}</dd>
          <dt className={infoKey}>남은 일수</dt>
          <dd className={infoValue}>{me.remainingDays ?? "-"}일</dd>
        </dl>
        {warnings.successorNominationExpiresAt && (
          <p className={notice}>후임 지명의 응답 기한: {shortDateTime(warnings.successorNominationExpiresAt)}</p>
        )}
      </section>

      <section aria-label="갱신 요청" className={card}>
        <h3 className={sectionTitle}>갱신 요청</h3>
        {warnings.renewalAvailable ? (
          <ReasonForm
            label="갱신 요청 사유"
            submitLabel="갱신 요청"
            pending={renewRequest.isPending}
            onSubmit={(reason) =>
              renewRequest.mutate(reason, {
                onSuccess: () => setDone("갱신을 요청했습니다. 다른 관리자의 승인이 필요합니다."),
              })
            }
          />
        ) : (
          <p className="m-0">임기 만료 30일 이내에만 갱신을 요청할 수 있습니다.</p>
        )}
        <ErrorText error={renewRequest.error} fallback="갱신 요청에 실패했습니다." />
      </section>

      {done && <p className={success}>{done}</p>}

      <section aria-label="갱신 요청 목록">
        <h3 className={sectionTitle}>갱신 요청 목록</h3>
        {renewals.isPending && <p className={loading}>불러오는 중</p>}
        <ErrorText error={renewals.error} fallback="요청 목록을 불러오지 못했습니다." />
        {renewals.data && renewals.data.items.length === 0 && <p className={postListEmpty}>갱신 요청이 없습니다.</p>}
        {renewals.data && renewals.data.items.length > 0 && (
          <ul className={postList}>
            {renewals.data.items.map((req) => {
              const mine = req.requestedBy === myId;
              const active = pending?.id === req.id;
              return (
                <li key={req.id} className="border-b border-dotted border-rule py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      {REQUEST_STATUS_LABEL[req.status]} · 요청자 {mine ? "나" : memberLabel(req.requestedByUser)} ·
                      사유 {req.reason}
                    </span>
                    <span className={rowSub}>기한 {shortDateTime(req.expiresAt)}</span>
                  </div>
                  {req.status === "PENDING" && !active && (
                    <div className={buttonRow}>
                      {mine ? (
                        <button
                          className={button({ tone: "secondary", small: true })}
                          onClick={() => setPending({ id: req.id, kind: "cancel" })}
                        >
                          요청 취소
                        </button>
                      ) : (
                        <>
                          <button
                            className={button({ tone: "secondary", small: true })}
                            onClick={() => setPending({ id: req.id, kind: "approve" })}
                          >
                            승인
                          </button>
                          <button
                            className={button({ small: true, tone: "danger" })}
                            onClick={() => setPending({ id: req.id, kind: "reject" })}
                          >
                            거절
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {active && pending && (
                    <div className="mt-2">
                      <ReasonForm
                        label={`${ACTION_LABEL[pending.kind]} 사유`}
                        submitLabel={ACTION_LABEL[pending.kind]}
                        tone={pending.kind === "reject" || pending.kind === "cancel" ? "danger" : "primary"}
                        pending={busy}
                        onSubmit={(reason) => runAction(req, reason)}
                        onCancel={() => setPending(null)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <ErrorText error={approve.error ?? reject.error ?? cancel.error} fallback="요청 처리에 실패했습니다." />
        {renewals.data && <Pager page={page} limit={PAGE_SIZE} total={renewals.data.total} onPage={setPage} />}
      </section>
    </div>
  );
}
