// 관리자 대시보드 (/admin). 집계와 경고는 모두 서버 응답을 그대로 보여 준다.
import { Link } from "react-router-dom";
import { useDashboard } from "../../queries/admin";
import { ErrorText } from "../../components/admin/AdminUi";
import { button, buttonRow, card, infoGrid, infoKey, infoValue, loading, notice, pageTitle, sectionTitle } from "../../ui/classes";
import { shortDateTime } from "../../utils/adminFormat";
import { useDocumentTitle } from "../../utils/useDocumentTitle";

export default function DashboardPage() {
  useDocumentTitle("관리자 대시보드");
  const { data, isPending, isError, error, refetch } = useDashboard();

  if (isPending) return <p className={loading}>불러오는 중</p>;
  if (isError) {
    return (
      <div>
        <ErrorText error={error} fallback="대시보드를 불러오지 못했습니다." />
        <div className={buttonRow}>
          <button className={button()} onClick={() => refetch()}>
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  const { warnings, members, requests, me } = data;
  const hasWarning = warnings.lastAdmin || warnings.successorNominationExpiresAt !== null || warnings.renewalAvailable;

  return (
    <div>
      <h2 className={pageTitle}>대시보드</h2>
      <p className="m-0 mb-6 text-[0.9rem] text-ink-soft">
        서버 기준 시각 {shortDateTime(data.serverNow)} (정지 종료 시각은 이 기준으로 입력합니다)
      </p>

      <section className={card} aria-label="경고">
        <h3 className={sectionTitle}>확인할 항목</h3>
        {!hasWarning && <p className="m-0">확인할 경고가 없습니다.</p>}
        <ul className="m-0 list-none p-0">
          {warnings.lastAdmin && <li className={notice}>활성 관리자가 1명뿐입니다. 후임 관리자를 지명하세요.</li>}
          {warnings.successorNominationExpiresAt && (
            <li className={notice}>
              후임 지명의 응답 기한: {shortDateTime(warnings.successorNominationExpiresAt)}
            </li>
          )}
          {warnings.renewalAvailable && (
            <li className={notice}>
              임기 만료 30일 이내입니다. <Link to="/admin/term">임기 메뉴</Link>에서 갱신을 요청할 수 있습니다.
            </li>
          )}
        </ul>
      </section>

      <section aria-label="회원 현황">
        <h3 className={sectionTitle}>회원 현황</h3>
        <dl className={infoGrid}>
          <dt className={infoKey}>전체</dt>
          <dd className={infoValue}>{members.total}명</dd>
          <dt className={infoKey}>정상</dt>
          <dd className={infoValue}>{members.active}명</dd>
          <dt className={infoKey}>정지</dt>
          <dd className={infoValue}>{members.suspended}명</dd>
          <dt className={infoKey}>탈퇴</dt>
          <dd className={infoValue}>{members.withdrawn}명</dd>
          <dt className={infoKey}>관리자</dt>
          <dd className={infoValue}>{members.admins}명</dd>
        </dl>
      </section>

      <section aria-label="대기 요청">
        <h3 className={sectionTitle}>대기 중인 요청</h3>
        <dl className={infoGrid}>
          <dt className={infoKey}>지명</dt>
          <dd className={infoValue}>{requests.pendingNominations}건</dd>
          <dt className={infoKey}>갱신</dt>
          <dd className={infoValue}>{requests.pendingRenewals}건</dd>
        </dl>
      </section>

      <section aria-label="내 임기">
        <h3 className={sectionTitle}>내 임기</h3>
        <dl className={infoGrid}>
          <dt className={infoKey}>임기 종료</dt>
          <dd className={infoValue}>{shortDateTime(me.adminExpiresAt)}</dd>
          <dt className={infoKey}>남은 일수</dt>
          <dd className={infoValue}>{me.remainingDays ?? "-"}일</dd>
          <dt className={infoKey}>활성 관리자</dt>
          <dd className={infoValue}>{data.activeAdminCount}명</dd>
        </dl>
      </section>
    </div>
  );
}
