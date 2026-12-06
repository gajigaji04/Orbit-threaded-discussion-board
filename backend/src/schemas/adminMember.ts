// 관리자 회원·콘텐츠 API 입력 검증 (검사 순서: 필수값 → 타입 → 길이 → 형식 → 값 범위).
import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

const DURATIONS = ["1D", "7D", "30D", "INDEFINITE"] as const;
const DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

// 정지 사유: 2자 이상 500자 이하 (docs/10 3-2절)
const suspendReason = z
  .string({ error: "reason must be a string" })
  .refine((s) => s.trim() !== "", { message: "reason is required" })
  .refine((s) => charCount(s.trim()) >= 2, { message: "reason must be at least 2 characters" })
  .refine((s) => charCount(s) <= 500, { message: "reason must be 500 characters or fewer" });

export const suspendPresence = z.object({ reason: presentOrMissing("reason is required") });

// 기간은 프리셋(duration) 또는 종료일(until) 중 하나만 준다
export const suspendBody = z
  .object({
    reason: suspendReason,
    duration: z.unknown().optional(),
    until: z.unknown().optional(),
  })
  .superRefine((b, ctx) => {
    const hasDuration = b.duration !== undefined && b.duration !== null;
    const hasUntil = b.until !== undefined && b.until !== null;
    if (!hasDuration && !hasUntil) {
      ctx.addIssue({ code: "custom", message: "duration or until is required", path: ["duration"] });
    } else if (hasDuration && hasUntil) {
      ctx.addIssue({ code: "custom", message: "provide only one of duration or until", path: ["until"] });
    } else if (hasDuration && !(DURATIONS as readonly unknown[]).includes(b.duration)) {
      ctx.addIssue({ code: "custom", message: "duration is invalid (1D, 7D, 30D, INDEFINITE)", path: ["duration"] });
    } else if (hasUntil && typeof b.until !== "string") {
      ctx.addIssue({ code: "custom", message: "until must be a string", path: ["until"] });
    } else if (hasUntil && !DATETIME.test(b.until as string)) {
      ctx.addIssue({ code: "custom", message: "until must be a datetime (YYYY-MM-DD HH:MM:SS)", path: ["until"] });
    }
  });

const searchText = (name: string, max: number) =>
  z
    .string({ error: `${name} must be a string` })
    .optional()
    .refine((v) => v === undefined || charCount(v) <= max, { message: `${name} must be ${max} characters or fewer` });

export const memberListQuery = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "WITHDRAWN"], { error: "status is invalid" }).optional(),
  role: z.enum(["USER", "ADMIN"], { error: "role is invalid" }).optional(),
  q: searchText("q", 50),
});

export const candidateQuery = z.object({ q: searchText("q", 50) });

export const deleteFilter = z.enum(["ALL", "ACTIVE", "DELETED"], { error: "status is invalid" }).optional();

export const postListQuery = z.object({
  status: deleteFilter,
  q: searchText("q", 200),
});

const POSITIVE_INT = /^[1-9]\d*$/;

export const commentListQuery = z.object({
  postId: z
    .string({ error: "postId must be a string" })
    .optional()
    .refine((v) => v === undefined || POSITIVE_INT.test(v), { message: "postId must be a positive integer" }),
  status: deleteFilter,
});
