# 02. 시스템 아키텍처

## 구성 요소

```
┌─────────────────────┐      HTTP /api       ┌─────────────────────┐      SQL       ┌──────────┐
│  Browser (React SPA)│ ───────────────────▶ │  Express (server)   │ ─────────────▶ │  MySQL   │
│  client/            │ ◀─────────────────── │  server/            │ ◀───────────── │  8.x     │
└─────────────────────┘        JSON          └─────────────────────┘   mysql2/pool  └──────────┘
```

| 계층 | 기술 | 위치 |
| --- | --- | --- |
| 프레젠테이션 | React 18, react-router-dom 6, react-icons (CRA, CSS 파일) | `client/src` |
| HTTP 클라이언트 | axios (baseURL `/api`) | `client/src/api.js` |
| 웹 서버 / API | Express 4, cors, helmet, express.json | `server/server.js` |
| 라우팅 | Express Router | `server/routes/*` |
| 비즈니스 처리 | 컨트롤러 (요청 검증, 응답 코드 결정) | `server/controllers/*` |
| 데이터 접근 | mysql2/promise 커넥션 풀 (limit 10) | `server/models/*`, `server/config/db.js` |
| 데이터베이스 | MySQL 8.x, utf8mb4 | `server/db/schema.sql` |

## 서버 요청 흐름

```
Request
  → cors / helmet / express.json
  → /api 라우터 (postRoutes → commentRoutes → userRoutes)
  → asyncHandler
  → controller (검증, 404/400 판단)
  → model (pool.query, 파라미터 바인딩)
  → JSON 응답
```

- 정의되지 않은 `/api/*` 경로는 `404 { "error": "Not Found" }`를 반환한다.
- 처리되지 않은 에러는 `server/server.js`의 공통 에러 핸들러가 처리한다.
  - JSON 파싱 실패 → 400
  - `ER_DUP_ENTRY` → 409
  - 그 외 → 500 (`console.error`로 로그)

## 서버 시작 순서

1. `.env` 로드 (`dotenv`, 프로젝트 루트)
2. `initDatabase()` 실행
   - `CREATE DATABASE IF NOT EXISTS` (utf8mb4)
   - `schema.sql` 실행 (`multipleStatements: true`)
3. 성공 시 `app.listen(PORT)`, 실패 시 로그 출력 후 `process.exit(1)`

## 프론트엔드 라우팅과 데이터 흐름

- `App.js`가 `BrowserRouter`와 레이아웃(Header, Sidebar, Footer)을 구성한다.
- Sidebar 열림/닫힘 상태는 `App`의 `useState`로 관리한다.
- 페이지는 `useEffect`에서 `api.js` 함수를 호출하고, 결과를 로컬 state에 저장한다.
- 전역 상태 라이브러리는 사용하지 않는다.

## 개발 환경

```
브라우저 :3000  ──(CRA proxy)──▶  Express :5000  ──▶  MySQL :3306
```

- `client/package.json`의 `proxy` 설정으로 `/api` 요청이 `http://localhost:5000`에 전달된다.

## 프로덕션 환경

```
npm run build   →  client/build/ 생성
npm start       →  Express :5000
                   ├─ /api/*   : REST API
                   └─ /*       : client/build (정적 파일) + index.html fallback
```

- `client/build`가 있을 때만 정적 파일을 서빙한다.
- helmet의 CSP가 인라인 스크립트를 막기 때문에 `client/.env.production`에서 `INLINE_RUNTIME_CHUNK=false`를 설정한다.

## 보안 현황

| 항목 | 현재 상태 |
| --- | --- |
| 보안 헤더 | helmet 기본값 적용 |
| CORS | `cors()` 기본값 (모든 출처 허용) |
| SQL 인젝션 | 파라미터 바인딩(`?`) 사용 |
| 비밀번호 | bcrypt 해시 저장, 응답 제외 |
| 인증/인가 | 미구현 |
| 요청 속도 제한 | 미구현 |
