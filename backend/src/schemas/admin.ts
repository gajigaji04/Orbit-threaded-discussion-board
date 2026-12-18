// 관리자 작업 입력 검증 (검사 순서: 필수값 → 타입 → 길이 → 형식). 사유는 모든 관리자 변경 요청에 필수다 (CLAUDE.md).
import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

const REASON_REQUIRED = "reason is required";

const reasonRule = z
  .string({ error: "reason must be a string" })
  .refine((s) => s.trim() !== "", { message: REASON_REQUIRED })
  .refine((s) => charCount(s) <= 500, { message: "reason must be 500 characters or fewer" });

export const reasonPresence = z.object({
  reason: presentOrMissing(REASON_REQUIRED),
});

export const reasonBody = z.object({
  reason: reasonRule,
});

export const nominationPresence = z.object({
  userId: presentOrMissing("userId and reason are required"),
  reason: presentOrMissing("userId and reason are required"),
});

export const nominationBody = z.object({
  userId: z
    .number({ error: "userId must be a number" })
    .refine(Number.isInteger, { message: "userId must be an integer" })
    .refine((n) => n > 0, { message: "userId must be a positive integer" }),
  reason: reasonRule,
});

// 지명 거절은 사유가 선택이다. 주어지면 문자열이어야 하고 500자 이하다.
export const optionalReasonBody = z.object({
  reason: z
    .unknown()
    .optional()
    .refine((v) => v === undefined || v === null || typeof v === "string", {
      message: "reason must be a string",
    })
    .refine((v) => typeof v !== "string" || charCount(v) <= 500, {
      message: "reason must be 500 characters or fewer",
    }),
});

const POSITIVE_INT = /^[1-9]\d*$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/;

const positiveIntParam = (name: string) =>
  z
    .string()
    .optional()
    .refine((v) => v === undefined || POSITIVE_INT.test(v), { message: `${name} must be a positive integer` });

const datetimeParam = (name: string) =>
  z
    .string()
    .optional()
    .refine((v) => v === undefined || DATETIME.test(v), {
      message: `${name} must be a datetime (YYYY-MM-DD HH:MM:SS)`,
    });

export const logsQuery = z.object({
  adminId: positiveIntParam("adminId"),
  targetId: positiveIntParam("targetId"),
  cursor: positiveIntParam("cursor"),
  targetType: z.enum(["USER", "POST", "COMMENT"], { error: "targetType must be USER, POST or COMMENT" }).optional(),
  action: z
    .string()
    .optional()
    .refine((v) => v === undefined || charCount(v) <= 40, { message: "action must be 40 characters or fewer" }),
  from: datetimeParam("from"),
  to: datetimeParam("to"),
  limit: z
    .string()
    .optional()
    .refine((v) => v === undefined || POSITIVE_INT.test(v), { message: "limit must be a positive integer" }),
});

export const requestsQuery = z.object({
  status: z
    .enum(["PENDING", "ACCEPTED", "REJECTED", "APPROVED", "CANCELLED", "EXPIRED"], {
      error: "status is invalid",
    })
    .optional(),
  type: z.enum(["NOMINATION", "RENEWAL"], { error: "type is invalid" }).optional(),
});
