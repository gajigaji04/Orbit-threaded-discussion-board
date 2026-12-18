// 운영자 CLI: 관리자 최초 생성과 0명 상태 복구 (npm run admin:create). 공개 가입으로는 관리자가 될 수 없다.
// 사용법:
//   npm run admin:create -- --email <이메일> --reason "<사유>"
//     [--unsuspend]        정지된 계정을 풀고 복구할 때 (사유 필수)
//     [--set-password]     비밀번호를 바꿀 때만. 값은 ORBIT_ADMIN_PASSWORD (12자 이상)
// 실행 조건과 정책은 docs/10 2-9-7-1절 (활성 관리자 0명일 때만, 탈퇴 계정 불가, 비밀번호 기본 미변경).
// - 비밀번호는 환경변수로만 받는다 (명령행 인자는 셸 기록에 남기 때문).
// - 대상 DB는 DB_NAME 설정을 따른다. 테스트는 DB_NAME=orbit_test로만 실행한다.
import "../config/env";
import bcrypt from "bcryptjs";
import { pool, DB_NAME } from "../config/db";
import { ADMIN_MIN_PASSWORD_LENGTH } from "../services/userService";
import { cliGrant } from "../services/adminCli";
import { charCount } from "../schemas/common";

const REASON_MAX = 500;

function argValue(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  return idx >= 0 ? argv[idx + 1] : undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const email = argValue(argv, "--email");
  const reason = argValue(argv, "--reason");
  const unsuspend = argv.includes("--unsuspend");
  const setPassword = argv.includes("--set-password");

  if (!email) throw new Error("--email 값이 필요합니다");
  if (!reason || reason.trim() === "") throw new Error("--reason 값이 필요합니다 (사유 필수)");
  if (charCount(reason) > REASON_MAX) throw new Error(`--reason은 ${REASON_MAX}자 이하여야 합니다`);

  let passwordHash: string | null = null;
  if (setPassword) {
    const password = process.env.ORBIT_ADMIN_PASSWORD ?? "";
    if (charCount(password) < ADMIN_MIN_PASSWORD_LENGTH) {
      throw new Error(
        `--set-password를 쓰려면 ORBIT_ADMIN_PASSWORD가 ${ADMIN_MIN_PASSWORD_LENGTH}자 이상이어야 합니다`,
      );
    }
    passwordHash = await bcrypt.hash(password, 10);
  }

  const id = await cliGrant({ email, reason: reason.trim(), unsuspend, passwordHash });
  console.log(
    `✅ 관리자 지정 완료 (database: ${DB_NAME}, user id: ${id}, 임기 6개월${setPassword ? ", 비밀번호 변경" : ""}${unsuspend ? ", 정지 해제" : ""})`,
  );
}

main()
  .catch((e: Error) => {
    console.error("❌ 관리자 지정 실패:", e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
