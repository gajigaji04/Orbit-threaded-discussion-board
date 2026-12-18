// 회원 상세와 관리 작업 (/admin/members/:memberId). 정지·해제·강등은 모두 사유가 필요하며 서버가 최종 판정한다.
// 본인 계정은 화면에서도 작업을 막는다 (서버 SELF_TARGET_FORBIDDEN과 같은 규칙).
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ErrorText, ReasonForm } from "../../components/admin/AdminUi";
import { useAuth } from "../../queries/auth";
import { useDashboard, useDemoteMember, useMember, useSuspendMember, useUnsuspendMember } from "../../queries/admin";
import type { SuspendBody } from "../../api";
import { useDocumentTitle } from "../../utils/useDocumentTitle";
import { DATETIME_PATTERN, ROLE_LABEL, STATUS_LABEL, shortDateTime } from "../../utils/adminFormat";
import {
  button,
  buttonRow,
  card,
  field,
  fieldLabel,
  formColumn,
  infoGrid,
  infoKey,
  infoValue,
  input,
  loading,
  notice,
  pageTitle,
  select,
  sectionTitle,
  success,
  backLink,
  textarea,
} from "../../ui/classes";

const DURATION_LABEL: Record<string, string> = { "1D": "1일", "7D": "7일", "30D": "30일", INDEFINITE: "무기한" };

export default function MemberDetailPage() {
  const { memberId } = useParams();
  const id = Number(memberId);
  const validId = Number.isInteger(id) && id > 0;
  const member = useMember(id);
  const session = useAuth().data;
  const dashboard = useDashboard();
  const [done, setDone] = useState<string | null>(null);
  useDocumentTitle(member.data?.username ?? "회원 상세");

  if (!validId)
    return (
      <p role="alert" className={notice}>
        잘못된 회원 번호입니다.
      </p>
    );
  if (member.isPending) return <p className={loading}>불러오는 중</p>;
  if (member.isError) {
    return (
      <div>
        <BackLink />
        <ErrorText error={member.error} fallback="회원 정보를 불러오지 못했습니다." />
      </div>
    );
  }

  const m = member.data;
  const isSelf = session?.user.id === m.id;
  const serverNow = dashboard.data?.serverNow ?? null;

  return (
    <div>
      <BackLink />
      <h2 className={pageTitle}>{m.username}</h2>

      {isSelf && <p className={notice}>본인 계정은 이 화면에서 정지·해제·강등할 수 없습니다.</p>}

      <section aria-label="회원 정보">
        <h3 className={sectionTitle}>기본 정보</h3>
        <dl className={infoGrid}>
          <dt className={infoKey}>아이디</dt>
          <dd className={infoValue}>{m.username}</dd>
          <dt className={infoKey}>이메일</dt>
          <dd className={infoValue}>{m.email}</dd>
          <dt className={infoKey}>가입</dt>
          <dd className={infoValue}>{shortDateTime(m.createdAt)}</dd>
          <dt className={infoKey}>역할</dt>
          <dd className={infoValue}>{ROLE_LABEL[m.role]}</dd>
          <dt className={infoKey}>상태</dt>
          <dd className={infoValue}>{STATUS_LABEL[m.status]}</dd>
          {m.role === "ADMIN" && (
            <>
              <dt className={infoKey}>임기 종료</dt>
              <dd className={infoValue}>{shortDateTime(m.adminExpiresAt)}</dd>
            </>
          )}
          {m.status === "SUSPENDED" && (
            <>
              <dt className={infoKey}>정지 사유</dt>
              <dd className={infoValue}>{m.suspendReason ?? "-"}</dd>
              <dt className={infoKey}>정지 시작</dt>
              <dd className={infoValue}>{shortDateTime(m.suspendedAt)}</dd>
              <dt className={infoKey}>해제 예정</dt>
              <dd className={infoValue}>{m.suspendedUntil ? shortDateTime(m.suspendedUntil) : "무기한"}</dd>
            </>
          )}
        </dl>
      </section>

      {done && <p className={success}>{done}</p>}

      <fieldset disabled={isSelf} className="m-0 mt-6 border-0 p-0">
        {m.status === "ACTIVE" && <SuspendPanel memberId={m.id} serverNow={serverNow} onDone={setDone} />}
        {m.status === "SUSPENDED" && <UnsuspendPanel memberId={m.id} onDone={setDone} />}
        {m.role === "ADMIN" && <DemotePanel memberId={m.id} onDone={setDone} />}
      </fieldset>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/admin/members" className={backLink}>
      ← 회원 목록
    </Link>
  );
}

// 정지: 기간(프리셋) 또는 종료일 중 하나. 종료일은 서버 시각 기준으로 입력한다
function SuspendPanel({
  memberId,
  serverNow,
  onDone,
}: {
  memberId: number;
  serverNow: string | null;
  onDone: (message: string) => void;
}) {
  const suspend = useSuspendMember(memberId);
  const [mode, setMode] = useState<"duration" | "until">("duration");
  const [duration, setDuration] = useState("1D");
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const [validation, setValidation] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 2) {
      setValidation("정지 사유는 2자 이상 입력하세요.");
      return;
    }
    let body: SuspendBody;
    if (mode === "duration") {
      body = { reason: trimmed, duration };
    } else {
      if (!DATETIME_PATTERN.test(until)) {
        setValidation("종료 시각은 YYYY-MM-DD HH:MM:SS 형식으로 입력하세요.");
        return;
      }
      body = { reason: trimmed, until };
    }
    setValidation(null);
    suspend.mutate(body, { onSuccess: () => onDone("정지 처리했습니다.") });
  };

  return (
    <section className={card} aria-label="정지">
      <h3 className={sectionTitle}>정지</h3>
      <form className={formColumn} onSubmit={submit} noValidate>
        <fieldset className="m-0 flex flex-wrap items-end gap-3 border-0 p-0">
          <legend className={fieldLabel}>정지 기간</legend>
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              name="suspend-mode"
              checked={mode === "duration"}
              onChange={() => setMode("duration")}
            />
            프리셋
          </label>
          <select
            className={select}
            aria-label="프리셋 기간"
            disabled={mode !== "duration"}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          >
            {Object.entries(DURATION_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="suspend-mode" checked={mode === "until"} onChange={() => setMode("until")} />
            종료 시각 지정
          </label>
          <input
            className={input}
            aria-label="종료 시각"
            placeholder="YYYY-MM-DD HH:MM:SS"
            disabled={mode !== "until"}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </fieldset>
        {serverNow && (
          <p className="m-0 text-[0.85rem] text-ink-soft">
            서버 기준 현재 시각 {shortDateTime(serverNow)}. 종료 시각은 이 시각 이후로 입력하세요.
          </p>
        )}
        <label className={field}>
          <span className={fieldLabel}>정지 사유 (2–500자)</span>
          <textarea className={textarea} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className={buttonRow}>
          <button type="submit" className={button({ tone: "danger" })} disabled={suspend.isPending}>
            정지
          </button>
        </div>
      </form>
      {validation && (
        <p role="alert" className={notice}>
          {validation}
        </p>
      )}
      <ErrorText error={suspend.error} fallback="정지 처리에 실패했습니다." />
    </section>
  );
}

function UnsuspendPanel({ memberId, onDone }: { memberId: number; onDone: (message: string) => void }) {
  const unsuspend = useUnsuspendMember(memberId);
  return (
    <section className={card} aria-label="정지 해제">
      <h3 className={sectionTitle}>정지 해제</h3>
      <ReasonForm
        label="해제 사유"
        submitLabel="정지 해제"
        pending={unsuspend.isPending}
        onSubmit={(reason) => unsuspend.mutate(reason, { onSuccess: () => onDone("정지를 해제했습니다.") })}
      />
      <ErrorText error={unsuspend.error} fallback="정지 해제에 실패했습니다." />
    </section>
  );
}

function DemotePanel({ memberId, onDone }: { memberId: number; onDone: (message: string) => void }) {
  const demote = useDemoteMember(memberId);
  return (
    <section className={card} aria-label="강등">
      <h3 className={sectionTitle}>관리자 강등</h3>
      <ReasonForm
        label="강등 사유"
        submitLabel="강등"
        tone="danger"
        pending={demote.isPending}
        onSubmit={(reason) => demote.mutate(reason, { onSuccess: () => onDone("관리자 권한을 해제했습니다.") })}
      />
      <ErrorText error={demote.error} fallback="강등에 실패했습니다." />
    </section>
  );
}
