# 🌌 Orbit

React + Express + MySQL 기반의 커뮤니티형 스레드 게시판 웹 애플리케이션입니다. 게시글과 댓글을 통해 사용자 간 소통을 지원하며, 로그인한 회원이 글과 댓글을 쓰고, 관리자가 회원과 콘텐츠를 관리합니다.

## ✨ 주요 기능

- 게시글 목록(페이지네이션), 상세 조회, 작성, 수정, 삭제 (소프트 삭제)
- 댓글 작성, 조회, 수정, 삭제 (소프트 삭제, 삭제된 댓글은 "삭제된 댓글입니다"로 표시)
- 회원 가입, 로그인·로그아웃 (세션 쿠키 + CSRF 토큰), 공개 프로필 조회, 본인 정보 수정 및 탈퇴
- 게시글과 댓글의 작성자 연결 (작성자 본인만 수정·삭제)
- 역할 `USER` / `ADMIN`, 관리자 임기(6개월), 지명·갱신 요청 (다른 관리자 승인)
- 관리자 화면: 대시보드, 회원 관리(정지·해제·강등), 게시글·댓글 소프트 삭제, 지명·갱신 요청 처리, 감사 로그 조회
- 운영자 CLI로 관리자 지정·복구 (활성 관리자가 없을 때만)
- bcrypt 기반 비밀번호 해싱, 공통 에러 처리와 Zod 기반 입력 검증
- React 기반 SPA와 Express 서버 연동

## 🛠 기술 스택

| 구분            | 기술                                                           |
| --------------- | -------------------------------------------------------------- |
| Frontend        | React 18, Vite 8, TypeScript (strict)                          |
| Server State    | TanStack Query 5                                               |
| Styling         | Tailwind CSS 4 (@tailwindcss/vite)                             |
| Client Test     | Vitest 5, Testing Library, jsdom                               |
| Routing         | React Router 7 (react-router-dom)                              |
| HTTP Client     | Axios                                                          |
| Icons           | react-icons                                                    |
| Backend         | Node.js, TypeScript (strict), Express 4                        |
| ORM             | Drizzle ORM (drizzle-kit 마이그레이션)                         |
| Validation      | Zod 4 (입력 검증, 환경변수 검증)                               |
| Database        | MySQL 8.x                                                      |
| DB Driver       | mysql2/promise                                                 |
| Security        | Helmet, CORS, bcryptjs, HttpOnly 세션 쿠키, CSRF 헤더          |
| Authentication  | 세션 쿠키(`orbit_sid`, DB에 해시 저장) + CSRF 토큰. JWT 미사용 |
| Version Control | Git, GitHub                                                    |

> 기술 스택은 실제 `package.json`과 구현 상태를 기준으로 유지합니다. 인증은 세션 방식이며 JWT는 쓰지 않습니다.

## 📁 프로젝트 구조

```text
orbit/
├── backend/                 # Express 백엔드 (TypeScript). 자체 package.json
│   ├── src/                 # routes → middleware → controllers → services → models
│   ├── drizzle/             # 마이그레이션 (0000~)
│   └── test/                # 서버 테스트 (node:test, orbit_test DB)
├── frontend/                # React 프론트엔드 (Vite + TypeScript). 자체 package.json
│   └── src/                 # 화면(pages), 관리자 화면(pages/admin), 서버 상태 훅(queries), 인증 상태(auth)
├── docs/                    # 프로젝트 및 설계 문서
├── .env.example             # 환경 변수 템플릿 (실제 .env는 저장소 루트에 둔다)
├── package.json             # 루트: Prettier와 전체 설치 스크립트만
└── README.md
```

자세한 구조는 [디렉토리 구조](docs/05-directory-structure.md)를 참고하세요.

## 🚀 시작하기

### 요구 사항

- Node.js 20 이상 (`.nvmrc`는 24)
- MySQL 8.x

### 1. 저장소 클론

```bash
git clone https://github.com/gajigaji04/Orbit-threaded-discussion-board.git
cd Orbit-threaded-discussion-board
```

### 2. 환경 변수 설정

프로젝트 루트의 `.env.example`을 참고해 `.env` 파일을 생성하고 MySQL 접속 정보를 설정합니다.

```env
PORT=5000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=orbit
NODE_ENV=development
```

- `NODE_ENV=development`로 두면 로컬 HTTP에서 세션 쿠키가 저장됩니다. 운영에서는 `production`(기본값)을 쓰고 HTTPS 뒤에서 실행합니다.
- 환경 변수 전체 목록은 [개발 가이드](docs/06-development-guide.md) 3절을 참고하세요.

### 3. 의존성 설치

백엔드와 프론트엔드는 각자 폴더에서 설치합니다.

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 4. 데이터베이스 스키마 적용

DB(`orbit`)는 미리 만들어져 있어야 합니다. 서버는 스키마를 만들지 않으며, 테이블이 없으면 서버는 뜨지만 `/ready`가 503을 줍니다. Drizzle 마이그레이션으로 테이블을 만듭니다.

```bash
cd backend
npm run db:migrate
```

- 로컬 MySQL 8.0을 Docker로 띄우려면 `docker compose up -d`를 사용할 수 있습니다 (`docker-compose.yml`, DB 이름 `orbit`).
- 기존 DB(`orbit`)에 이미 테이블이 있으면 `npm run db:baseline`으로 마이그레이션 기록만 남깁니다 (DDL 없음).
- 로그인과 관리자 기능은 마이그레이션 0002·0003이 필요합니다.

### 5. 관리자 지정 (선택)

공개 가입으로는 관리자가 되지 않습니다. 처음 관리자를 지정할 때는 운영자 CLI를 씁니다. 활성 관리자가 없을 때만 동작합니다.

```bash
npm run admin:create -- --email <이메일> --reason "<사유>"
```

옵션(`--unsuspend`, `--set-password`)과 자세한 조건은 [개발 가이드](docs/06-development-guide.md) 7절을 참고하세요.

### 6. 개발 서버 실행

백엔드와 프론트엔드는 각자 폴더에서 따로 띄웁니다. 포트는 각각 정해진 값을 씁니다.

터미널 1 — 백엔드 (`backend/`):

```bash
cd backend
npm run dev
```

터미널 2 — 프론트엔드 (`frontend/`):

```bash
cd frontend
npm run dev
```

- Backend API: http://localhost:5000/api (포트는 루트 `.env`의 `PORT`, 기본 5000)
- Backend 프로세스 상태: http://localhost:5000/health (항상 200)
- Backend DB·스키마 상태: http://localhost:5000/ready (정상 200, 아니면 503)
- Frontend: http://localhost:3000 (포트는 `frontend/.env`의 `FRONTEND_PORT`, 기본 3000. `/api` 요청은 `BACKEND_PORT`, 기본 5000으로 넘어간다)
- 포트를 바꾸려면 `frontend/.env.example`을 복사해 `frontend/.env`를 만든다. `BACKEND_PORT`는 루트 `.env`의 `PORT`와 같아야 한다. Vite 설정은 시작할 때만 읽으므로 바꾼 뒤 프론트엔드를 다시 띄운다.

### 7. 프로덕션 실행

```bash
cd backend
npm start
```

`npm start`는 `dist/`를 먼저 빌드한 뒤 API 서버만 실행합니다. 백엔드는 프론트엔드 빌드를 서빙하지 않습니다. 프론트엔드(`frontend/build`) 배포 방식은 아직 정하지 않았습니다.

### 8. 검사 및 테스트

```bash
# backend/
npm run typecheck
npm run lint
npm run test:server # 서버 테스트 (orbit_test DB 사용, orbit·bit_universe는 쓰지 않음)

# frontend/
npm run lint
npm test            # 클라이언트 테스트
```

실제 명령어와 포트는 각 폴더의 `package.json` 및 환경 설정을 기준으로 확인합니다.

## 📚 문서

| 문서                                                | 설명                                           |
| --------------------------------------------------- | ---------------------------------------------- |
| [프로젝트 개요](docs/01-project-overview.md)        | 프로젝트 목적, 요구사항, 주요 기능             |
| [시스템 아키텍처](docs/02-system-architecture.md)   | 계층 구조, 요청 흐름, 세션과 CSRF              |
| [ERD](docs/03-erd.md)                               | 데이터베이스 구조, 관계, 마이그레이션 이력     |
| [API 명세서](docs/04-api-specification.md)          | API 엔드포인트, 인증 조건, 오류 코드           |
| [디렉토리 구조](docs/05-directory-structure.md)     | 디렉토리와 주요 파일 설명                      |
| [개발 가이드](docs/06-development-guide.md)         | 환경 설정, 실행, 관리자 CLI, 테스트, 문제 해결 |
| [관리자·권한 계획](docs/10-admin-extension-plan.md) | 역할, 임기, 정지, 감사 로그 규칙               |

## 🧭 향후 개선 사항

- 본인 탈퇴 정책 검토 (현재 물리 삭제, 탈퇴 상태 방식으로 바꿀지 결정 필요)
- 답글(대댓글)과 답글 페이지네이션 (Phase 4C)
- 관리자 지명 요청 목록 페이지네이션
- 로그인 시도 제한의 저장소 이전 (현재 메모리 기반)
- 관리자 화면 브라우저 수동 검증
- API 테스트 및 통합 테스트 확대

## 👤 Contributors

- [@gajigaji04](https://github.com/gajigaji04)

## 📄 License

ISC License
