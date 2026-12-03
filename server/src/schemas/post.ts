import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

const REQUIRED = "title and content are required";

// 빈 값 차단 (docs/13 D6): 앞뒤 공백을 제거한 결과가 빈 문자열이면 차단. 저장 값은 변형하지 않는다.
const notBlank = (field: "title" | "content") => ({
  message: `${field} must not be blank`,
  params: { code: field === "title" ? "TITLE_BLANK" : "CONTENT_BLANK" },
});

const titleSchema = z
  .string({ error: "title must be a string" })
  .refine((s) => charCount(s) <= 200, { message: "title must be 200 characters or fewer" })
  .refine((s) => s.trim() !== "", notBlank("title"));

const contentSchema = z
  .string({ error: "content must be a string" })
  .refine((s) => s.trim() !== "", notBlank("content"));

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
