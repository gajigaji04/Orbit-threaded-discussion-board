# 06. 개발 가이드

## 1. 요구 사항

| 도구 | 버전 | 비고 |
| --- | --- | --- |
| Node.js | 20 이상 (`.nvmrc`는 24) | 개발 서버는 `tsx watch` 사용 |
| npm | Node 설치에 포함 | |
| MySQL | 8.x | 로컬 또는 원격 |

## 2. 저장소 준비

```bash
git clone https://github.com/gajigaji04/Bit-Universe.git
cd Bit-Universe
```

> 프로젝트명은 Orbit이지만 원격 저장소 이름은 아직 `Bit-Universe`다. 저장소 이름은 별도 결정 사항이며, 실제 원격 주소는 `git remote -v`로 확인한다.

## 3. 환경 변수

`.env.example`을 복사해 프로젝트 루트에 `.env`를 만든다.

```bash
cp .env.example .env
```

| 키 | 기본값 (코드 기준) | 설명 |
| --- | --- | --- |
| `PORT` | `5000` | 백엔드 포트 |
| `DB_HOST` | `localhost` | MySQL 호스트 |
| `DB_PORT` | `3306` | MySQL 포트 |
| `DB_USER` | `root` | MySQL 사용자 |
| `DB_PASSWORD` | (빈 값) | MySQL 비밀번호 |
| `DB_NAME` | `orbit` | 데이터베이스 이름. DB 자체는 서버가 만들지 않는다 (5절 참고) |

> `.env`에는 비밀번호가 들어가므로 커밋하지 않는다 (`.gitignore`에 포함).
> 기본값은 Orbit 전환 후 `orbit`이다. 기존 로컬 DB `bit_universe`의 데이터는 자동으로 옮겨지지 않는다. 보존이 필요하면 `.env`에 `DB_NAME=bit_universe`를 명시하거나 덤프 후 복원한다.

## 4. 의존성 설치

```bash
npm run install:all
```

루트와 `client/`의 `npm install`을 한 번에 실행한다.

## 5. DB 준비와 마이그레이션

스키마는 서버가 만들지 않는다. Drizzle 마이그레이션(`server/drizzle/`)으로 만든다.

```bash
# (선택) Docker로 MySQL 실행. 3306이 이미 쓰이면 DB_PORT_HOST=3307을 지정하고 .env의 DB_PORT도 맞춘다
docker compose up -d

# 빈 DB에 스키마 생성 (DB 자체가 있어야 한다)
npm run db:migrate
```

- `db:migrate`는 아직 적용되지 않은 마이그레이션만 실행한다. 이미 적용된 DB에서 다시 실행해도 기존 테이블과 데이터는 바뀌지 않는다.
- 기존 로컬 DB에 테이블만 있고 마이그레이션 기록이 없다면, 기록만 남기는 baseline 스크립트를 쓴다 (`DB_NAME=orbit`에서만 실행됨): `npm run db:baseline`
- 서버 시작 시 테이블이 없으면 `테이블 없음` 메시지와 함께 종료된다.

## 6. 개발 서버 실행

터미널 두 개를 사용한다.

```bash
# 터미널 1 — 백엔드 (http://localhost:5000)
npm run dev

# 터미널 2 — 프론트엔드 (http://localhost:3000)
npm run client
```

- 서버 시작 시 MySQL 연결과 서비스 테이블(`users`, `posts`, `comments`) 존재를 확인한다. 실패하면 프로세스가 종료된다.
- 정상 시 콘솔에 `✅ MySQL 연결 성공!`이 출력된다.

## 7. 프로덕션 빌드 및 실행

```bash
npm run build   # client/build 생성
npm start       # 서버를 server/dist로 빌드한 뒤 실행 (http://localhost:5000)
```

- 빌드 결과가 있으면 Express가 SPA 정적 파일과 `index.html` fallback을 함께 서빙한다.

## 8. 확인 방법

```bash
# 서버 연결 확인
curl http://localhost:5000/api/data

# 게시글 작성
curl -X POST http://localhost:5000/api/posts \
  -H "Content-Type: application/json" \
  -d "{\"title\":\"테스트\",\"content\":\"본문\"}"

# 목록 조회
curl http://localhost:5000/api/posts
```

## 9. 테스트와 검사

```bash
npm test              # 클라이언트 테스트 (Vitest, client/src의 *.test.ts(x))
npm run test:server   # 서버 특성 테스트 (orbit_test DB 사용, 마이그레이션 기반)
npm run typecheck     # 서버 TypeScript 타입 검사
npm run lint          # 서버 ESLint
```

- 서버 특성 테스트는 `orbit_test` DB만 사용한다. 다른 DB는 쓰지 않는다.
- 특성 테스트는 현재 API 응답을 기록한다. 승인된 입력 검증 규칙으로 응답이 바뀌는 케이스는 테스트 이름에 `CHANGE`로 표시되어 있다.

## 10. 자주 겪는 문제

| 증상 | 원인 및 해결 |
| --- | --- |
| `❌ MySQL 연결 실패` | `.env`의 `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_PORT` 확인. MySQL 서비스가 켜져 있는지 확인 |
| 프론트에서 `게시글을 불러오지 못했습니다` | 백엔드가 5000 포트에서 실행 중인지 확인. 개발 서버의 `/api` 프록시는 `client/vite.config.ts`의 `server.proxy`를 따른다 |
| 프로덕션에서 흰 화면 | `npm run build`를 다시 실행했는지 확인. Vite 빌드는 인라인 스크립트를 만들지 않으므로 helmet CSP(`script-src self`)와 충돌하지 않는다 |
| 회원 가입 시 409 | 같은 아이디 또는 이메일이 이미 있다 |
| `Invalid JSON body` 400 | 요청 본문이 올바른 JSON 형식인지 확인. `Content-Type: application/json` 헤더 필요 |
| `테이블 없음` 으로 서버가 시작되지 않음 | `npm run db:migrate`를 실행한다 |

## 11. 작업 흐름 권장

1. 변경 범위에 맞는 문서(`docs/`)와 `CLAUDE.md`를 먼저 확인한다.
2. 서버 기능은 라우트 → 컨트롤러 → 모델 순서로 추가하고, 라우트는 `asyncHandler`로 감싼다.
3. 프론트 API 호출은 `client/src/api.ts`에 추가하고, 서버 상태는 `client/src/queries/posts.ts`의 훅으로 쓴다. 컴포넌트에서 axios를 직접 부르지 않는다.
4. `npm run build`로 프로덕션 빌드가 깨지지 않는지 확인한다.
5. 커밋 메시지는 기존 규칙을 따른다 (예: `feat: ...`, `docs: ...`).
