# 14. Phase 3 구현 계획 (프론트 재구성)

- 작성일: 2026-12-04
- 상태: **Phase 3 구현 완료 (3-1~3-9).** 사용자 승인: Q1 권장안(대댓글 Phase 4 이관), Q2~Q5 권장안. 커밋·푸시·PR·머지·태그 없음. 커밋 제안은 10절
- 진행: 클라이언트 테스트 10건 통과 (`CI=true npx react-scripts test`), `react-scripts build` 경고 없이 성공. 실제 서버 연동 화면 확인은 아직 안 함 (9절)
- 근거: `docs/09-redesign-plan-v3.md` Phase 3, `docs/13-phase2-plan.md` 6절과 7절, `docs/12-phase1-stack-plan.md` 2절
- 제약: CLAUDE.md에 따라 **Vite, TanStack Query, Tailwind는 Phase 3 승인 전까지 사용하지 않는다.** 신규 라이브러리는 이 문서에서 승인받은 것만 추가한다. `bit_universe` DB는 건드리지 않는다.

---

## 1. 현재 상태 (기준선)

| 항목        | 현재 (`client/`)                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| 빌드        | CRA (`react-scripts` 5), JavaScript (`.js`/`.jsx` 혼용)                                                             |
| 라우팅      | `App.js`: `/`, `/posts`, `/posts/:postId`, `/about`, `/contact`                                                     |
| 서버 상태   | 컴포넌트마다 `useEffect`로 직접 호출. `client/src/api.js`에 모아 둠                                                 |
| 게시글 목록 | 배열을 기대함. 서버가 기본 20건만 주므로 **21건 이상이면 뒤쪽 글이 안 보임** (페이지 UI 없음)                       |
| 게시글 상세 | 삭제된 글(`isDeleted: true`)을 구분하지 않음. `title`·`content`가 `null`이라 빈 화면이 나옴                         |
| 댓글        | 삭제된 댓글(`content: null`, `isDeleted: true`)을 구분하지 않음. 빈 줄이 남음                                       |
| 수정        | 게시글 수정 UI 없음 (`PUT /api/posts/:id`는 서버에 있음)                                                            |
| 에러 처리   | `deletePost`, `createComment`, `deleteComment`는 try/catch 없음. 실패 시 아무 표시 없이 무시되거나 예외가 밖으로 샘 |
| 스타일      | `App.css`, `index.css`, `styles/Header.css`, `Sidebar.css`, `Footer.css`                                            |
| 테스트      | `App.test.js` 1건 (`react-scripts test`, Jest). 헤더에 "Orbit" 문구 확인                                            |
| 서버 계약   | Phase 2 완료. 삭제 상태 필드와 `code` 필드가 있음 (`docs/13` 2절, 4절)                                              |

---

## 2. Phase 3 범위 (docs/09 기준)

`docs/09` Phase 3 목록을 그대로 옮기되, 승인이 필요한 항목은 6절에서 따로 표시합니다.

| 번호 | 항목                                                             | 종류                   | 근거                                                           |
| ---- | ---------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------- |
| F1   | 게시글 수정 UI (`PUT /api/posts/:id`)                            | 기능                   | docs/09                                                        |
| F2   | 삭제된 게시글 화면 ("삭제된 게시글입니다" 표시, 본문 숨김)       | 기능                   | docs/09, docs/13 2-2                                           |
| F3   | 삭제된 댓글 표시 ("삭제된 댓글입니다", `content: null` 처리)     | 기능                   | docs/13 2-3 (결정 D3)                                          |
| F4   | 목록 페이지네이션 UI (`page`, `limit`, `X-Total-Count`)          | 기능                   | docs/13 3절. Phase 2에서 Phase 3으로 넘긴 항목                 |
| F5   | 에러 처리: 댓글 작성·삭제, 게시글 삭제, 수정의 실패 표시         | 기능                   | docs/09 (try/catch 누락 해소)                                  |
| F6   | 409 `POST_DELETED`, `COMMENT_DELETED` 등 `code` 기반 메시지 분기 | 기능                   | docs/13 2-2                                                    |
| F7   | About, Contact 보류 상태 유지                                    | 범위 제외              | docs/09 3절                                                    |
| F8   | **대댓글 작성 UI**                                               | **이관 제안 (7절 Q1)** | docs/09 완료 기준에 있으나 `comments.parent_id`는 Phase 4 항목 |
| S1   | Vite 전환 (CRA 제거)                                             | 스택                   | docs/09, docs/12 2절 (Phase 3에서 Vite와 TypeScript)           |
| S2   | 클라이언트 TypeScript 전환                                       | 스택                   | docs/12 2절                                                    |
| S3   | Tailwind CSS 도입, 기존 CSS 이관 후 삭제                         | 스택                   | docs/09 (CLAUDE.md 승인 전 금지 목록)                          |
| S4   | TanStack Query 도입                                              | 스택                   | docs/09 (CLAUDE.md 승인 전 금지 목록)                          |
| S5   | 테스트 러너 (CRA 제거 후 Jest 대체)                              | 스택                   | 7절 Q3                                                         |

> 완료 기준 (docs/09): "게시글 수정, 대댓글 작성, 삭제 상태 표시가 화면에서 동작." 대댓글 작성(F8)은 Phase 4 DB 변경(`parent_id`)이 먼저 있어야 하므로, 이 기준은 **F8을 Phase 4로 옮기는 쪽으로 정정**하는 것을 제안합니다 (Q1).

---

## 3. 현재 API 계약과 클라이언트 영향

| 요청                             | 응답                                                       | 클라이언트 처리                                       |
| -------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------- |
| `GET /api/posts?page=&limit=`    | 배열. 헤더 `X-Total-Count`                                 | 헤더를 읽어 페이지 수 계산 (F4)                       |
| `GET /api/posts/:id` (삭제됨)    | 200, `isDeleted: true`, `title`·`content` `null`           | 삭제 안내 화면 (F2)                                   |
| `PUT /api/posts/:id`             | 200 수정된 글. 삭제된 글이면 409 `POST_DELETED`            | 수정 폼, 409 메시지 (F1, F6)                          |
| `POST /api/comments` (삭제된 글) | 409 `POST_DELETED`                                         | 메시지 표시 (F5, F6)                                  |
| `GET /api/comments?postId=`      | 배열. 삭제된 댓글은 `isDeleted: true`, `content: null`     | 문구 치환 (F3)                                        |
| `DELETE /api/comments/:id`       | 200 (소프트 삭제)                                          | 목록의 해당 댓글을 "삭제된 댓글"로 바꿈 (F3)          |
| 에러 응답                        | `{ error, code? }` (Phase 2에서 `code`는 새 오류에만 추가) | `code`가 있으면 `code` 기준, 없으면 `error` 문구 사용 |

> 확인 필요: 현재 서버 에러 응답이 `{ error: "..." }` 문자열인지, `{ error: { code, message } }`인지 **구현 전에 `orbit_test` 특성 테스트 기준으로 다시 확인**한다. `docs/13` D5 결정(에러 형식 전환)은 CLAUDE.md상 승인 범위 밖이었으므로, 실제 응답 형식에 맞춰 클라이언트를 짠다.

---

## 4. 구현 순서 (승인 후, 단계마다 검증)

변경 폭을 줄이기 위해 **기능을 먼저 CRA에서 만들고, 도구 교체는 나중에** 합니다. 기능 단계에서 화면이 바뀌지 않는 것을 기준으로 삼습니다.

| 단계 | 내용                                                                                       | 승인 항목  | 검증                                                           |
| ---- | ------------------------------------------------------------------------------------------ | ---------- | -------------------------------------------------------------- |
| 3-0  | 이 계획 승인. CLAUDE.md의 "승인 전 금지" 목록 갱신                                         | Q1~Q5      | 문서                                                           |
| 3-1  | `api.js` 정리 (헤더 읽기, 에러 `code` 추출, 수정 함수 추가). 컴포넌트 직접 axios 호출 제거 | 없음       | `npm run build`, 기존 테스트                                   |
| 3-2  | F5, F6: 실패 처리와 메시지 (댓글, 삭제, 수정)                                              | 없음       | 수동 확인 (서버 실행)                                          |
| 3-3  | F2, F3: 삭제 상태 표시                                                                     | 없음       | 수동 확인                                                      |
| 3-4  | F1: 게시글 수정 UI                                                                         | 없음       | 수동 확인                                                      |
| 3-5  | F4: 페이지네이션 UI                                                                        | 없음       | 수동 확인 (21건 이상 데이터는 `orbit_verify`에서 만든 뒤 삭제) |
| 3-6  | S1, S2: Vite + TypeScript 전환. 기존 화면 동일성 확인                                      | Q2, Q3, Q5 | `npm run build`, 화면 비교                                     |
| 3-7  | S4: TanStack Query로 서버 상태 교체 (`useEffect` 호출 제거)                                | Q4         | 화면 비교, 캐시 무효화 확인                                    |
| 3-8  | S3: Tailwind 이관, 기존 CSS 파일 삭제                                                      | Q5         | 화면 비교 (헤더, 사이드바, 푸터 포함)                          |
| 3-9  | 문서 갱신: CLAUDE.md 클라이언트 규칙, README 기술 스택 표, docs 06 명령어                  | 없음       | 문서                                                           |

- 각 단계는 별도 커밋 후보로 나눈다 (커밋은 사용자 지시 후에만 수행).
- 테스트 데이터는 `orbit_verify`에서만 만들고, 검증 후 삭제. `orbit`과 `bit_universe`에는 쓰지 않는다.

---

## 5. 테스트 방침

- 화면 기능(F1~F6)은 **클라이언트 테스트**로 검증한다: 삭제된 글 표시, 삭제된 댓글 문구, 409 메시지, 페이지 버튼 동작.
- 서버 계약은 Phase 2 특성 테스트 61건을 그대로 유지한다. 클라이언트 작업으로 서버 응답을 바꾸지 않는다.
- S5 결정에 따라 테스트 러너가 달라진다 (Q3).

---

## 6. 위험과 대응

| 위험                                                   | 대응                                                                                            |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 목록이 배열이라 페이지 UI 추가 시 `X-Total-Count` 누락 | 헤더를 CORS 노출 없이 같은 출처에서 읽는지 먼저 확인 (CRA proxy와 프로덕션 모두 같은 출처)      |
| CRA 제거 중 기존 테스트 깨짐                           | 3-6 전에 `App.test.js`를 새 러너로 옮겨 1건 통과 확인                                           |
| Tailwind 이관 중 화면이 달라짐                         | 3-8 전에 화면 스크린샷 기준을 만든다 (브라우저에서 헤더, 사이드바, 게시글 목록, 상세 화면 캡처) |
| 수정 기능으로 `updated_at` 표시 혼동                   | 수정 여부는 목록에 표시하지 않음 (범위 밖). 상세에서 `updatedAt`이 있을 때만 표시               |
| 기존 로컬 DB `bit_universe` 데이터                     | 이 단계에서 건드리지 않음 (TODO 4번 미결정 유지)                                                |

---

## 7. 승인 요청 항목

| 번호   | 항목                                                      | 제안                                                                                                        | 이유                                                                                                                                             |
| ------ | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Q1** | 대댓글 작성 UI (F8)                                       | **Phase 4로 이관**. Phase 3 완료 기준은 "게시글 수정, 삭제 상태 표시, 페이지 이동"으로 정정                 | `parent_id` 마이그레이션이 Phase 4에 있음. Phase 3에서 만들면 DB 없는 UI가 됨                                                                    |
| **Q2** | Vite + TypeScript 전환 (S1, S2)                           | **승인** (docs/09, docs/12 2절에 이미 기록됨)                                                               | 이미 계획된 전환. 추가 라이브러리: `vite`, `@vitejs/plugin-react`, `typescript`, React 타입 패키지. 제거: `react-scripts`                        |
| **Q3** | 테스트 러너                                               | **Vitest + @testing-library/react 유지**. 새 패키지: `vitest`, `jsdom`. 서버의 `node:test`와 분리           | CRA의 Jest 설정을 Vite에서 그대로 쓸 수 없음. CLAUDE.md의 "추가 테스트 패키지 없음"은 **서버 테스트** 규칙이므로 클라이언트에 별도 승인이 필요함 |
| **Q4** | TanStack Query (S4)                                       | **승인**. 추가 라이브러리: `@tanstack/react-query`                                                          | docs/09에 있음. 수정·삭제 후 목록 갱신에 캐시 무효화가 필요함. 대안: 직접 `useState`로 구현 (승인 없이 가능하지만 중복 코드가 늘어남)            |
| **Q5** | Tailwind CSS (S3), 디렉토리 구조                          | **승인**. 추가: `tailwindcss`, `postcss`, `autoprefixer` (Vite 설정 기준). 기존 CSS 5개 파일은 3-8에서 삭제 | docs/09 결정 (v2 확정). CLAUDE.md 승인 목록에 추가 필요                                                                                          |
| **Q6** | `client/src/components/Footer.jsx` 디스크 변경 (TODO 3번) | 구현 전에 값을 확인하고 커밋 범위에 포함할지 결정                                                           | 현재 워킹 트리에 미커밋 변경이 있음. Phase 3 작업과 섞이지 않게 먼저 정리                                                                        |

> Q1~Q5의 승인 범위: 승인 시 CLAUDE.md "기술 스택" 섹션에 Phase 3 승인 스택을 기록하고, 승인되지 않은 항목은 사용하지 않는다.

---

## 8. 변경 이력

| 날짜       | 내용                                                                                                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-04 | 최초 작성. 현재 클라이언트 상태 기준선 기록. Q1~Q6 승인 대기                                                                                                                                                                                                        |
| 2026-12-04 | 사용자 승인으로 3-6~3-9 구현 (Vite+TS, Vitest, TanStack Query, Tailwind). 결과는 10절                                                                                                                                                                               |
| 2026-12-04 | 사용자 "시작" 지시로 3-1~3-5 구현. F1(수정 UI), F2·F3(삭제 상태), F4(페이지네이션), F5·F6(오류 처리). 테스트 10건 추가. Q1은 권장안대로 F8을 Phase 4로 옮기는 것으로 진행 (docs/09 완료 기준 정정은 승인 후 반영). Q6: `Footer.jsx`는 `git diff` 변경 없음 (정리됨) |

---

## 9. 미확인 항목 (구현 후 남은 검증)

- ~~실제 서버(`orbit_verify`)와 연결해 다음 화면을 눈으로 확인하지 않았음~~ → **10절에서 확인 (orbit_test, 브라우저 23/23)**
- ~~클라이언트 테스트 실행 시 "worker process has failed to exit gracefully" 경고가 나옴~~ → **10절에서 정리 (재현 안 됨, 원인 미확정)**

---

## 10. 구현 결과 (2026-12-04)

### 승인 결과

| 번호 | 항목                       | 결과          | 구현 메모                                                                         |
| ---- | -------------------------- | ------------- | --------------------------------------------------------------------------------- |
| Q1   | 대댓글 UI를 Phase 4로 이관 | 승인 (권장안) | docs/09 Phase 3 체크리스트와 완료 기준 정정                                       |
| Q2   | Vite + TypeScript          | 승인          | Vite 8, TypeScript 6 (strict). 루트 서버와 같은 주 버전                           |
| Q3   | Vitest                     | 승인          | Vitest 5 + jsdom. jest-dom은 Vitest용 진입점이 있는 6으로 올림                    |
| Q4   | TanStack Query             | 승인          | 5.x. 서버 상태 훅은 `client/src/queries/posts.ts`                                 |
| Q5   | Tailwind CSS               | 승인          | **Tailwind 4**. v3의 postcss·autoprefixer 대신 `@tailwindcss/vite` 사용 (v4 방식) |
| Q6   | Footer.jsx 미커밋 변경     | 정리됨        | `git diff`에 변경 없음                                                            |

### 추가로 바뀐 의존성 (승인 범위 안의 부속)

- 추가: `vite`, `@vitejs/plugin-react`, `typescript`, `@types/react`(18), `@types/react-dom`(18), `vitest`, `jsdom`, `@tanstack/react-query`, `tailwindcss`, `@tailwindcss/vite`
- 올림: `@testing-library/jest-dom` 5 → 6 (Vitest 진입점 `/vitest`)
- 제거: `react-scripts` (CRA)
- 그대로 둠: `@testing-library/user-event`(사용처 없음. 제거 여부는 별도 확인), `react-icons`, `axios`, `react-router-dom`

### 단계별 결과

| 단계    | 내용                                                       | 검증                                                                       |
| ------- | ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| 3-1~3-5 | 수정 UI, 삭제 상태, 페이지네이션, 오류 처리 (CRA 위)       | 테스트 10건, 빌드 성공                                                     |
| 3-6     | Vite + TypeScript, Vitest 전환. 파일을 `.ts`/`.tsx`로 변경 | 타입 검사 0건 오류, 테스트 11건, 빌드 성공, dev 프록시 `/api` → :5000 확인 |
| 3-7     | TanStack Query 전환. `useEffect` 호출 제거                 | 테스트 15건, 브라우저 시나리오 23/23, 회귀 7/7                             |
| 3-8     | Tailwind 전환. `App.css`, `styles/*.css` 삭제              | 스냅샷 11장 픽셀 비교 **전부 동일**, 시나리오 23/23, 회귀 7/7              |
| 3-9     | 문서 갱신 (CLAUDE.md, README, docs 05·06·09·14)            | —                                                                          |

### 구현 중 발견하고 고친 것

- **글 삭제 후 목록에 삭제된 글이 잠깐 남음** (TanStack 전환 직후 회귀 시나리오에서 발견). 삭제 성공 시 목록 캐시에서 바로 빼도록 고침.
- **폰트 `@import`가 Tailwind 규칙 뒤에 놓여 무시될 뻔함** (빌드 경고로 발견). 외부 서체 import를 맨 앞으로 옮김.
- **버튼 글꼴 상속:** 옛 CSS는 `button`에 본문 서체를 명시했는데, 새 코드는 부모(`font-mono`)를 상속함. `font-body` 명시로 고침.
- **댓글 제목 크기:** 옛 CSS에서 `.routerPages h3`(1.05rem)가 `section > h3`(0.9rem)보다 명시도가 높아 실제로는 1.05rem이었음. 옮길 때 명시도를 놓쳐 생긴 차이.

### 검증 방법과 결과

- **단위 테스트:** Vitest 15건 통과 (`App`, `PostDetail`, `Posts`, 유틸 4개 파일)
- **타입:** `tsc --noEmit` 오류 0건
- **빌드:** `npm run build` 성공. CSS 최적화 경고 없음. 출력에 인라인 스크립트 없음 (helmet CSP `script-src self`와 맞음)
- **실제 서버 + 브라우저 (Edge, Playwright):** 테스트 DB `orbit_test`에 서버를 띄우고 확인
  - 21건 이상 목록 페이지 이동 (1/5 → 2페이지, 겹침 없음, 잘못된 page 값은 1페이지)
  - 삭제된 글 상세 (안내 문구, 수정·삭제 버튼 없음, 댓글 입력 제한, 목록에서 제외)
  - 게시글 수정 저장과 새로고침 후 유지, 빈 제목 차단
  - 댓글 작성, 삭제 후 "삭제된 댓글입니다." 표시, 서버 응답의 `content: null`
  - 삭제된 글 댓글 작성 API 409 `POST_DELETED`
  - 결과: **23/23**. 콘솔 409는 의도한 실패 응답
- **회귀:** UI 글쓰기, 빈 값 안내, UI 글 삭제, 없는 글, 헤더, JS 오류 없음: **7/7**
- **서버 특성 테스트** (`npm run test:server`, `orbit_test`): 61/61 (서버 코드는 이번에 바꾸지 않음)
- **Tailwind 전후 스냅샷:** 홈, 소개, 목록 1·2페이지, 상세(일반·삭제·수정), 사이드바 닫힘, 모바일 목록·상세·홈 — 11장 **픽셀 단위 동일**

### Jest 종료 경고 (3번 요청)

- 병렬 워커에서 "worker process has failed to exit gracefully"가 처음 두 번의 전체 실행에서만 나왔고, 이후 6회 연속 재현되지 않음
- 파일별 실행, 2워커, 단일 프로세스(`-i`)에서도 나오지 않음
- 원인은 확정하지 못함. 현재 Vitest로 바뀌어 같은 경고가 나오는지는 Vitest 실행에서 보이지 않음 (4회 연속 정상)

### 마무리 검증 (2026-12-04)

- 클라이언트 테스트 `npm test`: 4개 파일 15건 통과
- 클라이언트 타입 `npx tsc --noEmit` (client): 오류 0건
- 서버 타입 `npm run typecheck`: 오류 0건. `npm run build:server` 성공
- 린트: `npm run lint` (서버) 0건, `npm run lint:client` (클라이언트) 0건
- 빌드 `npm run build`: 성공, 경고 없음
- 서버 특성 테스트 `npm run test:server`: 61/61 통과 (`orbit_test`). 주의: 이 테스트의 `before()`가 `orbit_test`의 `comments`, `posts`, `users`를 `TRUNCATE`함 (기존 동작, `orbit_test` 전용)
- 브라우저 상호작용 (Edge, Playwright, `orbit_test`): **19/19**
  - 버튼 hover: 위로 1px 이동, 그림자 2px → 3px
  - Tab 키 포커스: 글쓰기 버튼에 도달, focus-visible 외곽선 2px
  - 입력창 focus: 테두리 잉크색, 배경 흰색
  - 링크 밑줄: hover 시 0 → 100%, 전환 240ms, 마우스를 떼면 복귀
  - 사이드바 (데스크톱): 닫기 (width 0, hidden), 다시 열기 (200px)
  - 모바일: 메뉴 상단 가로 배치, 토글로 접힘, 헤더 52px
  - 가로 넘침: 데스크톱·모바일 모두 0px. 페이지 JS 오류 없음
- 레이아웃 스크린샷 검토 (데스크톱 목록·상세, 모바일 목록·상세): 깨짐 없음
- **같은 단계에서 고친 것:** Tailwind 4에서 `duration-fast`, `duration-slow` 클래스가 생성되지 않아 링크 밑줄 전환이 기본값 0.15s로 떨어져 있었음. `@theme`의 `--duration-*` 토큰은 `duration-(--duration-fast)` 형식으로 참조하도록 바꿈. 생성 CSS에 `transition-duration:var(--duration-slow)`가 들어가는 것을 확인
- 테스트 데이터: 검증용 `P3U` 행은 `orbit_test`에서 없어짐 (위의 `test:server` TRUNCATE로 제거). `orbit`에는 쓰기 작업을 하지 않음
- 개발 서버 (:5000) 종료

### 남은 사항

1. **npm audit (운영 의존성 7건): 조사 완료, 조치는 보류** (아래 "npm audit 조사")
2. **`@testing-library/*`가 `dependencies`에 있음.** CRA 시절 배치가 그대로 남은 것. `@babel/runtime` 경고가 여기서 옴. `devDependencies`로 옮기면 운영 목록에서 빠지지만 `package.json` 변경이므로 승인 후 진행. `@testing-library/user-event`는 사용처 없음
3. **Footer 저작권:** `© 2023–2026 Orbit`으로 수정 완료 (이전 `© 2023`에서 변경)
4. **`client/.env.production`:** CRA 전용 `INLINE_RUNTIME_CHUNK` 설정이라 삭제 완료
5. **클라이언트 린트:** `client/eslint.config.js` 추가 완료. `npm run lint:client`, CI 단계 추가. 서버 린트는 루트 `eslint.config.js`가 맡고 `client/**`는 무시 (충돌 없음)
6. **죽은 CSS 제거:** `.replies`, `.linkButton`, `.commentList .commentList` 등은 옮기지 않음

### npm audit 조사 (읽기 전용)

실행: `npm audit --omit=dev --json` (client). `npm audit fix`와 버전 변경은 하지 않음. 합계: critical 1, high 4, moderate 2.

| 패키지                                            | 심각도         | 설치 버전                | 경로                           | 브라우저 번들 포함                                             | 이 앱에서의 영향                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------- | -------------- | ------------------------ | ------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `axios`                                           | high           | 1.6.2 (직접, `^1.6.2`)   | 직접 의존                      | 포함 (XHR 어댑터)                                              | 낮음. 요청 URL은 `/api` 고정 + 사용자 값 치환만 쓰며 외부 호스트로 가지 않음. SSRF·Node http 어댑터 항목은 번들에 `http: null`이라 해당 없음. 다만 버전이 오래되어 advisory가 많음 (prototype pollution, header injection 등)                                                                            |
| `react-router-dom`                                | high           | 6.20.0 (직접, `^6.20.0`) | 직접 의존                      | 포함                                                           | 낮음. `navigate("/posts")`는 고정 경로, `Link`는 고정 경로 또는 서버가 준 숫자 id, `useSearchParams`의 page는 `parsePage`로 숫자 변환. 사용자 입력이 이동 목적지나 redirect로 가지 않아 open redirect·XSS 항목은 도달하지 않음. matchPath ReDoS(high)는 긴 URL 입력에서 이론상 가능하나 본인 탭에만 영향 |
| `react-router` 6.20.0, `@remix-run/router` 1.13.0 | high, moderate | —                        | `react-router-dom` 하위        | 포함                                                           | 위와 같음                                                                                                                                                                                                                                                                                                |
| `form-data` 4.0.0                                 | critical       | —                        | `axios/node_modules/form-data` | **미포함** (번들 안에는 `'multipart/form-data'` 문자열만 있음) | 없음. Node 전용 경로. 브라우저에서는 쓰이지 않음                                                                                                                                                                                                                                                         |
| `follow-redirects` 1.15.3                         | moderate       | —                        | `axios` 하위                   | **미포함**                                                     | 없음. Node http 어댑터 전용                                                                                                                                                                                                                                                                              |
| `@babel/runtime` 7.23.4                           | moderate       | —                        | `@testing-library/react` 하위  | **미포함**                                                     | 없음. 테스트 도구 경로이며 `dependencies`에 잘못 들어 있는 문제                                                                                                                                                                                                                                          |

**결론:** 이 앱의 실제 노출은 낮다. 번들에 실제로 들어가는 것은 `axios`와 `react-router-dom`이고, 그 advisory 대부분은 이 앱의 사용 경로(고정 URL, 상대 `/api`, 숫자 id)에서 도달하지 않는다. 그래도 두 패키지 모두 버전이 오래되어 업그레이드가 필요하다. `form-data`(critical)는 `axios`를 올리면 같이 정리된다. audit은 모든 항목에 수정 버전이 있다고 표시하지만, 구체 버전은 이번 조사에서 정하지 않았다.

**권장 후속 이슈:** (a) `axios`와 `react-router-dom`을 최신 패치 버전으로 올리고 특성 테스트·브라우저 검증 반복, (b) `@testing-library/*`를 `devDependencies`로 이동하고 `@testing-library/user-event` 제거 여부 결정. 둘 다 `package.json`과 `package-lock.json` 변경이므로 승인 후 진행.

### 커밋 제안

아직 커밋하지 않았습니다. 사용자 요청에 따라 2개 커밋으로 나눕니다. `TODO.md`는 사용자가 이미 수정해 둔 파일이라 두 커밋 어디에도 넣지 않습니다.

1. `feat(client): Phase 3 프론트엔드 재구성`
   - `client/` 전체 (수정, 삭제, 새 파일. `build/`는 .gitignore로 제외). 여기에는 `client/eslint.config.js`, `client/package.json`, `client/package-lock.json`, `client/index.html`, `client/vite.config.ts`, `client/tsconfig.json`, `client/src/**`, 옛 `.js`/`.jsx`/`.css` 삭제, `client/.env.production` 삭제가 포함됨
   - 루트 `package.json` (`test`, `lint:client` 스크립트)
   - `.github/workflows/ci.yml` (클라이언트 린트 단계)
   - 루트 `eslint.config.js` (주석만 변경)
2. `docs: Phase 3 결과 반영`
   - `README.md`, `docs/05-directory-structure.md`, `docs/06-development-guide.md`, `docs/09-redesign-plan-v3.md`, `docs/14-phase3-plan.md`

두 커밋 모두 끝에 승인된 Co-Authored-By 줄을 붙입니다. 커밋과 푸시는 지시가 있을 때 진행합니다.

**주의:** `CLAUDE.md`는 `.gitignore:158`에 있어 추적되지 않는다. 이번 변경(Vite·TypeScript·Tailwind 등 스택 갱신)은 로컬 파일에만 남고 커밋되지 않는다. 커밋에 포함할지, `.gitignore` 예외를 둘지는 사용자가 정해야 한다. 강제 추가(`git add -f`)는 하지 않았다.
