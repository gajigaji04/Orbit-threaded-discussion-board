import { NextFunction, Request, Response } from "express";
import { ZodType } from "zod";
import { AppError } from "../utils/AppError";
import { paginationQuery, toPagination } from "../schemas/pagination";

// Zod issue에 실어 둔 오류 코드 (refine의 params.code). 없으면 undefined.
function issueCode(issue: unknown): string | undefined {
  return (issue as { params?: { code?: string } }).params?.code;
}

// 검증 단계를 순서대로 적용한다. 첫 번째 실패의 메시지를 400으로 반환한다.
// 새로 추가한 오류는 issue.params.code를 함께 반환한다 (기존 오류 응답은 { error }만 유지).
// req.body는 바꾸지 않는다 (Zod의 출력은 필드를 제거할 수 있으므로, 컨트롤러는 원본 값을 쓴다).
export function validateBody(...stages: ZodType[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const body = req.body ?? {};
    for (const stage of stages) {
      const result = stage.safeParse(body);
      if (!result.success) {
        const issue = result.error.issues[0];
        const code = issueCode(issue);
        res.status(400).json(code ? { error: issue.message, code } : { error: issue.message });
        return;
      }
    }
    next();
  };
}

// GET /api/posts?authorId= : 작성자 필터. 있으면 양의 정수여야 한다 (잘못된 값은 400 INVALID_AUTHOR_ID)
// 목록 정렬 (좋아요 정책): latest(기본) 또는 popular. 다른 값은 400 INVALID_SORT
export function validatePostSort(req: Request, res: Response, next: NextFunction): void {
  const value = req.query.sort;
  if (value === undefined) {
    res.locals.sort = "latest";
    next();
    return;
  }
  if (value !== "latest" && value !== "popular") {
    next(new AppError(400, "sort must be latest or popular", "INVALID_SORT"));
    return;
  }
  res.locals.sort = value;
  next();
}

// 검색어 q (제목·본문 검색). 없으면 검색하지 않는다. 있으면 앞뒤 공백을 뺀 뒤 2자 이상 100자 이하 (400 INVALID_QUERY)
export function validatePostSearch(req: Request, res: Response, next: NextFunction): void {
  const value = req.query.q;
  if (value === undefined) {
    next();
    return;
  }
  if (typeof value !== "string") {
    next(new AppError(400, "q must be a single string", "INVALID_QUERY"));
    return;
  }
  const term = value.trim();
  const length = [...term].length; // 글자 수 기준 (한글은 한 글자)
  if (length < 2 || length > 100) {
    next(new AppError(400, "q must be 2 to 100 characters", "INVALID_QUERY"));
    return;
  }
  res.locals.q = term;
  next();
}

export function validateAuthorFilter(req: Request, res: Response, next: NextFunction): void {
  const value = req.query.authorId;
  if (value === undefined) {
    next();
    return;
  }
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    next(new AppError(400, "authorId must be a positive integer", "INVALID_AUTHOR_ID"));
    return;
  }
  res.locals.authorId = Number(value);
  next();
}

// 목록 쿼리(page, limit)를 검증하고 res.locals.pagination에 계산 결과를 넣는다
export function validatePagination(req: Request, res: Response, next: NextFunction): void {
  const result = paginationQuery.safeParse(req.query);
  if (!result.success) {
    const issue = result.error.issues[0];
    next(new AppError(400, issue.message, issueCode(issue)));
    return;
  }
  res.locals.pagination = toPagination(req.query);
  next();
}

// 경로의 숫자 ID 검사 (2026-12-18 승인: 숫자 ID 검증). 양의 정수이고 INT 범위 안이어야 한다. 아니면 400 INVALID_ID
// router.param과 함께 쓴다. 기존 A4 계약(`/posts/abc` → 404)은 이 승인으로 400으로 바뀐다.
const MAX_INT_ID = 2147483647;
export function validateIdParam(_req: Request, _res: Response, next: NextFunction, value: string, name: string): void {
  const n = /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(n) || n > MAX_INT_ID) {
    next(new AppError(400, `${name} must be a positive integer`, "INVALID_ID"));
    return;
  }
  next();
}
