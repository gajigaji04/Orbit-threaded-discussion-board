import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

const REQUIRED = "title and content are required";

const titleSchema = z
  .string({ error: "title must be a string" })
  .refine((s) => charCount(s) <= 200, { message: "title must be 200 characters or fewer" });

const contentSchema = z.string({ error: "content must be a string" });

// 1단계: 필수값 (생성)
export const createPostPresence = z.object({
  title: presentOrMissing(REQUIRED),
  content: presentOrMissing(REQUIRED),
});

// 2단계: 타입과 길이 (생성)
export const createPostBody = z.object({
  title: titleSchema,
  content: contentSchema,
});

// 수정: 제공한 필드만 검사한다 (미제공은 기존 값 유지)
export const updatePostBody = z.object({
  title: titleSchema.optional(),
  content: contentSchema.optional(),
});
