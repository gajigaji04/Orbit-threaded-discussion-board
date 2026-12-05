import { z } from "zod";
import { presentOrMissing } from "./common";

const CREATE_REQUIRED = "postId and content are required";
const UPDATE_REQUIRED = "content is required";

const contentSchema = z.string({ error: "content must be a string" });

// 필수값 (생성): postId는 기존과 같이 falsy를 누락으로 본다
export const createCommentPresence = z.object({
  postId: z.any().refine(Boolean, { message: CREATE_REQUIRED }),
  content: presentOrMissing(CREATE_REQUIRED),
});

// 대댓글 부모 (선택). 없음 또는 null이면 최상위 댓글. 양의 정수(숫자 또는 숫자 문자열)만 허용한다 (타입 → 형식)
const parentIdRule = z.any().superRefine((v, ctx) => {
  if (v === undefined || v === null) return;
  const ok = (typeof v === "number" && Number.isInteger(v) && v > 0) || (typeof v === "string" && /^[1-9]\d*$/.test(v));
  if (!ok) {
    ctx.addIssue({
      code: "custom",
      message: "parentId must be a positive integer",
      params: { code: "INVALID_PARENT_ID" },
    });
  }
});

export const createCommentBody = z.object({ content: contentSchema, parentId: parentIdRule.optional() });

// 필수값 (수정)
export const updateCommentPresence = z.object({
  content: presentOrMissing(UPDATE_REQUIRED),
});

export const updateCommentBody = z.object({ content: contentSchema });
