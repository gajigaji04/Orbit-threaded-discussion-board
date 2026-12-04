# TODO

- 기준 문서: `docs/09-redesign-plan-v3.md` (7절 로드맵), `docs/10-admin-extension-plan.md` (14절 미확정 항목)
- 작업 기록: `CLAUDE.md` 맨 아래 "Phase 0 진행 기록"

---

## 현재 상태 (2026-12-04)

- Phase 0~2 완료, Phase 4A·4B 구현 완료. 브랜치 `feat/auth-roles`의 커밋 `3ed809f`까지 반영됨 (미푸시)
- Phase 4 커밋: `a4f95af`(DB 스키마·마이그레이션), `422b275`(서버), `b235d37`(클라이언트), `3ed809f`(문서). 서버 테스트 174건, 클라이언트 테스트 34건 통과 (로컬, `orbit_test`만 사용)
- 기록 위치: `CLAUDE.md` 맨 아래 "Phase 4 진행 기록", `docs/10-admin-extension-plan.md`
- 미완료: 브라우저 수동 검증, `orbit` DB에 마이그레이션 0002·0003 적용 (승인 대기), Phase 4C, 4B-5

### 다음에 할 일 (순서대로)

1. 브라우저 수동 검증 (아래 "Phase 4B 브라우저 수동 검증" 목록)
2. `orbit` DB에 마이그레이션 0002·0003 적용 승인 여부 (승인 전까지 적용하지 않음)
3. 푸시 여부 결정 (`feat/auth-roles`에 Phase 4 커밋 4개 대기)
4. 기존 로컬 DB `bit_universe`(게시글 1건) 처리 결정 (미결정 3번)
5. 숫자 ID 검증 승인 여부 (Phase 2에서 보류됨)
6. 본인 탈퇴 방식 검토 (아래 "결정 대기" 참고)
7. Phase 4C 착수 승인 (작성자 연결, 대댓글, 본인 탈퇴, 공개 프로필)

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
- [x] Phase 4A: 로그인·로그아웃, role·status·token_version, 미들웨어, CSRF, 정지 차단, 테스트 (커밋 `422b275`, 브랜치 `feat/auth-roles`)
- [x] Phase 4B: 관리자 API, AdminActionLog, 관리자 화면 7개 (구현 완료. 브라우저 검증과 `orbit` 마이그레이션은 미완료)
  - [x] 관리자 임기 6개월 (`users.admin_expires_at`), 만료 시 자동 USER 강등 (docs/10 2-9절, 4B-2)
  - [x] 관리자 지명 → 대상자 수락, 자기 지명·자기 승인 금지, 수락 기한 14일 (D2 확정, 4B-2)
  - [x] 신규 관리자 임기는 수락 시각부터 시작 (확정, 4B-2)
  - [x] 갱신: 만료 30일 전부터 본인 요청, 다른 활성 관리자 1명 승인, 승인 시각부터 6개월 (D1·D3 확정, 4B-2)
  - [x] 만료 알림은 관리자 화면에만 표시, 외부 알림 미구현 (대시보드 경고, 4B-3a·3b)
  - [x] 모든 지명·수락·갱신·만료를 `admin_action_logs`에 사유와 함께 기록 (D4·E1 확정: `actor_type` USER·CLI·SYSTEM, 4B-2)
  - [x] 임기 만료로 0명이 되면 CLI로만 복구. 실행 조건과 절차는 2-9-7-1절 (E2·E3·E4 확정: 비밀번호 기본 미변경, 0명일 때만, SUSPENDED는 `--unsuspend`), 충돌 정책은 2-9-7절 (4B-2)
  - [x] 활성 관리자 1명일 때 임기·후임 지명 경고 표시, 임기 30일 이내 경고 (2-9-7-2절, E5 확정, 4B-3a·3b)
  - [x] 정지된 회원은 관리자 지명 대상에서 제외 (E5 확정, 4B-3a)
  - [x] 관리자 간 정지 허용 (Q3 확정, 마지막 관리자 보호 적용, 4B-3a)
  - [x] 다른 관리자가 작성한 콘텐츠도 관리자 권한으로 삭제 가능, 행위자와 사유를 감사 로그에 기록 (Q18 확정, 4B-3a)
  - [x] 댓글 소프트 삭제 (Q14 확정, 4B-3a)
  - [x] 4B-1 마이그레이션 0003: `orbit_test`에 적용·검증 완료 (테이블·CHECK·pending UNIQUE·CASCADE, 스키마 테스트 9건). `orbit` 적용은 별도 승인 후
  - [x] 4B-2 백엔드: 임기 자동 정리, 지명·수락·거절·갱신·승인·취소·감사 로그 API, 운영자 CLI 복구, 서비스·HTTP·동시성 테스트 (`orbit_test`에서 검증, 미커밋). 4A 테스트 2건은 의도된 계약 변경으로 갱신 (CLI는 0명일 때만, 사유 필수). 관리자 화면과 `orbit` 마이그레이션은 미완료
  - [x] 4B-2 추가: 지명 수락 시 지명자 자격 재검증 (지명자 실패 시 지명을 `CANCELLED`로 무효 처리 + 409 `NOMINATOR_NOT_ELIGIBLE`, 되살리지 않음, 방식 b), 잠금 순서 명시 (docs/10 2-9-8), 동시성 회귀 테스트 `admin-concurrency.test.js`
  - [ ] 재검토 대상: 관리자 전체 행 잠금과 활성 관리자 스캔이 `users` 전체를 잠근다 (인덱스 없음, 실측 293행). 회원 수 증가 시 잠금 범위 재검토 (docs/10 2-9-8)
  - [x] 결정 (2026-12-04): 지명자 자격 상실 시 지명은 되살리지 않는다 (방식 b, `CANCELLED` + 시스템 로그). 새 상태값이 필요해지면 마이그레이션 승인 필요
  - [ ] 마이그레이션 0003 (기존 관리자에게 6개월 임기 부여, D5 확정). 사전 점검: MySQL 8.0.16 이상(검증 환경 8.0.46), orbit_test 검증, ADMIN 목록 확인, orbit 백업 (docs/10 2-9-9절)
  - [x] 관리자 화면 7개: 대시보드, 회원 목록, 회원 상세·관리, 게시글·댓글 관리, 관리자 지명, 임기·갱신 관리, 감사 로그 (docs/10 2-10절, 4B-3b 구현. 브라우저 검증 미실시)
  - [x] 수락 시 대상이 정지 중이면 409 `TARGET_NOT_ELIGIBLE`, 요청은 PENDING 유지, 기한 내 정지 해제 시 재시도 가능 (2026-12-04 확정)
  - [x] 4B-3a 백엔드: 대시보드, 회원 목록·상세, 정지·수동 해제·강등, 지명 후보, 게시글·댓글 관리(삭제), 임기 정보(`adminTerm`). 테스트 `admin-member.test.js`, `admin-member-concurrency.test.js` (orbit_test). 복구 기능과 `orbit` 마이그레이션은 미구현
  - [x] 결정 (2026-12-04): 정지 중 관리자는 DB 역할을 ADMIN으로 유지하고 권한은 없다. 해제 시 임기가 남았으면 권한 복귀, 정지 중 임기가 끝났으면 USER로 강등 (테스트 `admin-suspend-term.test.js`)
  - [ ] 4B-3a 미결: 콘텐츠 삭제자·사유 컬럼 (마이그레이션 승인 후). 복구 기능 (운영 승인 후)
  - [x] 4B-3b 관리자 프론트엔드 (로그인·로그아웃, 가드, 7개 화면): 구현 및 클라이언트 테스트 34건 통과 (2026-12-04). 브라우저 시각 확인은 아직 안 함
  - [ ] 4B-3b 미결: 지명·요청 목록은 API에 아이디가 없어 `#회원번호`로 표시 (목록 응답에 작성자·대상 아이디 추가 여부 결정 필요). 로그인 후 원래 가려던 화면으로 돌아가는 기능 없음
  - [ ] 4B-3b 후속: docs/10 2-10-1절과 docs/04에 `serverNow` 응답 필드와 정지 종료 시각 기준(DB 시각) 명시 (4B-5와 함께)
- [ ] Phase 4C: 작성자 연결, 대댓글 2단계, 본인 탈퇴, 공개 프로필

### Phase 4B 브라우저 수동 검증 (미실시)

- [ ] 로그인 성공·실패, 정지 계정 안내(사유·해제 예정), 로그인 속도 제한 대기 안내
- [ ] 새로고침 후 세션 복구, 로그아웃 후 관리자 화면 접근 차단
- [ ] 화면을 보는 중 세션 만료(401) 시 로그인 화면으로 이동
- [ ] 지명 수락 후 새로고침 없이 관리자 화면으로 전환
- [ ] 회원 목록 필터·페이지, 본인 계정의 정지·강등 버튼 비활성화
- [ ] 정지 종료 시각: 과거 값 오류 문구, 미래 값 처리, 표시된 서버 시각과 DB 시각 일치
- [ ] 게시글·댓글 삭제, 삭제된 본문 표시, 사유 필수
- [ ] 지명 검색에서 `%`, `_`가 문자 그대로 검색되는지
- [ ] 갱신 요청은 만료 30일 이내에만 보이고, 본인 갱신 승인은 차단
- [ ] 감사 로그 필터, 날짜 형식 검사, 더 보기
- [ ] 720px 이하 모바일 레이아웃, 키보드 포커스, 화면에 영어 서버 문구 미노출
- [ ] 쿠키 플래그: HttpOnly, SameSite=Lax, 운영 환경에서 Secure

### Phase 4 후속 항목 (미결)

- [ ] `orbit` DB에 마이그레이션 0002·0003 적용 (별도 승인 전까지 금지)
- [ ] 본인 탈퇴 방식: 물리 삭제 유지 여부, `WITHDRAWN` 도입 여부 (현재 탈퇴 시 `admin_requests` 이력이 CASCADE로 삭제됨)
- [ ] 4B-5: docs/04 오류 코드 문서화, docs/10 2-10-1절에 `serverNow`와 정지 종료 시각 기준 명시
- [ ] 개선 후보: `code`가 없는 400 오류(예: 과거 종료 시각) 전용 문구, 지명·갱신 목록 100건 제한 해제(페이지 기능)
- [ ] 복구(restore) 기능: 운영 승인 후

---

## 결정 대기 (구현 전에 필요)

Phase 4A 이전에 정할 항목 (10번 문서 16절):

- [x] Q17 관리자 비밀번호 최소 길이 (확정: 12자, 4A 승인)
- [x] Q15 정지 중 프로필 수정 차단 (확정: 차단, 4A 승인)
- [x] Q3 관리자끼리 정지 가능 여부 (확정: 가능, 2026-12-04)

그 밖의 결정:

- [x] 09번 6-1: 삭제된 글에 댓글 허용 여부 (확정: 막음, Phase 2 승인)
- [x] 09번 6-1: 삭제된 글 상세 상태 코드 (확정: 200, Phase 2 승인)
- [x] 09번 6-3: 댓글 삭제 방식 (확정: 소프트 삭제, Q14, 2026-12-04)
- [ ] 프로필 페이지 기본 범위와 이미지 업로드 여부 (Q8, 견적 변동 큼)
- [ ] Q2 개인정보 보관 기간 (법무 확인 필요)
- [ ] `.gitignore`의 `CLAUDE.md` 제외 해제 여부 (현재 유지로 결정)
- [ ] 본인 탈퇴 방식 (물리 삭제 유지 / 소프트 탈퇴 전환): 2026-12-04 후속 검토로 기록. 바꾸려면 사용자 승인 필요

Phase 4B 관리자 임기 결정 (docs/10 14절 D1~D5, 2026-12-04 확정):

- [x] D1 갱신 요청 가능 기간: 만료 30일 전부터 만료 시각까지
- [x] D2 지명 수락 대기 기한: 지명 시각부터 14일 이내 수락, 이후 수락 불가
- [x] D3 갱신 승인 시 임기 계산: 승인 시각부터 6개월, 잔여 임기 누적 없음
- [x] D4 `admin_action_logs`: `admin_user_id` NULL 허용, `actor_type` `USER`·`CLI` 추가 (USER는 admin_user_id 필수, CLI는 NULL 허용). `SYSTEM`은 E1에서 추가
- [x] D5 마이그레이션 적용 시 기존 관리자에게 6개월 임기 부여

Phase 4B 확정 사항 (docs/10 14절 E1~E5, 2026-12-04):

- [x] E1 시스템 자동 만료의 `actor_type`: `SYSTEM` 추가 (확정, 2026-12-04). `actor_type`은 USER·CLI·SYSTEM, CLI와 SYSTEM은 `admin_user_id` NULL 허용, DB CHECK 반영
- [x] E2 CLI 복구 시 비밀번호: 기본은 변경하지 않음, `--set-password` 명시 시에만 변경 (확정)
- [x] E3 CLI 복구: 활성 관리자 0명일 때만 허용 (확정)
- [x] E4 CLI 복구 정책: ACTIVE는 일반 복구, SUSPENDED는 `--unsuspend`와 사유 필수, WITHDRAWN은 복구 불가, 상태 변경과 감사 로그는 같은 트랜잭션 (확정)
- [x] E5: 임기 만료 30일 이내 경고, 정지된 회원은 관리자 지명 대상에서 제외 (확정)
- [x] Q19 관리자 회원 목록·상세의 이메일 노출 범위 (확정: 목록 응답에 이메일 없음, 상세는 관리자 권한 확인 후 이메일 반환, 2026-12-04)

---

## 나중에 할 것 (Phase 0 이후 정리)

- [ ] `npm audit`: 클라이언트 77건 (critical 5, high 38). 별도 작업으로 다룸
- [ ] GitHub 저장소 이름을 Orbit으로 바꾸고 저장소 이전 (이전 후 푸터 링크와 `origin` 갱신)
- [ ] 원격에 `v0.1.0-legacy` 태그 push 여부 결정 (현재 로컬만 있음)
- [ ] `docs/07`~`10`의 과거 기록에 남은 `Bit-Universe` 표기는 그대로 둠 (기록용)
