// 마지막 관리자 보호 (docs/10 2-7절). 4A에서는 본인 탈퇴에 적용하고,
// 4B의 강등·정지 API도 같은 함수를 재사용한다.
//
// 사용 규칙 (반드시 지킨다):
//   db.transaction(async (tx) => {
//     await assertNotLastActiveAdmin(tx, targetId); // 1. 활성 관리자 행을 잠그고 개수를 확인
//     ...상태 변경(탈퇴, 강등, 정지)...               // 2. 같은 트랜잭션에서 변경
//   });
// 개수 확인과 변경을 같은 트랜잭션에 두고 활성 관리자 행을 잠가야 동시 요청에서도 0명이 되지 않는다.
import type { Tx } from "../models/User";
import * as User from "../models/User";
import { AppError } from "../utils/AppError";

export async function assertNotLastActiveAdmin(tx: Tx, userId: number): Promise<void> {
  const activeAdminIds = await User.lockActiveAdminIds(tx);
  if (activeAdminIds.includes(userId) && activeAdminIds.length <= 1) {
    throw new AppError(409, "At least one active administrator must remain", "LAST_ADMIN");
  }
}
