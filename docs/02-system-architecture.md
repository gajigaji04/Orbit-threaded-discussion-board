# 02. 시스템 아키텍처

## 1. 시스템 구성

| 영역     | 기술                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------- |
| Frontend | React 18, Vite 8, TypeScript (strict), react-router-dom 7, axios, TanStack Query 5, Tailwind CSS 4 |
| Backend  | Node.js, Express 4, TypeScript (strict, CommonJS 빌드), Zod 4, helmet, cors                        |
| ORM·DB   | Drizzle ORM (mysql2), MySQL 8.x                                                                    |
| 인증     | 세션 쿠키 (`orbit_sid`) + CSRF 헤더. bcryptjs로 비밀번호 해싱. JWT는 쓰지 않는다                   |

단일 저장소(`frontend/` + `backend/`)다. 두 폴더는 각자 `package.json`을 가지고 따로 실행한다. 개발 시에는 Vite(기본 :3000)가 `/api`를 Express(기본 :5000)로 프록시한다. 포트는 `frontend/.env`(`.env.example` 참고)의 `FRONTEND_PORT`, `BACKEND_PORT`로 바꾸며, `BACKEND_PORT`는 루트 `.env`의 `PORT`와 같아야 한다. 백엔드는 프론트엔드 빌드를 서빙하지 않는다. 상태는 `GET /health`(프로세스 생존)와 `GET /ready`(DB 연결과 필수 스키마)로 확인한다. DB가 꺼져도 프로세스는 뜨고 `/ready`만 503이 된다. 프론트엔드 운영 배포 방식은 아직 정하지 않았다.

## 2. 아키텍처

```mermaid
flowchart TD
    A[사용자 브라우저] --> B[React SPA]
    B -->|/api, 쿠키 + X-CSRF-Token| C[Express]
    C --> M[미들웨어: loadSession, csrfGuard]
    M --> D[Routes]
    D --> G[Guard: requireAuth, requireActive, requireRole]
    G --> E[Controllers]
    E --> S[Services]
    S --> F[Models]
    F --> H[(MySQL)]
    S --> L[(admin_action_logs)]
```

## 3. 계층별 책임

| 계층             | 위치                                     | 책임                                                                                                                                                                                     |
| ---------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes           | `backend/src/routes/`                    | 경로와 미들웨어(검증, 권한, `asyncHandler`) 연결                                                                                                                                         |
| Middleware       | `backend/src/middleware/`                | 세션 로딩(`loadSession`), CSRF 검사(`csrfGuard`), 인증·정지·역할 검사, 입력 검증(`validateBody`, `validatePagination`), 앞뒤 공백 정리(`normalize`), 비회원 도배 방지(`guestWriteLimit`) |
| Controllers      | `backend/src/controllers/`               | HTTP 입출력만 담당. 요청 값을 꺼내 서비스에 넘기고 응답을 보낸다                                                                                                                         |
| Services         | `backend/src/services/`                  | 업무 규칙: 상태 검사, 404·409 판단, 작성자 확인(`ownership.ts`), 관리자 임기·지명·감사 로그                                                                                              |
| Models           | `backend/src/models/`                    | Drizzle 쿼리와 데이터 접근. 응답 컬럼 목록(공개 응답에 이메일·비밀번호 해시 제외)                                                                                                        |
| Schemas          | `backend/src/schemas/`                   | Zod 입력 스키마 (타입 → 길이 → 형식 순서)                                                                                                                                                |
| Config·DB        | `backend/src/config/`, `backend/src/db/` | 환경 변수 검증, MySQL 연결, Drizzle 스키마                                                                                                                                               |
| Client API       | `frontend/src/api.ts`                    | axios 인스턴스 하나. CSRF 헤더 부착, 401 처리                                                                                                                                            |
| Client 서버 상태 | `frontend/src/queries/`                  | TanStack Query 훅 (게시글, 인증, 관리자, 게시판, 알림, 신고, 회원)                                                                                                                       |
| Client 인증 상태 | `frontend/src/auth/`                     | 세션 상태, 관리자 접근 판정 (`adminAccess`)                                                                                                                                              |

## 4. 요청 처리 흐름

1. 브라우저가 `/api/...`로 요청한다. 상태 변경 요청(`POST`·`PUT`·`DELETE`)에는 `X-CSRF-Token` 헤더가 붙는다.
2. `loadSession`이 `orbit_sid` 쿠키의 토큰을 해시해 `sessions`에서 찾고, 사용자의 역할·상태·토큰 버전을 **DB에서 읽어** `req.auth`에 담는다.
3. `csrfGuard`가 세션이 있는 상태에서 상태 변경 요청의 CSRF 토큰을 확인한다.
4. 라우트가 입력을 Zod로 검증한다 (`validateBody`).
5. 가드가 권한을 확인한다: `requireAuth`(로그인), `requireActive`(정지·탈퇴 차단), `requireRole("ADMIN")`(관리자 라우터 전체).
6. 컨트롤러가 검증된 값을 서비스에 넘긴다.
7. 서비스가 규칙을 적용하고, 모델을 통해 DB를 읽거나 쓴다. 관리자 변경은 같은 트랜잭션에서 대상 변경과 `admin_action_logs` 기록을 함께 한다.
8. 결과를 JSON으로 응답한다. 오류는 `AppError`로 던지고, 공통 에러 핸들러가 `{ error, code? }` 형식으로 바꾼다.

### 비회원 작성과 식별자 처리

- 비회원 글·댓글은 닉네임과 비밀번호(bcrypt 해시)로 쓴다. 원본 IP는 저장하지 않고 HMAC 값(`guest_ip_hmac`)과 부분 IP(`guest_ip_masked`)만 둔다. 도배 방지 키도 IP의 HMAC 값이다 (1분에 3회, 메모리).
- 탈퇴 회원의 이메일·아이디는 HMAC 값으로 30일 차단한다. 해시와 로그인 계정 제한 키는 DB 콜레이션 가중치(`WEIGHT_STRING`) 기준으로 계산해 UNIQUE 비교와 맞춘다 (`services/identifierKey.ts`, docs/10 3-9절). HMAC 키(`IDENTIFIER_HMAC_KEY`)가 없거나 32자 미만이면 서버가 기동하지 않는다.

### 세션과 CSRF 흐름

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant S as Express
    participant DB as MySQL
    B->>S: POST /api/auth/login {email, password}
    S->>DB: 사용자 조회, bcrypt 비교, 정지·탈퇴 확인
    S->>DB: sessions 행 생성 (토큰 해시, csrf_token)
    S-->>B: Set-Cookie orbit_sid (HttpOnly) + {user, csrfToken, adminTerm}
    B->>S: POST /api/posts + X-CSRF-Token
    S->>DB: 세션 해시 조회, 역할·상태·token_version 확인
    S-->>B: 201 Post
```

- 로그인 응답의 `csrfToken`은 클라이언트 메모리에만 두고, 새로고침 뒤에는 `GET /api/auth/me`로 다시 받는다.
- 정지·탈퇴·강등·비밀번호 변경 시 `token_version`이 올라가 기존 세션이 즉시 무효가 된다.

## 5. 관리자 계층

- 관리자 기능은 `/api/admin/*`에 모인다 (`adminRoutes.ts`). 라우터 단위로 로그인, 정지 차단, `ADMIN` 역할을 한꺼번에 건다.
- 지명 대상 본인의 수락·거절만 관리자 라우터 밖(`/api/admin-nominations/:id/...`)에 둔다. 권한이 없는 회원도 응답해야 하기 때문이다.
- 관리자 서비스는 `adminMember`, `adminContent`, `adminRequest`, `adminTerm`, `adminOverview`, `adminLog`로 나뉜다. 신고 처리는 `report`, 콘텐츠 삭제 이력은 `admin_action_logs`(docs/10 3-15절)가 기준이다.
- 임기 규칙: 6개월, 만료 30일 전부터 갱신 요청, 다른 관리자의 승인으로 연장, 지명 수락 기한 14일.
- 마지막 관리자 보호: 활성 관리자가 0명이 되는 요청은 행을 잠근 뒤 개수를 확인해 409로 막는다.
- 운영자 CLI(`npm run admin:create`)는 활성 관리자가 0명일 때만 관리자를 지정하거나 복구한다 (`services/adminCli.ts`).

## 6. 클라이언트 구조

- 라우팅: `App.tsx`. 공개 페이지(홈, 게시판·게시글, 글쓰기, 검색, 알림, 프로필, 로그인·가입, 소개, 연락처)와 관리자 페이지(`pages/admin/`: 대시보드, 회원, 콘텐츠, 신고, 지명·갱신, 임기, 로그)를 나눈다.
- 관리자 화면은 `AdminGuard`로 보호한다. 판정은 `auth/access.ts`의 `adminAccess`가 한다 (확인 중, 로그인 안 됨, 관리자, 지명 대상, 정지, 탈퇴).
- 서버 상태는 TanStack Query로 쓴다. 인증 상태는 `["auth", "me"]`, 관리자 데이터는 `["admin", ...]` 키를 쓴다.
- 401 응답은 `notifyUnauthorized`로 알린다. `/auth/*` 요청의 401은 "로그인 안 됨"이므로 알리지 않는다.
- 스타일은 Tailwind 유틸리티 클래스를 쓰고, 여러 곳에서 쓰는 묶음은 `ui/classes.ts`에 둔다.

## 7. 배포 방식

- `frontend`에서 `npm run build`: `frontend/build` 생성 (배포 방식 미정)
- `backend`에서 `npm start`: `dist`를 먼저 빌드(`prestart`)한 뒤 `node dist/server.js` 실행 (API만)
- 운영 환경에서는 `NODE_ENV`를 `production`(기본값)으로 두고 HTTPS 뒤에서 실행한다. 세션 쿠키에 `Secure`가 붙는다.
- CORS는 credentials를 쓰지 않는다. 같은 출처에서 쓰는 것을 전제로 한다.
