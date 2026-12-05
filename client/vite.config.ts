import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 개발 서버(:3000)의 /api 요청은 Express(:5000)로 넘긴다 (CRA의 package.json proxy 대체)
  server: {
    port: 3000,
    // 모든 주소(IPv4 127.0.0.1, IPv6 ::1)에서 받는다. 기본값은 localhost의 IPv6만 열려 127.0.0.1:3000이 안 열린다.
    host: true,
    // 3000이 이미 쓰이면 다른 포트로 넘어가지 않고 실패한다 (프록시·문서의 포트와 어긋나지 않게)
    strictPort: true,
    proxy: { "/api": "http://localhost:5000" },
  },
  // 빌드 결과는 client/build. 서버(Express)가 이 폴더를 서빙한다
  build: {
    outDir: "build",
  },
  // 테스트 러너는 Vitest (Phase 3 승인 Q3)
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
