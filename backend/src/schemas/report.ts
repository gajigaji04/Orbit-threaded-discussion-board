// 신고 입력 검증 (검사 순서: 필수값 → 타입 → 길이 → 형식). 2026-12-17 구현 (docs/10 신고 정책 제안값).
import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

export const REPORT_TARGET_VALUES = ["POST", "COMMENT"] as const;
export const REPORT_REASON_VALUES = ["SPAM", "ABUSE", "ILLEGAL", "OTHER"] as const;
export const RESOLVE_ACTIONS = ["DELETE_CONTENT", "DISMISS"] as const;

const REPORT_REQUIRED = "targetType, targetId and reason are required";

export const createReportPresence = z.object({
  targetType: presentOrMissing(REPORT_REQUIRED),
  targetId: presentOrMissing(REPORT_REQUIRED),
  reason: presentOrMissing(REPORT_REQUIRED),
});

export const createReportBody = z
  .object({
    targetType: z.enum(REPORT_TARGET_VALUES, { error: "targetType must be POST or COMMENT" }),
    targetId: z
      .number({ error: "targetId must be a number" })
      .refine(Number.isInteger, { message: "targetId must be an integer" })
      .refine((n) => n > 0, { message: "targetId must be a positive integer" }),
    reason: z.enum(REPORT_REASON_VALUES, { error: "reason must be SPAM, ABUSE, ILLEGAL or OTHER" }),
    detail: z
      .unknown()
      .optional()
      .refine((v) => v === undefined || v === null || typeof v === "string", { message: "detail must be a string" })
      .refine((v) => typeof v !== "string" || charCount(v) <= 300, {
        message: "detail must be 300 characters or fewer",
      }),
  })
  .refine((b) => b.reason !== "OTHER" || (typeof b.detail === "string" && b.detail.trim() !== ""), {
    message: "detail is required when reason is OTHER",
    path: ["detail"],
  });

export const resolveReportPresence = z.object({
  action: presentOrMissing("action and reason are required"),
  reason: presentOrMissing("action and reason are required"),
});

export const resolveReportBody = z.object({
  action: z.enum(RESOLVE_ACTIONS, { error: "action must be DELETE_CONTENT or DISMISS" }),
  reason: z
    .string({ error: "reason must be a string" })
    .refine((s) => s.trim() !== "", { message: "action and reason are required" })
    .refine((s) => charCount(s) <= 500, { message: "reason must be 500 characters or fewer" }),
});

// 관리자 목록 상태 필터
export const reportListQuery = z.object({
  status: z
    .enum(["OPEN", "RESOLVED", "DISMISSED", "ALL"], { error: "status must be OPEN, RESOLVED, DISMISSED or ALL" })
    .optional(),
});
