import { z } from "zod";
import { presentOrMissing } from "./common";
import { nicknameSchema, passwordField, passwordPresence, passwordSchema } from "./post";

const CREATE_REQUIRED = "postId and content are required";
const UPDATE_REQUIRED = "content is required";

const contentSchema = z.string({ error: "content must be a string" });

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

// ---------- 회원 댓글 (기존 계약) ----------

// 필수값 (생성): postId는 기존과 같이 falsy를 누락으로 본다
export const createCommentPresence = z.object({
  postId: z.any().refine(Boolean, { message: CREATE_REQUIRED }),
  content: presentOrMissing(CREATE_REQUIRED),
});

export const createCommentBody = z.object({ content: contentSchema, parentId: parentIdRule.optional() });

// 필수값 (수정)
export const updateCommentPresence = z.object({
  content: presentOrMissing(UPDATE_REQUIRED),
});

export const updateCommentBody = z.object({ content: contentSchema });

// ---------- 비회원 댓글 (docs/10 3-11절) ----------

// 비회원 작성 1단계: 필수값 (postId, 내용, 비밀번호). 닉네임은 선택
export const createGuestCommentPresence = z.object({
  postId: z.any().refine(Boolean, { message: CREATE_REQUIRED }),
  content: presentOrMissing(CREATE_REQUIRED),
  password: passwordPresence,
});

// 비회원 작성 2단계: 타입과 길이
export const createGuestCommentBody = z.object({
  content: contentSchema,
  // 닉네임은 선택이다. 비우면 서버가 "ㅇㅇ"으로 저장한다 (2026-12-17 확정)
  nickname: nicknameSchema.optional(),
  password: passwordSchema,
  parentId: parentIdRule.optional(),
});

// 수정: 비회원 댓글이면 password가 필요하다 (판정은 서비스). 회원 댓글은 password를 무시한다
export const updateCommentPasswordBody = z.object({
  content: contentSchema,
  password: passwordField.optional(),
});

// 삭제: 비회원 댓글이면 본문의 password가 필요하다
export const deleteCommentBody = z.object({ password: passwordField.optional() });

