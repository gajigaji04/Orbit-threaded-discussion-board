// Drizzle Kit 설정. 이 폴더(backend/)에서 실행한다. generate는 DB 연결이 필요 없다.
// migrate, push 등 DB에 쓰는 명령은 이 파일에 연결 정보를 넣지 않고, 전용 스크립트에서 다룬다.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "mysql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
