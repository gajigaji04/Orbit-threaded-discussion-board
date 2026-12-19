# 06. 개발 가이드

## 1. 요구 사항

| 도구    | 버전                    | 비고                         |
| ------- | ----------------------- | ---------------------------- |
| Node.js | 20 이상 (`.nvmrc`는 24) | 개발 서버는 `tsx watch` 사용 |
| npm     | Node 설치에 포함        |                              |
| MySQL   | 8.x                     | 로컬 또는 원격               |

## 2. 저장소 준비

```bash
git clone https://github.com/gajigaji04/Orbit-threaded-discussion-board.git
cd Orbit-threaded-discussion-board
```

> 원격 저장소는 `gajigaji04/Orbit-threaded-discussion-board`이다 (2026-12-18 확인, 옛 이름 `Bit-Universe`는 GitHub가 리디렉션한다). 실제 원격 주소는 `git remote -v`로 확인한다.

## 3. 환경 변수

`.env.example`을 복사해 프로젝트 루트에 `.env`를 만든다.

```bash
cp .env.example .env
```

| 키                      | 기본값 (코드 기준) | 설명                                                                                                                                                       |
| ----------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                  | `5000`             | 백엔드 포트                                                                                                                                                |
| `DB_HOST`               | `localhost`        | MySQL 호스트                                                                                                                                               |
| `DB_PORT`               | `3306`             | MySQL 포트                                                                                                                                                 |
| `DB_USER`               | `root`             | MySQL 사용자                                                                                                                                               |
| `DB_PASSWORD`           | (빈 값)            | MySQL 비밀번호                                                                                                                                             |
| `DB_NAME`               | `orbit`            | 데이터베이스 이름. DB 자체는 서버가 만들지 않는다 (5절 참고)                                                                                               |
| `NODE_ENV`              | `production`       | `.env.example`은 `development`로 둔다. `development`·`test`가 아니면 세션 쿠키에 `Secure`가 붙는다                                                         |
| `DB_SSL`                | `true`             | DB 연결 TLS. 로컬 MySQL에서 TLS를 쓰지 않으면 `false`                                                                                                      |
| `DB_SSL_CA`             | (없음)             | 서버 인증서 검증용 CA 파일 경로 (선택). 없으면 검증 없이 암호화만 한다                                                                                     |
| `GUEST_WRITE_LIMIT_MAX` | `3`                | 비회원 글·댓글 도배 방지: IP당 1분에 허용하는 횟수                                                                                                         |
| `IDENTIFIER_HMAC_KEY`   | (필수)             | 재가입 차단·IP 해시용 HMAC 비밀키, 32자 이상. 없거나 짧으면 서버가 기동하지 않는다. 생성 예: `openssl rand -hex 32`. 값은 저장소·DB·로그에 기록하지 않는다 |

> `.env`에는 비밀번호가 들어가므로 커밋하지 않는다 (`.gitignore`에 포함).
> 기본값은 Orbit 전환 후 `orbit`이다. 기존 로컬 DB `bit_universe`의 데이터는 자동으로 옮겨지지 않는다. 보존이 필요하면 `.env`에 `DB_NAME=bit_universe`를 명시하거나 덤프 후 복원한다.
> 로컬 개발에서 `NODE_ENV=production`으로 두고 `http://localhost`로 접속하면 브라우저가 `Secure` 쿠키를 저장하지 않아 로그인이 유지되지 않는다. 로컬에서는 `NODE_ENV=development`를 쓴다.

## 4. 의존성 설치

```bash
cd backend && npm install
cd ../frontend && npm install
```

백엔드와 프론트엔드는 각자 폴더의 `package.json`으로 설치한다. 루트의 `npm run install:all`은 두 폴더와 루트(Prettier)를 한 번에 설치한다.

## 5. DB 준비와 마이그레이션

스키마는 서버가 만들지 않는다. Drizzle 마이그레이션(`backend/drizzle/`)으로 만든다.

```bash
# (선택) Docker로 MySQL 실행. 3306이 이미 쓰이면 DB_PORT_HOST=3307을 지정하고 .env의 DB_PORT도 맞춘다
docker compose up -d

# 빈 DB에 스키마 생성 (DB 자체가 있어야 한다, backend/ 폴더에서 실행)
cd backend && npm run db:migrate
```

- `db:migrate`는 아직 적용되지 않은 마이그레이션만 실행한다. 이미 적용된 DB에서 다시 실행해도 기존 테이블과 데이터는 바뀌지 않는다.
- 마이그레이션 목록 (`backend/drizzle/meta/_journal.json`, 2026-12-18 기준 16개):

  | 번호      | 내용                                                                                                    |
  | --------- | ------------------------------------------------------------------------------------------------------- |
  | 0000      | 초기 테이블 (users, posts, comments)                                                                    |
  | 0001      | 소프트 삭제(`deleted_at`)와 목록 인덱스                                                                 |
  | 0002·0003 | 인증·세션, 역할, 관리자 요청·임기·감사 로그                                                             |
  | 0004      | 탈퇴와 재가입 차단(`identifier_blocks`)                                                                 |
  | 0005      | 닉네임·자기소개                                                                                         |
  | 0006      | 대댓글(`comments.parent_id`)                                                                            |
  | 0007·0008 | 비회원 게시글, 부분 IP                                                                                  |
  | 0009      | 비회원 댓글 (`comments.guest_*`, `chk_comments_author`)                                                 |
  | 0010      | 게시판(`boards`, 기본 행 `free` 1개 INSERT), `posts.board_id` (기존 글은 1로 채워짐)                    |
  | 0011      | 좋아요(`post_likes`)                                                                                    |
  | 0012      | 신고(`reports`)                                                                                         |
  | 0013      | 게시판 쓰기 권한(`boards.write_role`), 공지 게시판(`notice`, id 2)                                      |
  | 0014      | 알림(`notifications`)                                                                                   |
  | 0015      | 사용자 게시판 생성 정보(`boards.creator_user_id`, `guest_nickname`, `guest_ip_hmac`, `guest_ip_masked`) |

- 인증·관리자 기능(로그인, 관리자 화면)은 0002·0003, 게시글 목록은 0010·0011이 적용되어야 동작한다. 빠져 있으면 해당 요청이 500을 주고 `/ready`가 `schema: missing`이다.
- **적용 판정 방식**: Drizzle 마이그레이터는 해시를 비교하지 않는다. `__drizzle_migrations`의 가장 큰 `created_at`보다 journal `when`이 큰 마이그레이션만 순서대로 실행한다. 따라서 중간 번호만 건너뛸 수 없다.
- **부분 적용 주의**: MySQL의 DDL은 문장마다 바로 커밋된다. 실행 도중 실패하면 앞 문장은 남고 이력 행은 없다. 그러면 다시 실행할 때 중복 컬럼 오류가 난다. 데이터가 있는 DB에는 실행 전에 **스키마와 데이터를 함께** 백업한다 (Workbench Data Export의 "Dump Structure and Data", 또는 `mysqldump`). 구조만 있는 백업으로는 데이터를 복구할 수 없다.
- 이력의 해시가 파일 해시와 달라도 영향은 없다. Windows에서 `core.autocrlf=true`이면 작업 폴더의 `.sql`이 CRLF가 되어 해시가 바뀐다 (내용은 같음).
- 기존 로컬 DB에 테이블만 있고 마이그레이션 기록이 없다면, 기록만 남기는 baseline 스크립트를 쓴다 (`DB_NAME=orbit`에서만 실행됨): `npm run db:baseline`
- 보관 기간(30일)이 지난 데이터 정리: `npm run db:purge` (dry-run, 건수만 출력), 실제 삭제는 `npm run db:purge -- --execute`. 삭제 전 DB 백업을 먼저 한다. `bit_universe`에서는 실행되지 않는다 (docs/10 6-1절)
- 서버 시작 시 테이블이 없어도 프로세스는 뜬다. `/ready`가 503을 주고 누락된 항목은 서버 로그에 남는다. 마이그레이션을 실행하면 `/ready`가 200으로 돌아온다.

## 6. 개발 서버 실행

터미널 두 개를 사용한다.

```bash
# 터미널 1 — 백엔드 (backend/, http://localhost:5000)
cd backend && npm run dev

# 터미널 2 — 프론트엔드 (frontend/, http://localhost:3000)
cd frontend && npm run dev
```

- 포트 변경: 백엔드는 루트 `.env`의 `PORT`(기본 5000)를 쓴다. 프론트엔드는 `frontend/.env.example`을 `frontend/.env`로 복사해 `FRONTEND_PORT`(기본 3000)와 `BACKEND_PORT`(기본 5000)를 정한다. `BACKEND_PORT`는 백엔드 `PORT`와 같아야 한다. Vite 설정은 시작할 때만 읽으므로 값을 바꾸면 프론트엔드를 다시 띄운다.
- 백엔드 상태는 백엔드 포트에서 직접 확인한다 (기본 5000). `GET /health`는 프로세스 생존(항상 200), `GET /ready`는 DB 연결과 필수 스키마를 확인해 정상이면 200, 아니면 503이다.
- 서버 시작은 DB 연결에 기대지 않는다. 구성 오류(필수 환경변수 누락, 잘못된 값)만 시작을 막는다. DB 연결과 스키마는 `/ready`가 요청마다 확인한다. `/ready`는 `backend/src/db/schema.ts`의 모든 테이블과 컬럼을 확인하므로, 마이그레이션이 빠지면 `schema: missing`(503)이 된다. 서버 시작은 막지 않으므로 해당 기능의 요청이 오류로 드러난다.
- 정상 시 콘솔에 `✅ MySQL 연결 성공!`이 출력된다.

## 7. 관리자 계정 만들기 (운영자 CLI)

공개 가입으로는 관리자가 되지 않는다. 처음 관리자를 지정하거나, 모든 관리자가 정지·만료되어 복구해야 할 때만 운영자 CLI를 쓴다.

```bash
npm run admin:create -- --email <이메일> --reason "<사유>"
```

| 옵션             | 설명                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------- |
| `--email`        | 대상 회원 이메일 (필수). 회원이 있어야 한다                                             |
| `--reason`       | 사유 (필수). 감사 로그에 남는다                                                         |
| `--unsuspend`    | 정지된 계정을 풀고 복구할 때 (사유 필수)                                                |
| `--set-password` | 비밀번호를 바꿀 때만. 값은 환경 변수 `ORBIT_ADMIN_PASSWORD`로 주며 12자 이상이어야 한다 |

- 활성 관리자가 0명일 때만 실행된다. 이미 활성 관리자가 있으면 `CLI_NOT_ALLOWED`로 거부하고, 지명 기능을 쓰라고 안내한다.
- 실행 기록은 `admin_action_logs`에 `actor_type = CLI`로 남는다.
- 비밀번호 값은 명령 인자로 넘기지 않고 환경 변수로만 받는다. 셸 히스토리에 남지 않도록 주의한다.
- PowerShell에서는 **작은따옴표**로 설정한다 (`$env:ORBIT_ADMIN_PASSWORD = '...'`). 큰따옴표 안의 `$이름`은 변수로 바뀌고 백틱은 이스케이프로 처리되어, 의도와 다른 비밀번호가 저장된다.
- 활성 관리자가 있으면 이 CLI가 거부되므로, 활성 관리자 본인의 비밀번호 재설정에는 쓸 수 없다. 현재 이 경우의 재설정 경로는 없다 (필요하면 별도 승인 후 추가).

## 8. 프로덕션 빌드 및 실행

```bash
cd frontend && npm run build   # frontend/build 생성 (배포 방식은 아직 미정)
cd backend && npm start         # dist를 빌드한 뒤 API 서버 실행 (http://localhost:5000)
```

- 백엔드는 프론트엔드 빌드를 서빙하지 않는다. 루트 `/` 요청은 404다.

## 9. 확인 방법

```bash
# 서버 연결 확인
curl http://localhost:5000/health
curl http://localhost:5000/ready

# 공개 목록 조회
curl http://localhost:5000/api/posts

# 로그인 (쿠키 파일 cookies.txt에 orbit_sid 저장, 응답의 csrfToken을 메모)
curl -c cookies.txt -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"gaji@example.com\",\"password\":\"plain-text\"}"

# 게시글 작성 (로그인 쿠키 + CSRF 헤더 필요)
curl -b cookies.txt -X POST http://localhost:5000/api/posts \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <로그인 응답의 csrfToken>" \
  -d "{\"title\":\"테스트\",\"content\":\"본문\"}"
```

## 10. 테스트와 검사

```bash
# backend/
npm run test:server   # 서버 테스트 (node:test, orbit_test DB 사용)
npm run typecheck     # 서버 TypeScript 타입 검사
npm run lint          # 서버 ESLint

# frontend/
npm test              # 클라이언트 테스트 (Vitest, src의 *.test.ts(x))
npm run lint          # 클라이언트 ESLint

# 루트
npm run format:check  # Prettier 검사 (printWidth 120). CI에서는 실행하지 않는다
```

- `test:server`는 `backend/test/`의 24개 파일을 순서대로 실행한다 (2026-12-18 기준 365건, 클라이언트는 185건). 목록은 `backend/package.json`의 `test:server` 스크립트를 본다.
- 서버 테스트는 `orbit_test` DB만 사용한다. 다른 DB(`orbit`, `bit_universe`)는 테스트에서 건드리지 않는다. DB 이름 확인 가드가 있다.
- 특성 테스트는 현재 API 응답을 기록한다. 승인된 입력 검증 규칙으로 응답이 바뀌는 케이스는 테스트 이름에 `CHANGE`로 표시되어 있다.
- 동시성 테스트(`*-concurrency`)는 같은 대상에 동시 요청을 보내 마지막 관리자 보호와 대기 요청 중복 방지를 확인한다.
- 클라이언트 테스트는 `api` 모듈을 모킹하거나 어댑터를 가로채며, 실제 네트워크를 쓰지 않는다.

## 11. 자주 겪는 문제

| 증상                                                            | 원인 및 해결                                                                                                                                                                                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/ready`가 503 (`database: unreachable`)                        | `.env`의 `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_PORT` 확인. MySQL 서비스가 켜져 있는지 확인. 복구되면 자동으로 200이 된다                                                                                                               |
| 프론트에서 `게시글을 불러오지 못했습니다`                       | 백엔드가 5000 포트에서 실행 중인지 확인. 개발 서버의 `/api` 프록시는 `frontend/vite.config.ts`의 `server.proxy`를 따른다                                                                                                                  |
| 로그인 후에도 로그인 상태가 안 유지됨 (localhost)               | `NODE_ENV=production`이면 `Secure` 쿠키가 HTTP에서 저장되지 않는다. `NODE_ENV=development`로 바꾼다                                                                                                                                       |
| 로그인 시 DB 오류 (unknown column, 테이블 없음)                 | 마이그레이션 0002·0003이 적용되지 않았다. `npm run db:migrate` 실행                                                                                                                                                                       |
| 게시글 목록(`GET /api/posts`) 500, 홈 피드가 비어 있음          | 0010(`posts.board_id`)·0011(`post_likes`) 미적용. `/ready`가 `schema: missing`인지 확인하고, 백업 후 `npm run db:migrate` 실행                                                                                                            |
| 로그인 400·401                                                  | 이메일 형식, 비밀번호 확인. 정지 계정이면 `ACCOUNT_SUSPENDED` (403). 401 `INVALID_CREDENTIALS`는 이메일 없음과 비밀번호 불일치를 구분하지 않는다. 서버 로그에도 남지 않으므로 입력값(도메인 오타, 한글 입력 모드, Caps Lock)부터 확인한다 |
| 로그인 429 `LOGIN_RATE_LIMITED`                                 | 잠시 기다린다 (`retryAfterSec`). 제한은 메모리에 있으므로 서버를 재시작하면 초기화된다                                                                                                                                                    |
| 글 작성·수정 시 403 `CSRF_INVALID`                              | 요청에 `X-CSRF-Token` 헤더가 없거나 로그인 세션과 다른 값이다. 다시 로그인한다                                                                                                                                                            |
| 관리자 화면에서 401·403                                         | 관리자 역할, 임기(`admin_expires_at`), 정지 여부 확인. 운영자 CLI는 9절 참고                                                                                                                                                              |
| 프로덕션에서 흰 화면                                            | `npm run build`를 다시 실행했는지 확인. Vite 빌드는 인라인 스크립트를 만들지 않으므로 helmet CSP(`script-src self`)와 충돌하지 않는다                                                                                                     |
| 서버가 시작하자마자 종료 (`IDENTIFIER_HMAC_KEY`)                | 루트 `.env`에 32자 이상의 `IDENTIFIER_HMAC_KEY`를 넣는다 (3절)                                                                                                                                                                            |
| 회원 가입 시 400 `USERNAME_INVALID_CHARS`·`EMAIL_INVALID_CHARS` | 아이디·이메일에 보이지 않는 문자(제로폭 공백, 서식·제어 문자, 이모지 조합 문자)가 있다. 빼고 다시 입력한다                                                                                                                                |
| 회원 가입 시 409                                                | 같은 아이디 또는 이메일이 이미 있다. 탈퇴 후 30일 안의 값(대소문자·악센트 변형 포함)도 409다                                                                                                                                              |
| `Invalid JSON body` 400                                         | 요청 본문이 올바른 JSON 형식인지 확인. `Content-Type: application/json` 헤더 필요                                                                                                                                                         |
| `/ready`가 503 (`schema: missing`)                              | `npm run db:migrate`를 실행한다. 누락 항목은 서버 로그의 `schema missing:` 줄에 있다                                                                                                                                                      |

## 12. 작업 흐름 권장

1. 변경 범위에 맞는 문서(`docs/`)와 `CLAUDE.md`를 먼저 확인한다.
2. 서버 기능은 라우트 → 컨트롤러 → 서비스 → 모델 순서로 추가하고, 라우트는 `asyncHandler`로 감싼다. 입력 스키마는 `backend/src/schemas/`에 둔다.
3. 프론트 API 호출은 `frontend/src/api.ts`에 추가하고, 서버 상태는 `frontend/src/queries/`의 훅으로 쓴다 (`posts`, `auth`, `admin`, `boards`, `notifications`, `reports`, `users`). 컴포넌트에서 axios를 직접 부르지 않는다.
4. 스키마를 바꿀 때는 `backend/src/db/schema.ts`와 함께 마이그레이션 파일을 만든다. `drizzle-kit push`는 기존 DB에 쓰지 않는다.
5. `backend/`에서 `npm run typecheck`, `npm run lint`, `npm run test:server`, `frontend/`에서 `npm run lint`, `npm test`, `npm run build`를 확인해 빌드가 깨지지 않는지 본다.
6. 커밋 메시지는 기존 규칙을 따른다 (예: `feat: ...`, `docs: ...`).
