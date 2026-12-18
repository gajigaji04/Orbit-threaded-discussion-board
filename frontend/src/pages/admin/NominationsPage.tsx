// 후임 관리자 지명과 지명 요청 목록 (/admin/nominations). 지명 대상은 활성 일반 회원만 검색된다.
import { useState, type FormEvent } from "react";
import { ErrorText, Pager, ReasonForm } from "../../components/admin/AdminUi";
import { useAuth } from "../../queries/auth";
import { useAdminRequests, useCancelRequest, useCreateNomination, useNominationCandidates } from "../../queries/admin";
import { memberLabel, REQUEST_STATUS_LABEL, shortDateTime } from "../../utils/adminFormat";
import { useDocumentTitle } from "../../utils/useDocumentTitle";
import { PAGE_SIZE } from "../../utils/pagination";
import {
  button,
  buttonRow,
  card,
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
  sectionTitle,
  success,
} from "../../ui/classes";

export default function NominationsPage() {
  useDocumentTitle("지명 관리");
  const session = useAuth().data;
  const myId = session?.user.id;

  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ id: number; username: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const candidates = useNominationCandidates(query);
  const requests = useAdminRequests({ type: "NOMINATION", status: statusFilter || undefined, page, limit: PAGE_SIZE });
  const nominate = useCreateNomination();
  const cancel = useCancelRequest();

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setPicked(null);
    setQuery(search.trim());
  };

  return (
    <div>
      <h2 className={pageTitle}>지명</h2>

      <section className={card} aria-label="후임 지명">
        <h3 className={sectionTitle}>후임 지명</h3>
        <form onSubmit={submitSearch} className={filterRow}>
          <label className={field}>
            <span className={fieldLabel}>회원 아이디 검색</span>
            <input className={input} value={search} maxLength={50} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <button type="submit" className={button()}>
            검색
          </button>
        </form>

        {candidates.isPending && query !== "" && <p className={loading}>불러오는 중</p>}
        <ErrorText error={candidates.error} fallback="검색하지 못했습니다." />
        {query !== "" && candidates.data && candidates.data.items.length === 0 && (
          <p className={postListEmpty}>지명할 수 있는 회원이 없습니다.</p>
        )}
        {candidates.data && candidates.data.items.length > 0 && (
          <ul className={postList}>
            {candidates.data.items.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-dotted border-rule py-2"
              >
                <span>{c.username}</span>
                <button
                  className={button({ tone: "secondary", small: true })}
                  onClick={() => setPicked({ id: c.id, username: c.username })}
                >
                  지명
                </button>
              </li>
            ))}
          </ul>
        )}

        {picked && (
          <div className="mt-4">
            <p className="m-0 mb-2">
              <strong>{picked.username}</strong> 회원을 후임으로 지명합니다. 응답 기한은 서버 기준 14일입니다.
            </p>
            <ReasonForm
              label="지명 사유"
              submitLabel="지명"
              pending={nominate.isPending}
              onCancel={() => setPicked(null)}
              onSubmit={(reason) =>
                nominate.mutate(
                  { userId: picked.id, reason },
                  {
                    onSuccess: () => {
                      setPicked(null);
                      setDone(`${picked.username} 회원을 지명했습니다. 본인의 수락을 기다립니다.`);
                    },
                  },
                )
              }
            />
          </div>
        )}
        <ErrorText error={nominate.error} fallback="지명에 실패했습니다." />
      </section>

      {done && <p className={success}>{done}</p>}

      <section aria-label="지명 요청 목록" className="mt-8">
        <h3 className={sectionTitle}>지명 요청 목록</h3>
        <div className={filterRow}>
          <label className={field}>
            <span className={fieldLabel}>상태</span>
            <select
              className={select}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">전체</option>
              {Object.entries(REQUEST_STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {requests.isPending && <p className={loading}>불러오는 중</p>}
        <ErrorText error={requests.error} fallback="요청 목록을 불러오지 못했습니다." />
        {requests.data && requests.data.items.length === 0 && <p className={postListEmpty}>지명 요청이 없습니다.</p>}
        {requests.data && requests.data.items.length > 0 && (
          <ul className={postList}>
            {requests.data.items.map((r) => {
              const mine = r.requestedBy === myId;
              const cancellable = mine && r.status === "PENDING";
              return (
                <li key={r.id} className="border-b border-dotted border-rule py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      대상 회원 {memberLabel(r.targetUser)} · 지명자 {mine ? "나" : memberLabel(r.requestedByUser)} ·{" "}
                      {REQUEST_STATUS_LABEL[r.status]}
                    </span>
                    <span className={rowSub}>
                      {r.status === "PENDING"
                        ? `응답 기한 ${shortDateTime(r.expiresAt)}`
                        : `처리 ${shortDateTime(r.decidedAt ?? r.createdAt)}`}
                    </span>
                  </div>
                  <p className={`m-0 mt-1 ${rowSub}`}>사유: {r.reason}</p>
                  {cancellable && cancelId !== r.id && (
                    <div className={buttonRow}>
                      <button className={button({ small: true, tone: "danger" })} onClick={() => setCancelId(r.id)}>
                        지명 취소
                      </button>
                    </div>
                  )}
                  {cancellable && cancelId === r.id && (
                    <div className="mt-2">
                      <ReasonForm
                        label="취소 사유"
                        submitLabel="지명 취소"
                        tone="danger"
                        pending={cancel.isPending}
                        onCancel={() => setCancelId(null)}
                        onSubmit={(reason) =>
                          cancel.mutate(
                            { id: r.id, reason },
                            {
                              onSuccess: () => {
                                setCancelId(null);
                                setDone("지명을 취소했습니다.");
                              },
                            },
                          )
                        }
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <ErrorText error={cancel.error} fallback="취소에 실패했습니다." />
        {requests.data && <Pager page={page} limit={PAGE_SIZE} total={requests.data.total} onPage={setPage} />}
      </section>
    </div>
  );
}
