# 05. 디렉토리 구조

```text
orbit/
├── frontend/                      # React SPA (Vite + TypeScript)
│   ├── index.html
│   ├── vite.config.ts           # /api 프록시 (FRONTEND_PORT·BACKEND_PORT, 기본 :3000 → :5000), 빌드 출력 frontend/build. 포트는 frontend/.env.example 참고
│   └── src/
│       ├── main.tsx             # 진입점
│       ├── App.tsx              # QueryClientProvider, 라우트 정의
│       ├── api.ts               # axios 인스턴스, CSRF 헤더, 401 처리, 모든 API 호출
│       ├── types.ts             # 서버 응답 타입
│       ├── auth/                # 세션 상태(session.ts), 관리자 접근 판정(access.ts)
│       ├── components/          # 공통 UI (Header, Footer, PostTable, Pager, SortTabs, LikeButton, ReportButton, NotificationLink, BoardCreateForm, comments/)
│       │   └── admin/           # AdminGuard, AdminUi
│       ├── pages/               # 화면
│       │   ├── Home, Posts, PostDetail, Write, Search, Notifications, Profile, Login, Signup, About, Contact, NotFound
│       │   └── admin/           # 로그인, 대시보드, 회원, 회원 상세, 콘텐츠, 신고, 지명·갱신, 임기, 로그
│       ├── queries/             # TanStack Query 훅 (posts, auth, admin, boards, notifications, reports, users)
│       ├── lib/                 # QueryClient 설정 (queryClient.ts)
│       ├── ui/                  # Tailwind 클래스 묶음 (classes.ts)
│       ├── utils/               # 날짜·페이지네이션·오류 메시지·작성자 표시·관리자 표시·댓글 트리·마크다운 도구·로그인 후 복귀
│       └── index.css
├── backend/                      # Express + TypeScript (strict), 자체 package.json
│   ├── package.json             # 백엔드 의존성과 스크립트 (npm run dev는 이 폴더에서)
│   ├── eslint.config.js, drizzle.config.ts
│   ├── tsconfig.json
│   ├── src/
│   │   ├── server.ts            # 앱 설정, 라우터 마운트, 에러 핸들러 (API만 제공, 프론트엔드 빌드는 서빙하지 않음)
│   │   ├── config/              # env.ts (환경 변수 검증), db.ts (MySQL 풀, DB 이름)
│   │   ├── db/                  # schema.ts (Drizzle 스키마), client.ts (Drizzle 인스턴스)
│   │   ├── routes/              # 경로 정의와 미들웨어 연결
│   │   │   ├── authRoutes, postRoutes, commentRoutes, userRoutes, boardRoutes, reportRoutes, notificationRoutes, healthRoutes
│   │   │   └── adminRoutes.ts   # /api/admin 라우터 + 지명 응답 라우터
│   │   ├── middleware/          # auth.ts (세션, CSRF, 인증·정지·역할), validate.ts (입력 검증), normalize.ts (앞뒤 공백), guestWriteLimit.ts (비회원 도배 방지)
│   │   ├── controllers/         # HTTP 입출력
│   │   ├── services/            # 업무 규칙 (게시글·댓글·회원·인증, 게시판, 신고, 알림, 관리자 임기·지명·감사 로그, 작성자 표시, 식별자 키)
│   │   ├── models/              # Drizzle 쿼리와 응답 변환
│   │   ├── schemas/             # Zod 입력 스키마
│   │   ├── scripts/             # migrate.ts, db-baseline.ts, db-purge.ts (보관 기간 정리), admin-create.ts (운영자 CLI)
│   │   └── utils/               # AppError, asyncHandler, cookie, rateLimiter, security, identifier (차단 해시), ipMask (부분 IP), likeEscape
│   ├── drizzle/                 # 마이그레이션 SQL (0000~0015)와 meta/ 스냅샷
│   ├── test/                    # 서버 특성·권한·동시성 테스트 (node:test, orbit_test 전용)
│   └── dist/                    # 서버 빌드 결과 (git 제외)
├── docs/                        # 프로젝트 및 설계 문서 (01~16)
├── .github/workflows/ci.yml     # CI (lint, typecheck, build, 서버·클라이언트 테스트, MySQL 서비스)
├── docker-compose.yml           # 로컬 MySQL 8.0 (선택)
├── .nvmrc                       # Node 24
├── .env.example                 # 환경 변수 템플릿 (.env는 커밋하지 않음)
├── .prettierrc.json, .prettierignore  # Prettier (printWidth 120)
├── .git-blame-ignore-revs       # blame에서 건너뛸 서식 일괄 커밋
├── package.json                 # Prettier와 install:all만
├── TODO.md                      # 진행 체크리스트
├── TODO-ops.md                  # 운영·법무 대기 작업
└── README.md
```

## 주요 디렉토리

| 경로                       | 역할                                                  |
| -------------------------- | ----------------------------------------------------- |
| `frontend/src/pages/`      | 페이지별 화면 (관리자 화면은 `pages/admin/`)          |
| `frontend/src/queries/`    | 서버 상태 훅. 컴포넌트에서 axios를 직접 부르지 않는다 |
| `frontend/src/api.ts`      | 모든 API 호출 함수가 모이는 곳                        |
| `backend/src/routes/`      | 경로와 미들웨어 연결                                  |
| `backend/src/middleware/`  | 세션·CSRF·권한·입력 검증                              |
| `backend/src/controllers/` | HTTP 입출력만 처리                                    |
| `backend/src/services/`    | 업무 규칙과 트랜잭션                                  |
| `backend/src/models/`      | DB 쿼리                                               |
| `backend/src/schemas/`     | Zod 입력 스키마                                       |
| `backend/src/db/`          | Drizzle 스키마 (기준)                                 |
| `backend/drizzle/`         | 실제 DDL 마이그레이션                                 |
| `backend/test/`            | 서버 테스트 (24개 파일, `npm run test:server`)        |
| `docs/`                    | 프로젝트 문서                                         |

> 클라이언트 테스트는 `frontend/src`의 `*.test.ts(x)` 파일로 두고 `npm test`로 실행한다.
