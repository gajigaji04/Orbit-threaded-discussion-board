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

export const createCommentBody = z.object({ content: contentSchema });

// 필수값 (수정)
export const updateCommentPresence = z.object({
  content: presentOrMissing(UPDATE_REQUIRED),
});

export const updateCommentBody = z.object({ content: contentSchema });
