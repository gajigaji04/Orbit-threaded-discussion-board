// 클라이언트 린트 설정 (React + Hooks + TypeScript). 서버 설정은 루트 eslint.config.js가 맡는다.
// 루트 설정은 frontend/**를 무시하고, 이 파일은 frontend/ 안의 파일만 본다.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["build/**", "node_modules/**"] },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      react,
      "react-hooks": reactHooks,
    },
    settings: {
      react: { version: "18.3" },
    },
    rules: {
      // React 17+ JSX 변환을 쓰므로 React import가 필요 없다
      ...react.configs.recommended.rules,
      ...react.configs["jsx-runtime"].rules,
      // 훅 규칙
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // TypeScript가 타입을 검사하므로 prop-types는 끈다
      "react/prop-types": "off",
      eqeqeq: ["error", "always"],
    },
  },
  {
    // 테스트 파일은 Vitest 전역(describe, test, expect, vi)을 쓴다
    files: ["**/*.test.{ts,tsx}", "src/test/**/*.ts"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.vitest },
    },
  },
  {
    // 설정 파일은 Node에서 실행된다
    files: ["*.config.{js,ts}", "eslint.config.js"],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
);
