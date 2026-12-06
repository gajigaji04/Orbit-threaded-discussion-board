import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// 포트 설정은 frontend/.env 또는 셸 환경 변수로 바꾼다 (.env.example 참고).
// 이 값들은 Vite 설정(Node)에서만 읽고, VITE_ 접두사가 없으므로 브라우저 번들에는 들어가지 않는다.
export default defineConfig(({ mode }) => {
  // 설정 폴더(frontend/)에서 npm run으로 실행하므로 현재 폴더의 .env를 읽는다 (Node 타입 없이 동작하도록 process를 쓰지 않는다)
  const env = loadEnv(mode, ".", "");
  const frontendPort = Number(env.FRONTEND_PORT || 3000);
  const backendPort = Number(env.BACKEND_PORT || 5000);

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: frontendPort,
      // 모든 주소(IPv4 127.0.0.1, IPv6 ::1)에서 받는다. 기본값은 localhost의 IPv6만 열려 127.0.0.1이 안 열린다.
      host: true,
      // 지정한 포트가 이미 쓰이면 다른 포트로 넘어가지 않고 실패한다 (프록시·문서의 포트와 어긋나지 않게)
      strictPort: true,
      // /api 요청은 백엔드(저장소 루트 .env의 PORT와 같은 값이어야 한다)로 넘긴다
      proxy: { "/api": `http://localhost:${backendPort}` },
    },
    // 빌드 결과는 frontend/build. 백엔드는 이 폴더를 서빙하지 않는다 (배포 방식은 별도 결정)
    build: {
      outDir: "build",
    },
    // 테스트 러너는 Vitest (Phase 3 승인 Q3)
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.ts"],
    },
  };
});
