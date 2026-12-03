# 11. Phase 0 실행 지시문

- 작성일: 2026-12-03
- 근거: `docs/09-redesign-plan-v3.md` 2절, 4절, 7절 (Phase 0), `docs/10-admin-extension-plan.md` 15절
- 상태: 지시 초안 (실행 결과는 마지막 절에 기록)

---

## 1. 허용 범위와 금지 범위

| 구분 | 내용 |
| --- | --- |
| 허용 | 코드, 문서, `package.json`, `package-lock.json`, `README.md`, `.env.example` 수정 |
| 허용 | `npm uninstall`, `npm run build`, `npm --prefix client test` 실행 |
| 허용 | 파일 삭제 (지시 목록에 있는 파일만) |
| **금지** | `git commit`, `git push`, PR 생성, PR 머지 |
| **금지** | 원격 태그 push, 브랜치 생성 후 push |
| 보류 | 기준 태그 `v0.1.0-legacy` 생성 (git 기준 작업이므로 별도 지시 후 진행) |

`.env`는 읽지 않습니다. 설정 키는 `.env.example`을 기준으로 합니다 (CLAUDE.md).

---

## 2. 작업 목록

순서대로 진행합니다. 각 단계 뒤에 검증 결과를 기록합니다.

| 번호 | 작업 | 대상 | 근거 |
| --- | --- | --- | --- |
| P0-1 | reportWebVitals 제거 | `client/src/index.js`의 import, 호출, 안내 주석 3곳 제거, `client/src/reportWebVitals.js` 삭제 | 09 §2-2, §2-5 |
| P0-2 | 의존성 제거 | `client/`에서 `npm uninstall styled-components styled-component cors web-vitals @fortawesome/fontawesome-svg-core @fortawesome/free-solid-svg-icons @fortawesome/react-fontawesome` | 09 §2-5 |
| P0-3 | 프로젝트명 Orbit 변경 (코드) | 아래 3절 목록 | 09 §4-1 |
| P0-4 | README 정정 | 기술 스택(실제 코드 기준), 프로젝트 구조, 클론 주소 | CLAUDE.md, 09 Phase 0 |
| P0-5 | `docs/01`~`06` 정정 | 이름, 의존성, reportWebVitals, DB 기본값 등 현재 사실과 어긋난 부분 | 09 Phase 0 |
| P0-6 | 검증 | `npm run install:all`, `npm run build`, `npm --prefix client test` | 09 §2-5 5~6단계 |

### 2-1. P0-2 주의

- `package.json`과 `package-lock.json`을 함께 갱신합니다 (CLAUDE.md).
- 루트 `package.json`의 `cors`는 유지합니다. 서버에서 사용합니다.
- `@testing-library/*`, `react-scripts`는 이번 범위가 아닙니다.

### 2-2. P0-3 변경 목록

| 파일 | 변경 |
| --- | --- |
| `package.json` | `"name": "bit-universe"` → `"orbit"` |
| `client/public/index.html` | `<title>`와 description을 Orbit으로 |
| `client/src/components/Header.jsx` | 타이틀 텍스트 |
| `client/src/pages/Home.js` | `Welcome to Orbit` |
| `client/src/components/Footer.jsx` | 저작권 이름. **연도 2023은 유지** (미결정 7번) |
| `client/src/App.test.js` | 기대 텍스트를 Orbit으로 |
| `server/server.js`, `server/db/schema.sql` | 주석 |
| `server/config/db.js` | `DB_NAME` 기본값 `orbit` |
| `.env.example` | `DB_NAME=orbit` |

### 2-3. 보류 항목 (이번 실행에서 하지 않음)

| 번호 | 항목 | 이유 |
| --- | --- | --- |
| H1 | 푸터 GitHub 링크 주소 | 저장소 이름이 아직 결정되지 않음 (09 §4-2). 현재 `origin`은 `Bit-Universe`이므로 링크는 그대로 둠 |
| H2 | 푸터 연도 `© 2023` | 운영 기간 기준 결정 필요 (미결정 7번) |
| H3 | 로컬 DB 이름 전환 방식 (재시드 또는 덤프 복원) | 미결정 8번. 코드 기본값만 바꾸고 기존 DB는 건드리지 않음 |
| H4 | 기준 태그 `v0.1.0-legacy` | 3절 참고 (git 작업이므로 별도 지시) |
| H5 | MySQL 실행 확인 (`npm start` 동작 확인) | 로컬에 MySQL이 PATH에 없음. 설치 또는 실행 환경 필요 |

---

## 3. 완료 기준

- `npm run build` 성공
- `npm --prefix client test` 결과가 실행 전과 같음 (실행 전 기준: 테스트 1건, 이름 변경 후 Orbit 텍스트로 통과)
- `client/src/reportWebVitals.js`가 없고, `client/package.json`에 목록의 6개 패키지가 없음
- 저장소 전체에서 `Bit-Universe` 검색 결과가 H1 (푸터 링크, `origin` 주소 관련), 그리고 `docs/07`~`10`의 과거 기록만 남음
- `.gitignore`, `CLAUDE.md`, `docs/09`, `docs/10`은 수정하지 않음 (CLAUDE.md는 `.gitignore`에 포함되어 있음, 아래 4절 참고)
- `git commit`, `git push`, 태그, PR 관련 명령을 실행하지 않음

---

## 4. 발견한 사항 (지시 범위 밖, 확인 필요)

1. **CLAUDE.md가 git 무시 목록에 있음**: `.gitignore` 158행에 `CLAUDE.md`가 있어 저장소에 올라가지 않습니다. CLAUDE.md를 팀 기준으로 공유하려면 이 줄을 제거해야 하는데, `.gitignore` 변경은 이번 지시에 포함하지 않았습니다.
2. **README 클론 주소 불일치**: 기존 README는 `Orbit-threaded-discussion-board`를 가리켰으나 실제 `origin`은 `Bit-Universe`입니다. 실제 주소로 맞춥니다 (H1과 같은 저장소 이름 결정에 따라 다시 바꿀 수 있음).
3. **README 기술 스택**: TypeScript, Vite, Zod, TanStack Query, JWT가 적혀 있으나 현재 코드에는 없습니다. CLAUDE.md 기준으로 실제 스택으로 바꿉니다.

---

## 5. 실행 결과

| 번호 | 결과 | 비고 |
| --- | --- | --- |
| P0-1 | 완료 | `index.js` 3곳 제거, `reportWebVitals.js` 삭제 |
| P0-2 | 완료 | 6개 패키지 제거. `client/package.json`, `client/package-lock.json`에서 `fortawesome`, `styled-component`, `web-vitals`, `cors` 항목이 모두 사라짐 |
| P0-3 | 완료 | 2절 목록 + 루트 `package-lock.json`의 이름 (`beat-universe`, 지시 목록에 없던 항목) 함께 정정 |
| P0-4 | 완료 | 기술 스택 실제 코드 기준으로 정정, 클론 주소를 실제 `origin`으로 변경 |
| P0-5 | 완료 | `docs/02`, `05`, `06` 정정. `01`, `03`, `04`는 현재 사실과 어긋나는 부분이 없어 변경하지 않음 |
| P0-6 | 완료 | 아래 검증 결과 |

### 5-1. 검증 결과

- `npm run install:all`: 성공
- `npm run build`: `Compiled successfully` (컴파일 경고 없음. caniuse-lite 갱신 안내만 출력)
- `CI=true npm --prefix client test`: 1건 통과 (`renders header title`). 테스트 종료 후 "Jest did not exit" 안내가 나오나 실패는 아님
- 서버 파일 `node --check`: 전체 통과
- 제거 대상 패키지와 옛 이름 검색: 보류 항목(H1 저장소 주소) 외에는 남지 않음

### 5-2. 미실행 항목

- H5 MySQL 실행 확인: 로컬에 MySQL이 없어 `npm start` 동작과 API 응답을 확인하지 못함
- 화면 아이콘 확인 (09 §2-5 7단계): 브라우저 확인은 하지 않음
- H4 기준 태그: 보류

### 5-3. 확인된 부수 사항

- `npm audit`: 클라이언트 77건 (critical 5, high 38). `npm audit fix --force`는 호환성을 깨므로 이번 Phase 0 범위에서 실행하지 않음. 별도 항목으로 다룰 것을 제안
- `CLAUDE.md`가 `.gitignore`에 포함되어 있어 git에 올라가지 않음 (4절 1번)
- 커밋, 푸시, PR, 머지, 태그는 실행하지 않음
