// 관리자 대시보드 집계와 경고 규칙 (docs/10 2-9-7-2절). 경고 값은 서버가 계산한다 (화면이 임의로 계산하지 않음).
import * as AdminMember from "../models/AdminMember";
import * as AdminOverview from "../models/AdminOverview";
import { settleExpired } from "./adminTerm";

export const RENEWAL_WARNING_DAYS = 30;

export async function dashboard(actorId: number) {
  await settleExpired();
  const [members, pending, activeAdmins, me, serverNow] = await Promise.all([
    AdminMember.stats(),
    AdminOverview.pendingCounts(),
    AdminOverview.activeAdminCount(),
    AdminOverview.termInfo(actorId),
    AdminOverview.serverNow(),
  ]);
  return {
    // 서버(DB) 시각. 정지 종료일(until)은 이 시계 기준으로 입력한다
    serverNow,
    members,
    requests: { pendingNominations: pending.nomination.count, pendingRenewals: pending.renewal.count },
    me,
    activeAdminCount: activeAdmins,
    warnings: {
      // 활성 관리자가 1명뿐 (그 관리자에게 표시). 후임 지명 대기 정보를 함께 준다
      lastAdmin: activeAdmins === 1,
      successorNominationExpiresAt: pending.nomination.earliestExpiresAt,
      // 임기 30일 이내 (E5): 갱신 요청 가능 안내
      renewalAvailable: me.remainingDays !== null && me.remainingDays <= RENEWAL_WARNING_DAYS,
    },
  };
}
