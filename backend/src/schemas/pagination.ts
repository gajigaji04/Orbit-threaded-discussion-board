// 목록 페이지네이션 쿼리 검증 (docs/13 D1, D2). offset 방식.
// 기본값: page 1, limit 20. 최대 limit 100. 잘못된 값은 400 (값을 보정하지 않는다).
import { z } from "zod";

const POSITIVE_INT = /^[1-9]\d*$/;

const pageParam = z
  .unknown()
  .optional()
  .superRefine((v, ctx) => {
    if (v === undefined) return;
    if (typeof v !== "string" || !POSITIVE_INT.test(v)) {
      ctx.addIssue({
        code: "custom",
        message: "page must be a positive integer",
        params: { code: "INVALID_PAGE" },
      });
    }
  });

const limitParam = z
  .unknown()
  .optional()
  .superRefine((v, ctx) => {
    if (v === undefined) return;
    const ok = typeof v === "string" && POSITIVE_INT.test(v) && Number(v) <= 100;
    if (!ok) {
      ctx.addIssue({
        code: "custom",
        message: "limit must be between 1 and 100",
        params: { code: "INVALID_LIMIT" },
      });
    }
  });

export const paginationQuery = z.object({
  page: pageParam,
  limit: limitParam,
});

export type Pagination = { page: number; limit: number; offset: number };

// 검증을 통과한 쿼리에서 페이지 정보를 계산한다 (미지정은 기본값)
export function toPagination(query: { page?: unknown; limit?: unknown }): Pagination {
  const page = typeof query.page === "string" ? Number(query.page) : 1;
  const limit = typeof query.limit === "string" ? Number(query.limit) : 20;
  return { page, limit, offset: (page - 1) * limit };
}
