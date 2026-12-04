// 서버 린트 설정. 서버는 TypeScript(server/src)이고, 테스트와 설정 파일은 JavaScript다.
// 클라이언트(client/)는 자체 설정 client/eslint.config.js를 쓴다 (아래 ignores 참고).
const js = require("@eslint/js");
const globals = require("globals");
const tseslint = require("typescript-eslint");

module.exports = [
  {
    ignores: ["client/**", "node_modules/**", "build/**", "server/dist/**"],
  },
  ...tseslint.configs.recommended.map((cfg) => ({
    ...cfg,
    files: ["server/src/**/*.ts"],
  })),
  {
    files: ["server/src/**/*.ts"],
    languageOptions: {
      parserOptions: { project: "./server/tsconfig.json" },
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: ["error", "always"],
    },
  },
  {
    files: ["server/test/**/*.js", "server/src/**/*.js", "eslint.config.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: { ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: ["error", "always"],
    },
  },
];
