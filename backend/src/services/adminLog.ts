// 관리자 감사 로그 조회 (docs/10 7-5절). 최신순, cursor(이전 페이지 마지막 id) 기반 페이지네이션.
import * as Log from "../models/AdminActionLog";

export const LOG_PAGE_LIMIT = 50;

export async function listLogs(filter: Omit<Log.LogFilter, "limit"> & { limit?: number }) {
  const limit = Math.min(filter.limit ?? LOG_PAGE_LIMIT, 100);
  // 한 건 더 가져와서 다음 페이지가 있는지 판단한다
  const rows = await Log.list({ ...filter, limit: limit + 1 });
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
