// 보관 기간(30일, Q2 확정 2026-12-19)이 지난 데이터 정리 스크립트. 규칙은 services/purge.ts.
// - 기본은 dry-run: 지울 건수만 출력하고 아무것도 바꾸지 않는다.
// - 실제 삭제는 --execute를 붙여야 한다: npm run db:purge -- --execute
// - bit_universe DB에서는 실행을 거부한다 (CLAUDE.md). 운영에서 주기 실행 방식은 배포 형태와 함께 정한다 (Phase 5).
// - 접속 정보와 행 내용은 출력하지 않는다. 건수만 출력한다.
import "../config/env";
import { pool, DB_NAME } from "../config/db";
import { countPurgeable, purgeExpired, type PurgeCounts } from "../services/purge";

const LABELS: Record<keyof PurgeCounts, string> = {
  posts: "게시글 물리 삭제 (댓글·좋아요·알림은 CASCADE)",
  comments: "댓글 물리 삭제",
  commentsBlanked: "댓글 본문 비움 (남는 답글이 있는 부모)",
  sessions: "만료 세션 삭제",
  notifications: "읽은 알림 삭제",
};

function print(title: string, counts: PurgeCounts): void {
  console.log(title);
  for (const key of Object.keys(LABELS) as (keyof PurgeCounts)[]) {
    console.log(`  ${LABELS[key]}: ${counts[key]}`);
  }
}

async function main(): Promise<void> {
  if (DB_NAME === "bit_universe") throw new Error("bit_universe DB에서는 실행하지 않습니다");
  const execute = process.argv.includes("--execute");
  console.log(`대상 DB: ${DB_NAME}, 보관 기간 30일 (DB 시각 기준)`);
  if (!execute) {
    print("[dry-run] 정리 대상 건수 (변경 없음). 실제 삭제는 --execute", await countPurgeable());
    return;
  }
  print("[execute] 정리 결과", await purgeExpired());
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
