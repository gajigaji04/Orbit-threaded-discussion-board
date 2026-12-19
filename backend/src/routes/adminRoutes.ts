// 관리자 라우트. /api/admin 아래는 라우터 단위로 로그인, 정지 차단, ADMIN 역할을 검사한다 (docs/10 2-4절).
// 지명 대상자의 응답(수락·거절)은 권한이 없는 회원도 해야 하므로 별도 라우터로 두고, 정지 여부는 서비스가 409로 판정한다.
import express from "express";
import * as adminController from "../controllers/adminController";
import * as adminMemberController from "../controllers/adminMemberController";
import * as adminContentController from "../controllers/adminContentController";
import * as adminOverviewController from "../controllers/adminOverviewController";
import * as reportController from "../controllers/reportController";
import { resolveReportBody, resolveReportPresence } from "../schemas/report";
import asyncHandler from "../utils/asyncHandler";
import { requireActive, requireAuth, requireRole } from "../middleware/auth";
import { validateBody, validatePagination } from "../middleware/validate";
import { nominationBody, nominationPresence, optionalReasonBody, reasonBody, reasonPresence } from "../schemas/admin";
import { suspendBody, suspendPresence } from "../schemas/adminMember";

export const adminRouter = express.Router();
adminRouter.use(requireAuth, requireActive, requireRole("ADMIN"));

adminRouter.post(
  "/admin-nominations",
  validateBody(nominationPresence, nominationBody),
  asyncHandler(adminController.nominate),
);
adminRouter.get("/admin-requests", validatePagination, asyncHandler(adminController.listRequests));
adminRouter.post(
  "/admin-requests/:id/cancel",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminController.cancelRequest),
);
adminRouter.post(
  "/admin-requests/:id/approve",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminController.approveRenewal),
);
adminRouter.post(
  "/admin-requests/:id/reject",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminController.rejectRenewal),
);
adminRouter.post(
  "/admin-renewals",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminController.requestRenewal),
);
adminRouter.get("/action-logs", asyncHandler(adminController.listLogs));

// 신고 처리 큐 (2026-12-17 구현). 처리는 DELETE_CONTENT 또는 DISMISS와 사유가 필요하다
adminRouter.get("/reports", validatePagination, asyncHandler(reportController.listReports));
adminRouter.post(
  "/reports/:id/resolve",
  validateBody(resolveReportPresence, resolveReportBody),
  asyncHandler(reportController.resolveReport),
);

// 대시보드·회원·콘텐츠 관리 (docs/10 2-10절). 모든 라우트는 위 router 설정(로그인, 정지 차단, ADMIN)을 거친다.
adminRouter.get("/dashboard", asyncHandler(adminOverviewController.dashboard));
adminRouter.get("/users", validatePagination, asyncHandler(adminMemberController.listMembers));
adminRouter.get("/users/:id", asyncHandler(adminMemberController.getMember));
adminRouter.post(
  "/users/:id/suspend",
  validateBody(suspendPresence, suspendBody),
  asyncHandler(adminMemberController.suspend),
);
adminRouter.post(
  "/users/:id/unsuspend",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminMemberController.unsuspend),
);
adminRouter.post(
  "/users/:id/demote",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminMemberController.demote),
);
adminRouter.get("/nomination-candidates", asyncHandler(adminMemberController.nominationCandidates));
adminRouter.get("/posts", validatePagination, asyncHandler(adminContentController.listPosts));
adminRouter.post(
  "/posts/:id/delete",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminContentController.deletePost),
);
adminRouter.post(
  "/posts/:id/restore",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminContentController.restorePost),
);
adminRouter.get("/comments", validatePagination, asyncHandler(adminContentController.listComments));
adminRouter.post(
  "/comments/:id/delete",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminContentController.deleteComment),
);
adminRouter.post(
  "/comments/:id/restore",
  validateBody(reasonPresence, reasonBody),
  asyncHandler(adminContentController.restoreComment),
);

export const nominationResponseRouter = express.Router();
nominationResponseRouter.post(
  "/admin-nominations/:id/accept",
  requireAuth,
  asyncHandler(adminController.acceptNomination),
);
nominationResponseRouter.post(
  "/admin-nominations/:id/reject",
  requireAuth,
  validateBody(optionalReasonBody),
  asyncHandler(adminController.rejectNomination),
);
