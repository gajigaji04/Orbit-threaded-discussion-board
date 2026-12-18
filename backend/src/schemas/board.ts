// 게시판 만들기 입력 검증 (2026-12-17). 검사 순서: 필수값 → 타입 → 길이 → 형식. 회원과 비회원 모두 쓴다.
import { z } from "zod";
import { charCount, presentOrMissing } from "./common";

export const createBoardPresence = z.object({
  name: presentOrMissing("name is required"),
});

export const createBoardBody = z.object({
  name: z
    .string({ error: "name must be a string" })
    .refine((s) => s.trim() !== "", { message: "name must not be blank" })
    .refine((s) => charCount(s) <= 50, { message: "name must be 50 characters or fewer" }),
  description: z
    .unknown()
    .optional()
    .refine((v) => v === undefined || v === null || typeof v === "string", { message: "description must be a string" })
    .refine((v) => typeof v !== "string" || charCount(v) <= 200, {
      message: "description must be 200 characters or fewer",
    }),
  nickname: z
    .unknown()
    .optional()
    .refine((v) => v === undefined || v === null || typeof v === "string", { message: "nickname must be a string" })
    .refine((v) => typeof v !== "string" || charCount(v) <= 50, { message: "nickname must be 50 characters or fewer" }),
});
