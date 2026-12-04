// 관리자 컨트롤러 공통 입력 도우미. 검증은 라우트와 schemas/에서 끝나 있으며, 여기서는 값을 꺼내기만 한다.
import { Request } from "express";
import type { ZodType } from "zod";
import { AppError } from "../utils/AppError";

export function idParam(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, "id must be a positive integer");
  return id;
}

export function parseQuery<T>(schema: ZodType<T>, query: unknown): T {
  const result = schema.safeParse(query);
  if (!result.success) throw new AppError(400, result.error.issues[0].message);
  return result.data;
}
