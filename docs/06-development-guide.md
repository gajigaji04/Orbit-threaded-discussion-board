# 06. 개발 가이드

## 1. 요구 사항

| 도구 | 버전 | 비고 |
| --- | --- | --- |
| Node.js | 18.11 이상 | `node --watch` 사용 |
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
| `DB_NAME` | `orbit` | 데이터베이스 이름. 없으면 서버 시작 시 자동 생성 |

> `.env`에는 비밀번호가 들어가므로 커밋하지 않는다 (`.gitignore`에 포함).
> 기본값은 Orbit 전환 후 `orbit`이다. 기존 로컬 DB `bit_universe`의 데이터는 자동으로 옮겨지지 않는다. 보존이 필요하면 `.env`에 `DB_NAME=bit_universe`를 명시하거나 덤프 후 복원한다.

## 4. 의존성 설치

```bash
npm run install:all
```

루트와 `client/`의 `npm install`을 한 번에 실행한다.

## 5. 개발 서버 실행

터미널 두 개를 사용한다.

```bash
# 터미널 1 — 백엔드 (http://localhost:5000)
npm run dev

# 터미널 2 — 프론트엔드 (http://localhost:3000)
npm run client
```

- 서버 시작 시 `initDatabase()`가 DB, 테이블을 생성한다. MySQL 접속에 실패하면 프로세스가 종료된다.
- 정상 시 콘솔에 `✅ MySQL 연결 성공!`이 출력된다.

## 6. 프로덕션 빌드 및 실행

```bash
npm run build   # client/build 생성
npm start       # Express 단일 프로세스 (http://localhost:5000)
```

- 빌드 결과가 있으면 Express가 SPA 정적 파일과 `index.html` fallback을 함께 서빙한다.

## 7. 확인 방법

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

## 8. 테스트

```bash
npm --prefix client test
```

- 현재 테스트는 `client/src/App.test.js` 1건 (헤더 타이틀 렌더링)뿐이다.
- 서버 테스트는 없다. 추가 시 `supertest` 같은 도구와 테스트용 DB를 분리하는 방식을 먼저 정한다.

## 9. 자주 겪는 문제

| 증상 | 원인 및 해결 |
| --- | --- |
| `❌ MySQL 연결 실패` | `.env`의 `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_PORT` 확인. MySQL 서비스가 켜져 있는지 확인 |
| 프론트에서 `게시글을 불러오지 못했습니다` | 백엔드가 5000 포트에서 실행 중인지 확인. CRA proxy는 `client/package.json`의 `proxy`를 따른다 |
| 프로덕션에서 흰 화면 | `npm run build`를 다시 실행했는지 확인. `client/.env.production`의 `INLINE_RUNTIME_CHUNK=false`를 제거하지 않는다 (CSP) |
| 회원 가입 시 409 | 같은 아이디 또는 이메일이 이미 있다 |
| `Invalid JSON body` 400 | 요청 본문이 올바른 JSON 형식인지 확인. `Content-Type: application/json` 헤더 필요 |
| 서버 재시작 후 테이블이 바뀌지 않음 | `schema.sql`은 `CREATE TABLE IF NOT EXISTS`라서 기존 테이블 구조를 바꾸지 않는다. 스키마 변경 시 DB를 직접 마이그레이션한다 |

## 10. 작업 흐름 권장

1. 변경 범위에 맞는 문서(`docs/`)와 `CLAUDE.md`를 먼저 확인한다.
2. 서버 기능은 라우트 → 컨트롤러 → 모델 순서로 추가하고, 라우트는 `asyncHandler`로 감싼다.
3. 프론트 API 호출은 `client/src/api.js`에 추가한 뒤 페이지에서 사용한다.
4. `npm run build`로 프로덕션 빌드가 깨지지 않는지 확인한다.
5. 커밋 메시지는 기존 규칙을 따른다 (예: `feat: ...`, `docs: ...`).
