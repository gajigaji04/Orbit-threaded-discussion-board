# TODO

- 기준 문서: `docs/09-redesign-plan-v3.md` (7절 로드맵), `docs/10-admin-extension-plan.md` (14절 미확정 항목)
- 작업 기록: `CLAUDE.md` 맨 아래 "Phase 0 진행 기록"

---

## 지금 할 것 (Phase 0 마무리)

- [ ] 브라우저에서 헤더, 사이드바, 푸터 아이콘과 화면 확인
- [ ] 기존 로컬 DB `bit_universe`(게시글 1건) 처리 결정: 재시드 / 덤프 복원 (미결정 3번)
- [ ] 디스크에서 바뀐 파일 확인 (아래 "확인 필요" 참고)
- [ ] 커밋 메시지 확정 후 커밋 (커밋은 사용자 지시 후)

### 확인 필요 (다른 사람 또는 다른 작업에서 바뀐 것으로 보임)

- `client/src/components/Footer.jsx`
  - 저작권이 `© 2023 Orbit`으로 되돌아감. 결정 내용은 `© 2023–2026 Orbit`
  - GitHub 링크가 `Orbit-threaded-discussion-board`로 바뀜. 실제 `origin`은 `Bit-Universe`이고 저장소 이전은 별도 진행 예정
- `server/config/db.js`: `initDatabase`가 `CREATE DATABASE`와 `schema.sql` 실행을 맡음. Phase 1에서 `schema.sql` 자동 실행을 제거하기로 한 항목과 충돌
- `client/public/index.html`: 테마 색, 폰트 preconnect, 설명 문구가 추가됨. 의도한 변경인지 확인
- `docs/02-system-architecture.md`, `docs/05-directory-structure.md`: 구조가 새로 작성되었고, `docs/05`의 트리 이름은 `Orbit-threaded-discussion-board/`로 남아 있음

---

## 다음 단계: Phase 1 (기반 세팅, 약 3~5일)

완료 (인프라, 충돌 없는 항목):
- [x] Docker Compose MySQL (`docker-compose.yml`, 기본 포트 3306, `DB_PORT_HOST`로 변경 가능)
- [x] ESLint 9 (서버 대상, `eslint.config.js`), `npm run lint`
- [x] Prettier 3 설정 (`.prettierrc.json`, `.prettierignore`), `npm run format` / `format:check`
- [x] `.nvmrc` (24), `engines` (`node >=20`)
- [x] GitHub Actions CI (`.github/workflows/ci.yml`): 린트, 빌드, 테스트

보류 (결정 필요, 아래 "Phase 1 시작 전 결정" 참고):
- [ ] npm workspaces 모노레포 (`apps/web`, `apps/api`, `packages/shared`) — 워크스페이스 전환은 보류 중
- [x] API를 TypeScript로 이관 (Express 4 유지, Express 5 전환은 보류)
- [x] Drizzle 도입, 현재 스키마를 초기 마이그레이션으로 생성 (`server/drizzle/0000_init.sql`, `db:baseline`으로 orbit 기록)
- [x] `schema.sql` 자동 실행 제거 (서버 시작 시 DDL 없음, 테이블 없으면 안내 후 종료)
- [x] 환경변수 zod 검증 (`server/src/config/env.ts`)

참고:
- Prettier 전체 검사는 기존 39개 파일이 맞지 않아 CI에서 제외함. 포맷 정리는 별도 커밋으로 진행 예정
- Compose의 MySQL 포트 3306은 로컬 MySQL 8.0 서비스와 충돌함. 컨테이너를 쓰려면 `DB_PORT_HOST=3307`과 `.env`의 `DB_PORT=3307`을 맞출 것

**완료 기준**: `npm run dev` 한 번으로 개발 환경이 뜨고, 기존 API가 같은 응답을 반환.

### Phase 1 시작 전 결정 필요

- [x] **CLAUDE.md와 충돌**: CLAUDE.md 갱신 완료 (TypeScript strict, Drizzle, Zod를 Phase 1 승인 스택으로 기록). 서버 빌드 결과는 CommonJS 유지
- [ ] 모노레포 전환 범위: 지금 구조(`client/`, `server/`)를 유지할지, 09번 계획대로 `apps/`로 옮길지

---

## 이후 단계

- [x] Phase 2 구현 완료 (docs/13): service 계층, Zod 요청 검증, 새 오류 `code`, 빈 값 차단, 게시글·댓글 소프트 삭제, offset 페이지네이션, 특성 테스트 61건. 숫자 ID 검증은 보류
- [ ] Phase 3: Vite + TypeScript 전환, Tailwind, TanStack Query, 게시글 수정 UI, 삭제 상태 화면, 에러 처리
- [ ] Phase 4A: 로그인·로그아웃, role·status·token_version, 미들웨어, CSRF, 정지 차단, 테스트 (브랜치 `feat/auth-roles`, 기준 `develop`)
- [ ] Phase 4B: 관리자 API, AdminActionLog, 관리자 화면 7개
- [ ] Phase 4C: 작성자 연결, 대댓글 2단계, 본인 탈퇴, 공개 프로필

---

## 결정 대기 (구현 전에 필요)

Phase 4A 이전에 정할 항목 (10번 문서 16절):

- [ ] Q17 관리자 비밀번호 최소 길이 (제안: 12자)
- [ ] Q15 정지 중 프로필 수정 차단 (제안: 차단)
- [ ] Q3 관리자끼리 정지 가능 여부 (제안: 가능)

그 밖의 결정:

- [ ] 09번 6-1: 삭제된 글에 댓글 허용 여부 (제안: 막음)
- [ ] 09번 6-1: 삭제된 글 상세 상태 코드 (제안: 200)
- [ ] 09번 6-3: 댓글 삭제 방식 (제안: 소프트 삭제)
- [ ] 프로필 페이지 기본 범위와 이미지 업로드 여부 (Q8, 견적 변동 큼)
- [ ] Q2 개인정보 보관 기간 (법무 확인 필요)
- [ ] `.gitignore`의 `CLAUDE.md` 제외 해제 여부 (현재 유지로 결정)

---

## 나중에 할 것 (Phase 0 이후 정리)

- [ ] `npm audit`: 클라이언트 77건 (critical 5, high 38). 별도 작업으로 다룸
- [ ] GitHub 저장소 이름을 Orbit으로 바꾸고 저장소 이전 (이전 후 푸터 링크와 `origin` 갱신)
- [ ] 원격에 `v0.1.0-legacy` 태그 push 여부 결정 (현재 로컬만 있음)
- [ ] `docs/07`~`10`의 과거 기록에 남은 `Bit-Universe` 표기는 그대로 둠 (기록용)
