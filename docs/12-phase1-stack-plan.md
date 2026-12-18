# 12. Phase 1 기술 스택 전환 계획 (2차 수정, 승인 완료, 구현 완료)

- 작성일: 2026-12-03
- 상태: **승인 완료 (A1~A11, N1~N4). Step 0~6 구현 완료. 커밋·푸시·PR·머지·태그는 하지 않음**
- 구현 결과: TypeScript 서버, Drizzle 스키마와 마이그레이션, Zod 입력 검증, `schema.sql` 자동 실행 제거, 특성 테스트 42건 통과 (`npm run test:server`)
- 근거: `docs/09-redesign-plan-v3.md` 7절 Phase 1, `TODO.md`
- 승인 범위: TypeScript, Drizzle ORM, Zod, 워크스페이스 검토, Drizzle 마이그레이션 도입 후 `schema.sql` 자동 실행 제거

### 변경 이력

| 차수 | 내용                                                                                                                                                                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1차  | 초안. 현황 분석, CLAUDE.md 수정안, 단계별 계획, 승인 항목 A1~A11                                                                                                        |
| 2차  | A1~A3 승인 방향(400)으로 반영. Zod 단계의 "응답 변경 없음" 문구 수정. `ON DELETE CASCADE` 기록 추가. A7 축소, A8 `orbit_verify` 한정, A9 DDL 및 데이터 변경 금지 명문화 |

---

## 1. 현황 분석

### 1-1. DB 스키마 (읽기 전용 조회, 2026-12-03)

`bit_universe`와 `orbit` 두 DB의 `SHOW CREATE TABLE` 결과가 동일하고, `server/db/schema.sql`과도 일치합니다. MySQL 8.0.46, 문자셋 `utf8mb4`, 콜레이션 `utf8mb4_0900_ai_ci`, 엔진 InnoDB.

| 테이블     | 컬럼                                                                                                                                                                                                                | 키, 인덱스, 제약                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `users`    | `id INT AI`, `username VARCHAR(50) NOT NULL`, `email VARCHAR(100) NOT NULL`, `password VARCHAR(255) NOT NULL`, `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`                                             | PK(`id`), UNIQUE(`username`), UNIQUE(`email`)                                                                         |
| `posts`    | `id INT AI`, `title VARCHAR(200) NOT NULL`, `content TEXT NOT NULL`, `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`, `updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP` | PK(`id`)                                                                                                              |
| `comments` | `id INT AI`, `post_id INT NOT NULL`, `content TEXT NOT NULL`, `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`                                                                                              | PK(`id`), INDEX `fk_comments_post`(`post_id`), FK `fk_comments_post`(`post_id`) → `posts(id)` **`ON DELETE CASCADE`** |

관찰 사항:

- `posts`에는 `created_at` 인덱스가 없습니다. 목록 정렬 성능은 Phase 2 커서 페이지네이션 때 다룹니다.
- `users.password`에 bcrypt 해시가 저장됩니다. `password_hash` 이름 변경은 Phase 4에서 진행합니다. Phase 1에서는 이름을 바꾸지 않습니다.
- `orbit`의 `posts` `AUTO_INCREMENT` 값은 기준선 테스트 때문에 올라가 있습니다. 데이터에는 영향이 없습니다.

### 1-2. ON DELETE CASCADE와 삭제 경로 (2차 추가)

**현재 FK**: `comments.post_id` → `posts.id`, `ON DELETE CASCADE`. **Phase 1에서는 변경하지 않습니다.**

**실제 DELETE 경로 (코드 확인 완료)**

| API                               | 모델 함수        | 실행 SQL                            | DB 동작                                                                                        |
| --------------------------------- | ---------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| `DELETE /api/posts/:postId`       | `Post.remove`    | `DELETE FROM posts WHERE id = ?`    | 글 행 삭제. **FK CASCADE로 해당 글의 댓글 전부가 물리 삭제됨.** 응답에는 삭제된 댓글 수가 없음 |
| `DELETE /api/comments/:commentId` | `Comment.remove` | `DELETE FROM comments WHERE id = ?` | 댓글 행만 삭제. 대댓글 개념이 없으므로 하위 댓글 없음                                          |
| `DELETE /api/users/:userId`       | `User.remove`    | `DELETE FROM users WHERE id = ?`    | 회원만 삭제. 작성자 연결(`user_id`)이 없으므로 글과 댓글에 영향 없음                           |

**용어 구분 (이후 문서와 코드에서 일관되게 사용)**

| 용어                      | 뜻                                  | 현재                            | 정책 (09번 6절)                                                                    |
| ------------------------- | ----------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------- |
| 실제 DELETE (물리 삭제)   | 행을 지움. 복구 불가                | 게시글, 댓글, 회원 모두 이 방식 | 사용자 API에서는 사라짐                                                            |
| 소프트 삭제               | `deleted_at`만 기록. 행은 유지      | 없음                            | **게시글은 소프트 삭제로 전환 예정 (Phase 2)**. 댓글 소프트 삭제는 6-3절 확정 대기 |
| purge (보존 기간 후 정리) | 소프트 삭제된 행을 나중에 물리 삭제 | 없음                            | Phase 5                                                                            |

**CASCADE가 맡는 역할**

- 현재는 `DELETE /api/posts/:id`가 실제 DELETE이므로, CASCADE가 댓글을 함께 지웁니다.
- 09번 계획에서는 게시글 삭제를 소프트 삭제로 바꾸므로, 사용자 삭제 요청에서는 CASCADE가 발생하지 않습니다. 댓글은 유지되어야 하기 때문입니다.
- 따라서 CASCADE는 **Phase 5 purge(물리 정리)에서만 작동하도록 남깁니다.** 09번 6-4절과 같은 방향입니다.
- Phase 2에서 `DELETE /api/posts/:id`의 동작이 "물리 삭제 + 댓글 동반 삭제"에서 "소프트 삭제 + 댓글 유지"로 바뀝니다. 이는 **계약 변경이므로 Phase 2 승인 항목**으로 따로 둡니다. Phase 1에서는 바꾸지 않습니다.

**Phase 1에서 할 일**

- FK는 그대로 둡니다. `schema.ts`에 `onDelete: "cascade"`를 명시하고, 주석으로 "Phase 5 purge용, 사용자 삭제는 소프트 삭제 예정"이라고 남깁니다.
- 특성 테스트에 "글을 삭제하면 그 글의 댓글도 사라진다"를 **현재 동작으로** 기록합니다. Phase 2에서 이 기대값이 바뀌는 것을 명확히 보기 위해서입니다.

### 1-3. API 현재 동작 기준선과 Phase 1 목표 동작

Zod 도입 전후를 비교하기 위해 현재 응답을 기록했습니다 (테스트 데이터는 삭제 완료). 마지막 열이 **승인된 Phase 1 목표 동작**입니다.

| 요청                                       | 현재 응답 (기준선)                              | Phase 1 목표 응답                               | 구분                              |
| ------------------------------------------ | ----------------------------------------------- | ----------------------------------------------- | --------------------------------- |
| `POST /api/posts` 정상                     | 201, `{id,title,content,createdAt,updatedAt}`   | 동일                                            | 계약 유지                         |
| `POST /api/posts` 필드 누락 또는 빈 문자열 | 400 `title and content are required`            | 동일                                            | 계약 유지                         |
| `POST /api/posts` 제목 201자 이상          | **500** `Internal Server Error`                 | **400** `title must be 200 characters or fewer` | **변경 (A1 승인)**                |
| `POST /api/posts` 제목이 숫자 `123`        | **201**, 문자열 `"123"`로 저장                  | **400** `title must be a string`                | **변경 (A3 승인)**                |
| `POST /api/posts` 잘못된 JSON              | 400 `Invalid JSON body`                         | 동일                                            | 계약 유지                         |
| `GET /api/posts/abc`                       | 404 `Post not found`                            | 동일                                            | 계약 유지 (A4)                    |
| `POST /api/users` 이메일 형식 오류         | **201** 가입됨                                  | **400** `invalid email`                         | **변경 (A2 승인)**                |
| `POST /api/users` 중복                     | 409 `Duplicate entry`                           | 동일                                            | 계약 유지                         |
| `POST /api/users` 필드 누락                | 400 `username, email and password are required` | 동일                                            | 계약 유지                         |
| `POST /api/comments` 없는 글               | 404 `Post not found`                            | 동일                                            | 계약 유지                         |
| `DELETE /api/posts/:id` 후 댓글 조회       | 댓글 없음 (CASCADE)                             | 동일                                            | 계약 유지 (Phase 2에서 변경 예정) |

**상세 규칙 (A1~A3 승인 내용)**

- **제목 길이**: `title`이 문자열이고 200자를 넘으면 400. 기준은 문자 수(`Array.from(title).length` 또는 Zod `.max(200)`으로 문자 단위 검사). 현재 DB 컬럼은 `VARCHAR(200)`이므로 DB 오류 대신 검증 오류로 바꿈.
- **제목 타입**: `title`이 문자열이 아니면 400. 현재 숫자가 문자열로 강제 저장되는 것을 막음.
- **이메일 형식**: 문자열이고, 간단한 형식 검사(`local@domain.tld`, 공백 없음)를 통과하고, 길이 100자 이하. 형식 실패 시 400. 현재 `email` 컬럼은 `VARCHAR(100)`.
- 세 경우 모두 기존 에러 형식 `{ error: "메시지" }`를 씁니다.
- 메시지 문구는 위 표의 문구를 기본으로 하며, 승인 시 바꿀 수 있습니다.

**승인 범위 밖으로 발견한 항목 (미승인, 제안만)**

- `content`가 숫자이거나 문자열이 아닐 때: 현재 201로 저장될 것으로 보이나 **확인하지 않음**. A3과 같은 규칙을 적용할지 확인 필요
- `username` 50자 초과, `email` 100자 초과: 현재 DB 오류(500)일 것으로 **추정하나 확인하지 않음**. 테스트로 먼저 확인한 뒤 같은 규칙을 적용할지 결정 필요

---

## 2. CLAUDE.md 수정안 (승인 후 반영)

현재 CLAUDE.md의 막는 규칙을 Phase 1 승인 범위에 맞춥니다. **본문은 이번 작업에서 수정하지 않습니다.**

### 2-1. 기술 스택 섹션

**현재**

- Server: Node.js, Express 4, mysql2/promise, bcryptjs, helmet, cors, dotenv — **CommonJS(`require`)**
- README의 TypeScript / Vite / Zod / TanStack Query / JWT 항목은 **현재 코드에 없음**. 이 항목을 근거로 작업하지 말 것.

**수정안**

- Server: Node.js, Express 4, **TypeScript (strict)**, mysql2, **Drizzle ORM**, **Zod**, bcryptjs, helmet, cors, dotenv
- Client: 변경 없음 (CRA, JavaScript). Phase 3에서 Vite와 TypeScript로 전환
- **TanStack Query, Vite, JWT, Tailwind는 해당 Phase 승인 전까지 사용하지 않음**
- 신규 라이브러리는 이 섹션에 기록된 것만 사용. 추가는 사용자 승인 후

### 2-2. 서버 모듈 규칙 (`CommonJS 고정` 해제)

**현재**: 서버는 CommonJS(`require`)로 고정

**수정안**: TypeScript 소스는 `server/src/`에 두고, 빌드 결과는 CommonJS(`module: commonjs`)로 유지합니다. 실행 진입점과 `node` 실행 방식은 바뀌지 않습니다.

### 2-3. 데이터베이스 규칙

**현재**

- SQL은 항상 `?` 플레이스홀더 사용
- `server/db/schema.sql`로 서버 시작 시 자동 생성

**수정안**

- 스키마의 기준은 `server/src/db/schema.ts` (Drizzle). 실제 DDL의 기준은 `server/drizzle/` 마이그레이션 파일입니다.
- 스키마 변경은 **마이그레이션 파일로만** 합니다. `drizzle-kit push`는 기존 DB에 쓰지 않습니다.
- 서버 시작 시 DDL을 실행하지 않습니다. 마이그레이션은 `npm run db:migrate`로 명시적으로 실행합니다.
- 기존 DB에 대한 초기 마이그레이션은 **DDL 없이 "적용됨" 기록만 남기는 baseline**으로 처리합니다. baseline 스크립트는 대상 DB 이름이 `orbit`일 때만 실행되도록 코드에서 강제합니다.
- raw SQL은 `?` 바인딩을 씁니다. Drizzle 쿼리 빌더 사용을 권장합니다.
- **DB 초기화, 테이블 삭제, 데이터 삭제 코드는 저장소에 두지 않습니다.** 재시드 스크립트는 별도 승인 후 추가합니다.
- **FK 정책**: `ON DELETE CASCADE`는 Phase 5 purge용으로 유지합니다. 사용자 삭제는 소프트 삭제 방식으로 설계합니다 (docs/12 1-2절).

### 2-4. Zod와 입력 검증

**수정안**

- 입력 검증은 `server/src/schemas/`에 Zod 스키마로 둡니다. 라우트 단계에서 검증하고 컨트롤러에는 검증된 값만 전달합니다.
- 검증 실패 응답은 `{ error: "메시지" }`와 400입니다. 에러 코드 체계(`{ error: { code, message } }`)는 Phase 2에서 바꿉니다.
- 정상 요청의 응답 형식과 필드는 바꾸지 않습니다.
- 잘못된 입력에 대한 응답은 1-3절 승인 규칙을 따릅니다. 변경 전후 차이는 특성 테스트에 명시합니다.

### 2-5. 테스트

**수정안**

- 테스트 러너는 Node 내장 `node:test`를 씁니다. 추가 패키지는 두지 않습니다.
- **특성 테스트(characterization test)**: 1-3절의 모든 요청을 자동화합니다. 각 항목에 `기준선 응답`과 `Phase 1 목표 응답`을 함께 기록해 차이를 드러냅니다.
- 테스트 DB는 `orbit_test`를 씁니다. `orbit`과 `bit_universe`에는 테스트를 돌리지 않습니다.

### 2-6. 금지 규칙 수정

**현재**: "README의 TypeScript / Vite / Zod / TanStack Query / JWT 항목은 현재 코드에 없음. 이 항목을 근거로 작업하지 말 것."

**수정안**: "현재 승인된 Phase의 기술만 사용한다. 승인 범위 밖의 기술(TanStack Query, Vite, JWT, Tailwind)은 해당 Phase 승인 전까지 사용하지 않는다."

---

## 3. 단계별 실행 계획

각 단계는 독립적으로 검증하고, 통과해야 다음 단계로 넘어갑니다. 한 번에 전부 변환하지 않습니다.

### Step 0. 기준선 고정 (테스트만 추가)

- 1-3절 요청을 `server/test/characterization.test.js`의 `node:test` 테스트로 옮깁니다 (JavaScript 상태에서 먼저 작성).
- 각 케이스에 기준선 응답을 기록합니다. 기준선 상태에서는 **현재 동작과 일치해야 통과**합니다.
- 1-2절의 CASCADE 케이스도 현재 동작으로 기록합니다.
- 완료 기준: 현재 코드에서 전부 통과. 변경 승인 항목은 `expected: baseline`으로 표시.

### Step 1. 워크스페이스 (Phase 1에서는 하지 않음)

- A7 확인 결과: 클라이언트는 Phase 1에서 바꾸지 않으므로, Zod 스키마를 클라이언트와 공유할 소비자가 없습니다. 따라서 `packages/shared`는 **지금 만들지 않습니다.**
- 워크스페이스 전환의 이점(락 파일 1개, 설치 1회)은 Phase 1 범위에서 작습니다. 반면 CRA(react-scripts 5)와의 호이스팅 위험은 그대로 있습니다.
- **결정**: 워크스페이스 전환은 Phase 3 (Vite 전환, 클라이언트 TypeScript화)에서 공유 타입이 실제로 필요해질 때 다시 검토합니다.
- 현재 `install:all` 스크립트는 그대로 둡니다.

### Step 2. TypeScript 도입 (서버)

- 추가 devDependencies: `typescript`, `tsx` (개발 실행), `@types/node`, `@types/express@4`, `@types/cors`, `@types/bcryptjs`
- `server/src/`로 옮김 (`routes`, `controllers`, `models`, `config`, `utils`). 파일 단위로 전환하고, 전환 중에는 JS와 TS가 공존
- `tsconfig.json`: `strict: true`, `module: commonjs`, `outDir: server/dist` (`.gitignore`에 `dist` 있음)
- 기존 레이어(routes → controllers → models)와 `require` 구조를 유지
- **Express는 4 유지** (A6). 09번의 "Express 5 이관"은 별도 단계
- ESLint: `typescript-eslint`를 추가하고 서버 설정을 TS 파일에 적용
- 완료 기준: `tsc --noEmit` 통과, Step 0 특성 테스트 통과 (응답 변화 0)

### Step 3. Drizzle 도입과 초기 마이그레이션

- 추가 dependencies: `drizzle-orm`, `mysql2`(기존). devDependencies: `drizzle-kit`
- `server/src/db/schema.ts`: 1-1절 DDL과 **완전히 같게** 작성합니다 (컬럼 타입, 길이, NOT NULL, DEFAULT, `ON UPDATE`, UNIQUE 이름, FK 이름, `ON DELETE CASCADE`).
- `drizzle-kit generate`로 `server/drizzle/0000_*.sql`을 생성합니다.

**검증 1 (`orbit_verify`에서만 재현, A8)**

1. `orbit_verify` 빈 DB를 새로 만듭니다. 다른 DB에는 연결하지 않습니다.
2. `0000` 마이그레이션을 실행합니다.
3. `SHOW CREATE TABLE` 결과를 1-1절 결과와 비교합니다.
4. 비교가 끝나면 `orbit_verify`를 **삭제합니다.** 삭제 대상은 이 DB 하나로 한정합니다.

**검증 2 (`orbit` baseline, 기존 데이터 보존)**

1. 실행 전 `information_schema`로 `orbit`의 기존 테이블과 `schema.ts`가 일치하는지 자동 검사합니다. 불일치하면 중단합니다.
2. DDL(`CREATE TABLE`)은 실행하지 않습니다.
3. Drizzle 마이그레이션 기록 테이블에 `0000` 적용 기록만 남깁니다.
4. 이 스크립트는 `DB_NAME`이 `orbit`이 아니면 실행을 거부합니다. `bit_universe`는 대상이 될 수 없습니다.
5. **N1 (승인 필요)**: 기록 테이블 생성은 DDL이므로, 승인 후 `orbit`에 기록 테이블 하나를 추가합니다. 기존 테이블과 데이터는 바뀌지 않습니다.

**모델 전환**

- `Post`, `Comment`, `User`를 Drizzle 쿼리로 바꿉니다.
- 응답 필드(`createdAt`, `updatedAt`은 문자열)와 `users`의 비밀번호 제외 규칙(`COLUMNS`)은 그대로 유지합니다.
- `dateStrings: true`를 유지하고 Drizzle 날짜는 `mode: 'string'`을 씁니다.

- 완료 기준: `orbit_verify`에서 DDL 일치 확인 후 삭제, `orbit`은 baseline 후 행 수 변화 0, 특성 테스트 통과

### Step 4. Zod 도입과 입력 검증 (승인 규칙 적용)

- 추가 dependencies: `zod`
- `server/src/schemas/`에 요청 스키마를 둡니다. 현재 검사(필수값, 메시지)를 그대로 옮기고, 승인된 규칙을 추가합니다.
  - `title`: 문자열, 1자 이상, 200자 이하 (A1, A3)
  - `email`: 문자열, 형식 검사, 100자 이하 (A2)
- 필수값 누락과 빈 문자열의 메시지는 기존 문구를 그대로 씁니다.
- 정상 요청 응답은 바뀌지 않습니다.
- **변경 전후 차이의 명시**: 특성 테스트에서 아래 4개 케이스만 기대값이 바뀝니다. 나머지 케이스는 기준선과 같아야 통과합니다.

| 케이스                 | 기준선             | Phase 1 목표                                |
| ---------------------- | ------------------ | ------------------------------------------- |
| 제목 201자             | 500                | 400 `title must be 200 characters or fewer` |
| 제목 숫자              | 201                | 400 `title must be a string`                |
| 잘못된 이메일 가입     | 201                | 400 `invalid email`                         |
| 이메일 100자 초과 가입 | 확인 전 (추정 500) | 400 `invalid email` (확인 후 최종 결정)     |

- `server/src/config/env.ts`: 환경변수 Zod 검증 (09번 Phase 1 항목). 누락 시 기동 실패 메시지를 출력하고, `.env` 값은 로그에 찍지 않습니다.
- 완료 기준: 위 4개 케이스만 기대값이 바뀌고, 나머지 특성 테스트는 전부 기준선과 같게 통과

### Step 5. `schema.sql` 자동 실행 제거

- `server/db/schema.sql`과 `initDatabase()`의 `CREATE DATABASE`, `CREATE TABLE` 실행을 제거합니다.
- 대체: `npm run db:migrate` (Drizzle 마이그레이션 실행). 신규 환경에서는 Compose의 `MYSQL_DATABASE: orbit`이 DB를 만들고, 마이그레이션이 테이블을 만듭니다.
- 기존 로컬 `orbit`은 Step 3의 baseline으로 처리합니다.
- 완료 기준: `orbit_verify`에서 `npm run db:migrate`와 특성 테스트 통과. 서버 시작 시 DDL 실행이 없음을 코드로 확인.

### Step 6. CI 갱신

- CI에 `tsc --noEmit`과 서버 특성 테스트 단계를 추가합니다.
- 특성 테스트에는 MySQL이 필요하므로 CI에 MySQL 8.0 service container를 추가합니다 (`orbit_test` DB).
- 완료 기준: CI에서 린트, 타입 검사, 빌드, 클라이언트 테스트, 서버 특성 테스트 모두 통과.

---

## 4. 예상 변경 파일

| 구분 | 파일                                                         | 단계      |
| ---- | ------------------------------------------------------------ | --------- |
| 설정 | `CLAUDE.md` (2절 수정안, 승인 후 반영)                       | 승인 직후 |
| 설정 | `package.json`, `package-lock.json`                          | Step 2~4  |
| 설정 | `tsconfig.json`, `drizzle.config.ts`                         | Step 2~3  |
| 설정 | `eslint.config.js` (TS 대응)                                 | Step 2    |
| 설정 | `.github/workflows/ci.yml`                                   | Step 6    |
| 신규 | `server/src/**` (기존 `server/*` JavaScript 대체)            | Step 2~4  |
| 신규 | `server/src/db/schema.ts`, `server/drizzle/0000_*.sql`       | Step 3    |
| 신규 | `server/src/schemas/*.ts`, `server/src/config/env.ts`        | Step 4    |
| 신규 | `server/test/characterization.test.js`                       | Step 0    |
| 신규 | `server/scripts/db-baseline.ts` (`orbit` 전용 기록 스크립트) | Step 3    |
| 삭제 | `server/db/schema.sql`                                       | Step 5    |
| 삭제 | 기존 `server/**/*.js` (TS 전환 완료 후)                      | Step 2    |

- 서버 소스 파일 약 15~20개를 이동하고 변환합니다. 설정 파일 5~6개를 신규 또는 수정합니다.
- 클라이언트 `client/src/`는 Phase 1에서 바꾸지 않습니다.
- `packages/shared/`와 워크스페이스 구성은 Phase 1 목록에서 뺐습니다 (A7).

---

## 5. 결정 사항

### 5-1. 1차 승인 항목 (A1~A11)

| 번호 | 항목                            | 상태              | 내용                                                                                                                                               |
| ---- | ------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1   | 제목 201자 이상                 | **승인**          | 400 `title must be 200 characters or fewer`                                                                                                        |
| A2   | 잘못된 이메일 가입              | **승인**          | 400 `invalid email`                                                                                                                                |
| A3   | 숫자 제목                       | **승인**          | 400 `title must be a string`                                                                                                                       |
| A4   | 숫자가 아닌 ID (`/posts/abc`)   | **승인**          | 404 유지. 400 전환은 Phase 2                                                                                                                       |
| A5   | 모듈 방식                       | **승인**          | CommonJS 출력 유지 (`module: commonjs`)                                                                                                            |
| A6   | Express 버전                    | **승인**          | Phase 1에서는 Express 4 유지. 5는 별도 단계                                                                                                        |
| A7   | 워크스페이스, `packages/shared` | **축소 승인**     | Phase 1에서 `packages/shared`를 만들지 않음. 워크스페이스는 Phase 3에서 재검토 (3절 Step 1 참고)                                                   |
| A8   | 검증용 DB                       | **승인 (조건부)** | `orbit_verify`만 사용하고 검증 후 삭제. 다른 DB는 대상이 아님                                                                                      |
| A9   | `bit_universe`                  | **승인**          | DDL과 데이터 변경을 하지 않음. baseline 스크립트도 `orbit` 전용                                                                                    |
| A10  | 테스트                          | **승인**          | `node:test`만 사용. 추가 테스트 패키지 없음. 테스트 DB는 `orbit_test`                                                                              |
| A11  | 새 의존성 목록                  | **승인**          | `typescript`, `tsx`, `@types/node`, `@types/express@4`, `@types/cors`, `@types/bcryptjs`, `drizzle-orm`, `drizzle-kit`, `zod`, `typescript-eslint` |

### 5-2. 2차에서 새로 확인이 필요한 항목

| 번호 | 항목                                                      | 제안                                                   |
| ---- | --------------------------------------------------------- | ------------------------------------------------------ |
| N1   | `orbit`에 Drizzle 마이그레이션 기록 테이블 1개 추가 (DDL) | 기존 테이블과 데이터는 바뀌지 않으므로 진행. 승인 필요 |
| N2   | `content`가 숫자 등 문자열이 아닐 때                      | 확인 후 A3과 같은 규칙 적용 여부 결정 (미승인)         |
| N3   | `username` 50자 초과, `email` 100자 초과                  | 테스트로 현재 응답을 먼저 확인한 뒤 결정 (미승인)      |
| N4   | `DELETE /api/posts/:id`의 소프트 삭제 전환                | Phase 2 승인 항목으로 이관. Phase 1에서는 변경 없음    |

---

## 6. 위험과 대응

| 위험                                                         | 대응                                                                                                                         |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 기존 DB에 마이그레이션이 실행되어 테이블이 덮이거나 재생성됨 | `drizzle-kit push` 금지. baseline은 DDL 없이 기록만. 실행 전 스키마 일치 검사. `orbit` 외 DB 거부                            |
| 승인 규칙 적용으로 프론트가 깨짐                             | 승인 항목 4개만 바뀌도록 특성 테스트로 고정. 나머지는 기준선과 같아야 통과                                                   |
| CASCADE가 Phase 2 소프트 삭제 전까지 댓글을 지움             | Phase 1에서는 현재 동작을 특성 테스트로 기록. 바뀌는 시점을 Phase 2로 명시                                                   |
| Drizzle 날짜 형식이 기존 문자열과 달라짐                     | `dateStrings: true` 유지, `mode: 'string'` 사용. 특성 테스트에 날짜 형식 검사 포함                                           |
| 로컬 MySQL 3306과 Compose 포트 충돌                          | `DB_PORT_HOST` 사용 또는 로컬 서비스 사용. 테스트는 `orbit_test`                                                             |
| 롤백                                                         | 단계마다 커밋 단위를 나눕니다 (커밋 지시 시). 마이그레이션 역방향 파일은 만들지 않으므로, `orbit` 작업 전에 백업을 먼저 확보 |

---

## 7. 진행 순서 (승인 후)

1. N1~N4 확인 (N1 승인 필요, N2~N3는 테스트 확인 후 결정)
2. CLAUDE.md 2절 반영 (해당 부분만)
3. Step 0: 특성 테스트 작성, 현재 코드에서 전부 통과 확인
4. Step 2 → Step 3 → Step 4 → Step 5 → Step 6 순서로 진행
5. Step 3의 `orbit_verify` 검증과 `orbit` baseline 실행, Step 5의 `schema.sql` 제거는 실행 전에 사용자 확인을 받습니다
