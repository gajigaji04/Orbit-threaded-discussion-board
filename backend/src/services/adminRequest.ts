// 관리자 지명·수락·갱신·승인·거절·취소 (docs/10 2-9-4절 전이표).
// 규칙:
// - 모든 전이는 "회원 행 → 요청 행" 순서로 잠근 뒤, 조건부 UPDATE(PENDING인 행만)로 바꾼다.
// - 기한이 지난 요청은 EXPIRED로 기록하고 로그를 남긴 뒤 409로 응답한다 (커밋 후 응답).
// - 권한 판정은 요청마다 DB에서 다시 한다 (잠근 뒤).
// 잠금 순서 (docs/10 2-9-8, 모든 경로 공통): ① 회원 행을 PK 오름차순으로 잠근다 → ② admin_requests 행을 잠근다.
//   - 지명: 지명자·대상 (id 순) → 요청 신규 생성
//   - 수락: 지명자·대상 (id 순) → 요청
//   - 승인·거절: 관리자 전체 + 승인자·요청자 (id 순) → 요청
//   - 취소: 요청자 → 요청
//   - 임기 정리(settleExpired): 만료 관리자 행(id 순) → 만료 대기 요청
//   - CLI 복구: 관리자 행 → 활성 관리자 스캔 → 대상 (cliGrant 주석 참고)
//   - 권한 해제(revokeAdmin, 강등·정지·탈퇴): 관리자 전체 + 대상 (id 순)
// 조건부 UPDATE가 같은 요청의 경쟁을 마지막으로 막는다.
import { sql } from "drizzle-orm";
import { db } from "../db/client";
import * as AdminRequest from "../models/AdminRequest";
import type { RequestListItem, RequestRow } from "../models/AdminRequest";
import * as Log from "../models/AdminActionLog";
import * as User from "../models/User";
import type { Tx } from "../models/User";
import { AppError } from "../utils/AppError";
import { expiryLog, grantAdminRole, settleExpired } from "./adminTerm";

export const NOMINATION_TTL_DAYS = 14;
export const RENEWAL_WINDOW_DAYS = 30;

function isDuplicate(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === "ER_DUP_ENTRY" || e.cause?.code === "ER_DUP_ENTRY";
}

async function getRequest(id: number): Promise<RequestRow> {
  const row = await AdminRequest.findById(db, id);
  if (!row) throw new AppError(404, "Request not found");
  return row;
}

async function lockRequestOrThrow(tx: Tx, id: number): Promise<RequestRow> {
  const row = await AdminRequest.lockById(tx, id);
  if (!row) throw new AppError(404, "Request not found");
  return row;
}

// 잠근 요청이 처리 가능한 상태인지 확인한다. EXPIRED는 기한 정리로 바뀐 것이므로 REQUEST_EXPIRED로 응답한다.
// (EXPIRED 상태는 기한 경과로만 생기므로 상태로 구분해도 정확하다)
function assertPending(r: RequestRow, expiredMessage: string): void {
  if (r.status === "EXPIRED") throw new AppError(409, expiredMessage, "REQUEST_EXPIRED");
  if (r.status !== "PENDING") throw new AppError(409, "Request is already processed", "REQUEST_ALREADY_PROCESSED");
}

// 조건부 상태 변경. PENDING이 아니면 이미 처리된 요청이다.
async function setDecided(tx: Tx, id: number, status: RequestRow["status"], decidedBy: number): Promise<void> {
  const affected = await AdminRequest.setStatusIfPending(tx, id, status, decidedBy);
  if (affected !== 1) throw new AppError(409, "Request is already processed", "REQUEST_ALREADY_PROCESSED");
}

// 기한 경과: EXPIRED로 바꾸고 로그를 남긴다. 호출 측은 트랜잭션을 커밋한 뒤 409를 던진다.
async function expireRequest(tx: Tx, r: RequestRow): Promise<void> {
  await AdminRequest.setStatusIfPending(tx, r.id, "EXPIRED", null);
  await Log.insert(tx, expiryLog(r));
}

// ---------- 지명 ----------

// 지명 (관리자 → 활성 회원). 자기 지명 금지, 정지 회원 제외 (E5), 대기 중 요청은 하나만.
export async function nominate(
  actorId: number,
  input: { userId: number; reason: string },
): Promise<RequestRow> {
  if (input.userId === actorId) {
    throw new AppError(403, "Administrators cannot nominate themselves", "SELF_TARGET_FORBIDDEN");
  }
  await settleExpired();
  const id = await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [actorId, input.userId], false);
    const actor = await User.findTermState(tx, actorId);
    if (!actor || actor.role !== "ADMIN") throw new AppError(403, "Insufficient role", "FORBIDDEN_ROLE");
    const target = await User.findTermState(tx, input.userId);
    if (!target) throw new AppError(404, "User not found");
    if (target.role !== "USER" || target.status !== "ACTIVE") {
      throw new AppError(409, "Target user is not eligible", "TARGET_NOT_ELIGIBLE");
    }
    let created: number;
    try {
      created = await AdminRequest.insert(tx, {
        type: "NOMINATION",
        targetUserId: input.userId,
        requestedBy: actorId,
        status: "PENDING",
        reason: input.reason,
        expiresAt: sql`DATE_ADD(NOW(), INTERVAL ${sql.raw(String(NOMINATION_TTL_DAYS))} DAY)`,
      });
    } catch (err) {
      if (isDuplicate(err)) {
        throw new AppError(409, "A pending request already exists", "REQUEST_ALREADY_PENDING");
      }
      throw err;
    }
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "ADMIN_NOMINATE",
      targetType: "USER",
      targetId: input.userId,
      reason: input.reason,
    });
    return created;
  });
  return getRequest(id);
}

// 지명 수락 (대상 본인만). 임기는 수락 시각부터 시작한다 (D2, 2-9-6절).
// 지명자 자격(관리자 권한·정지 여부)과 대상 자격을 같은 트랜잭션에서 다시 확인한다.
// 지명자가 자격을 잃으면 요청을 CANCELLED(시스템 무효)로 바꾸고 409 NOMINATOR_NOT_ELIGIBLE을 준다. 되살리지 않는다.
export async function acceptNomination(userId: number, requestId: number): Promise<RequestRow> {
  await settleExpired();
  // 지명자 id는 요청 생성 후 바뀌지 않으므로, 잠금 전에 읽어 잠글 회원 목록을 정한다
  const pre = await AdminRequest.findById(db, requestId);
  if (!pre || pre.type !== "NOMINATION") throw new AppError(404, "Request not found");
  const outcome = await db.transaction(async (tx) => {
    // 잠금 순서 (docs/10 2-9-8): 회원 행을 id 오름차순으로, 그 다음 요청 행
    await User.lockUsersForUpdate(tx, [userId, pre.requestedBy], false);
    const r = await lockRequestOrThrow(tx, requestId);
    if (r.type !== "NOMINATION") throw new AppError(404, "Request not found");
    if (r.targetUserId !== userId) {
      throw new AppError(403, "Only the nominated user can respond", "NOT_NOMINATED");
    }
    assertPending(r, "Nomination has expired");
    if (r.expired) {
      await expireRequest(tx, r);
      return "EXPIRED" as const;
    }
    // 지명자는 지금도 활성 관리자(임기 내, 정지 아님)여야 한다 (요청마다 DB 기준)
    const nominator = await User.findTermState(tx, r.requestedBy);
    if (!nominator || nominator.role !== "ADMIN" || nominator.status !== "ACTIVE") {
      // 지명 무효 (2026-12-04 확정 b): 요청을 CANCELLED로 바꾸고 시스템 로그를 남긴다.
      // 자격이 회복되어도 되살리지 않는다. 새 지명이 필요하다. 커밋 후 409를 던진다.
      const affected = await AdminRequest.setStatusIfPending(tx, requestId, "CANCELLED", null);
      if (affected !== 1) throw new AppError(409, "Request is already processed", "REQUEST_ALREADY_PROCESSED");
      await Log.insert(tx, {
        actor: { type: "SYSTEM" },
        action: "ADMIN_NOMINATION_INVALIDATE",
        targetType: "USER",
        targetId: userId,
        reason: "지명자 자격 상실로 지명 무효",
      });
      return "NOMINATOR_INELIGIBLE" as const;
    }
    // 정지 중이거나 이미 관리자면 수락할 수 없다. 요청은 PENDING으로 남아 기한 내 재시도가 가능하다
    const target = await User.findTermState(tx, userId);
    if (!target || target.role !== "USER" || target.status !== "ACTIVE") {
      throw new AppError(409, "Target user is not eligible", "TARGET_NOT_ELIGIBLE");
    }
    await grantAdminRole(tx, {
      userId,
      actor: { type: "USER", adminUserId: userId },
      action: "ADMIN_NOMINATION_ACCEPT",
      reason: "지명 수락",
    });
    await setDecided(tx, requestId, "ACCEPTED", userId);
    return "ACCEPTED" as const;
  });
  if (outcome === "EXPIRED") throw new AppError(409, "Nomination has expired", "REQUEST_EXPIRED");
  if (outcome === "NOMINATOR_INELIGIBLE") {
    throw new AppError(409, "Nominator is no longer an eligible administrator", "NOMINATOR_NOT_ELIGIBLE");
  }
  return getRequest(requestId);
}

// 지명 거절 (대상 본인만). 사유는 선택이며, 없으면 로그에 "대상자 거절"을 남긴다.
export async function rejectNomination(userId: number, requestId: number, reason?: string): Promise<RequestRow> {
  await settleExpired();
  const outcome = await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [userId], false);
    const r = await lockRequestOrThrow(tx, requestId);
    if (r.type !== "NOMINATION") throw new AppError(404, "Request not found");
    if (r.targetUserId !== userId) {
      throw new AppError(403, "Only the nominated user can respond", "NOT_NOMINATED");
    }
    assertPending(r, "Nomination has expired");
    if (r.expired) {
      await expireRequest(tx, r);
      return "EXPIRED" as const;
    }
    await setDecided(tx, requestId, "REJECTED", userId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: userId },
      action: "ADMIN_NOMINATION_REJECT",
      targetType: "USER",
      targetId: userId,
      reason: reason && reason.trim() !== "" ? reason : "대상자 거절",
    });
    return "REJECTED" as const;
  });
  if (outcome === "EXPIRED") throw new AppError(409, "Nomination has expired", "REQUEST_EXPIRED");
  return getRequest(requestId);
}

// ---------- 취소 (지명 또는 갱신 요청자만) ----------

export async function cancelRequest(actorId: number, requestId: number, reason: string): Promise<RequestRow> {
  await settleExpired();
  const outcome = await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [actorId], false);
    const r = await lockRequestOrThrow(tx, requestId);
    if (r.requestedBy !== actorId) {
      throw new AppError(403, "Only the requester can cancel this request", "NOT_REQUESTER");
    }
    assertPending(r, "Request has expired");
    const actor = await User.findTermState(tx, actorId);
    if (!actor || actor.role !== "ADMIN") throw new AppError(403, "Insufficient role", "FORBIDDEN_ROLE");
    if (r.expired) {
      await expireRequest(tx, r);
      return "EXPIRED" as const;
    }
    await setDecided(tx, requestId, "CANCELLED", actorId);
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: r.type === "NOMINATION" ? "ADMIN_NOMINATION_CANCEL" : "ADMIN_RENEW_CANCEL",
      targetType: "USER",
      targetId: r.targetUserId,
      reason,
    });
    return "CANCELLED" as const;
  });
  if (outcome === "EXPIRED") throw new AppError(409, "Request has expired", "REQUEST_EXPIRED");
  return getRequest(requestId);
}

// ---------- 갱신 ----------

// 갱신 요청 (본인 관리자). 만료 30일 이내에만 가능하며, 요청 기한은 현재 임기 만료 시각이다 (D1).
export async function requestRenewal(actorId: number, reason: string): Promise<RequestRow> {
  await settleExpired();
  const id = await db.transaction(async (tx) => {
    await User.lockUsersForUpdate(tx, [actorId], false);
    const me = await User.findTermState(tx, actorId);
    if (!me || me.role !== "ADMIN") throw new AppError(403, "Insufficient role", "FORBIDDEN_ROLE");
    if (me.remainingSec > RENEWAL_WINDOW_DAYS * 24 * 60 * 60) {
      throw new AppError(409, "Renewal is available only within 30 days of expiry", "RENEWAL_WINDOW_CLOSED");
    }
    let created: number;
    try {
      created = await AdminRequest.insert(tx, {
        type: "RENEWAL",
        targetUserId: actorId,
        requestedBy: actorId,
        status: "PENDING",
        reason,
        expiresAt: me.adminExpiresAt ?? "",
      });
    } catch (err) {
      if (isDuplicate(err)) {
        throw new AppError(409, "A pending request already exists", "REQUEST_ALREADY_PENDING");
      }
      throw err;
    }
    await Log.insert(tx, {
      actor: { type: "USER", adminUserId: actorId },
      action: "ADMIN_RENEW_REQUEST",
      targetType: "USER",
      targetId: actorId,
      reason,
    });
    return created;
  });
  return getRequest(id);
}

// 갱신 승인·거절 공통 처리. 승인자는 요청자와 다른 활성 관리자여야 한다.
async function decideRenewal(
  approverId: number,
  requestId: number,
  decision: "APPROVED" | "REJECTED",
  reason: string,
): Promise<RequestRow> {
  await settleExpired();
  const outcome = await db.transaction(async (tx) => {
    const pre = await AdminRequest.findById(tx, requestId);
    if (!pre || pre.type !== "RENEWAL") throw new AppError(404, "Request not found");
    if (pre.requestedBy === approverId) {
      throw new AppError(403, "An administrator cannot approve their own renewal", "SELF_APPROVAL_FORBIDDEN");
    }
    // 승인자와 요청자 행을 관리자 행과 함께 잠근다 (권한 확인과 변경이 같은 잠금 안에서 일어난다)
    await User.lockUsersForUpdate(tx, [approverId, pre.requestedBy], true);
    const r = await lockRequestOrThrow(tx, requestId);
    if (r.type !== "RENEWAL") throw new AppError(404, "Request not found");
    if (r.requestedBy === approverId) {
      throw new AppError(403, "An administrator cannot approve their own renewal", "SELF_APPROVAL_FORBIDDEN");
    }
    assertPending(r, "Request has expired");
    const approver = await User.findTermState(tx, approverId);
    if (!approver || approver.role !== "ADMIN") throw new AppError(403, "Insufficient role", "FORBIDDEN_ROLE");
    const requester = await User.findTermState(tx, r.requestedBy);
    if (r.expired || !requester || requester.role !== "ADMIN") {
      await expireRequest(tx, r);
      return "EXPIRED" as const;
    }
    if (decision === "APPROVED") {
      await grantAdminRole(tx, {
        userId: r.requestedBy,
        actor: { type: "USER", adminUserId: approverId },
        action: "ADMIN_RENEW_APPROVE",
        reason,
      });
      await setDecided(tx, requestId, "APPROVED", approverId);
    } else {
      await setDecided(tx, requestId, "REJECTED", approverId);
      await Log.insert(tx, {
        actor: { type: "USER", adminUserId: approverId },
        action: "ADMIN_RENEW_REJECT",
        targetType: "USER",
        targetId: r.requestedBy,
        reason,
      });
    }
    return decision;
  });
  if (outcome === "EXPIRED") throw new AppError(409, "Request has expired", "REQUEST_EXPIRED");
  return getRequest(requestId);
}

// 갱신 승인: 승인 시각부터 6개월, 잔여 임기 누적 없음 (D3)
export function approveRenewal(approverId: number, requestId: number, reason: string): Promise<RequestRow> {
  return decideRenewal(approverId, requestId, "APPROVED", reason);
}

export function rejectRenewal(approverId: number, requestId: number, reason: string): Promise<RequestRow> {
  return decideRenewal(approverId, requestId, "REJECTED", reason);
}

// ---------- 목록 ----------

// 목록도 기한 정리를 먼저 적용해, 화면에 기한이 지난 PENDING이 남지 않게 한다
export async function listRequests(filter: {
  status?: RequestRow["status"];
  type?: RequestRow["type"];
  limit: number;
  offset: number;
}): Promise<{ items: RequestListItem[]; total: number }> {
  await settleExpired();
  const [items, total] = await Promise.all([AdminRequest.list(filter), AdminRequest.count(filter)]);
  return { items, total };
}
