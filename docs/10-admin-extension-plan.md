# 10. 관리자 기능 확장 계획 (결정 반영본 v2)

- 작성일: 2026-12-03
- 기준 문서: `docs/09-redesign-plan-v3.md` (09번과 충돌 여부는 13절에서 확인)
- 이번 단계: **설계와 계획서 갱신만 수행.** 코드, DB 스키마, 의존성, 커밋, 푸시, PR 없음.

## 범례

| 표시 | 의미 |
| --- | --- |
| ✅ | **확정.** 사용자 결정 사항 그대로 |
| 🔶 | **설계 제안.** 확정 사항을 바탕으로 제가 세부 설계한 내용. 구현 전 확인 필요 |
| ❓ | **미확정 / 별도 검토.** 구현 범위에서 제외하고 나중에 결정 |

---

## 0. 결정 요약

| 항목 | 결정 | 표시 |
| --- | --- | --- |
| 정지 회원의 기존 글과 댓글 | 공개 유지. 정지와 콘텐츠 삭제는 별개 | ✅ |
| 정지 회원의 쓰기 작업 | 게시글, 댓글, 좋아요 등 모두 차단 | ✅ |
| 정지 기간 | 기간제와 무기한 모두 허용. 무기한은 `suspended_until = NULL` | ✅ |
| 기간제 정지 해제 | `suspended_until` 경과 시 자동 해제 | ✅ |
| 관리자 직접 해제 | 항상 가능 | ✅ |
| 탈퇴 회원의 글과 댓글 | 유지. 작성자는 "탈퇴한 회원"으로 표시 | ✅ |
| 탈퇴 후 개인정보 노출 | 기존 콘텐츠 응답에 이메일 등 개인정보를 포함하지 않음 | ✅ |
| 탈퇴 회원 개인정보 익명화, 실제 삭제 | 별도 검토 | ❓ |
| IP 주소 수집 | 기본 수집하지 않음. 예외: 비회원 글쓰기의 HMAC 값과 부분 IP (3-10절, 2026-12-05; 댓글은 3-11절). 부분 IP는 2026-12-18부터 공개 응답과 공개 화면에 표시하지 않고 관리자 화면에만 둔다 (3-13절) | ✅ |
| 관리자 로그 기록 항목 | 관리자 ID, 작업 종류, 대상 ID, 사유, 작업 시각 | ✅ |
| 보안 감사용 IP 수집 | 요구 발생 시 별도 검토 | ❓ |
| 회원 API | **A 선택** | ✅ |
| 프로필 페이지 | 필요 | ✅ |
| 공개 회원 목록, 이메일 공개 | 허용하지 않음 | ✅ |
| 공개 프로필 API와 본인 개인정보 API | 분리 | ✅ |
| 공개 가능 정보 | 아이디, 닉네임, 프로필 이미지, 자기소개 | ✅ |
| 이메일 | 본인에게만 제공 | ✅ |

---

## 1. 목표

Orbit을 게시글·댓글 플랫폼에서 **회원과 콘텐츠를 운영할 수 있는 플랫폼**으로 확장합니다.

원칙:

1. **백엔드가 권한의 최종 판단자.** 프론트의 메뉴 숨김은 편의 기능.
2. **기본 거부.** 명시적으로 허용되지 않은 요청은 거부.
3. **파괴적 작업은 사유와 함께 기록.**
4. **소프트 삭제 우선.** 관리 화면에서 물리 삭제는 하지 않음.
5. **정지와 삭제는 분리.** 계정 상태와 콘텐츠 상태는 독립적으로 관리.

---

## 2. 권한 체계

### 2-1. 역할 ✅

| 역할 | 설명 | 부여 |
| --- | --- | --- |
| `USER` | 일반 회원. 기본값 | 가입 시 자동 |
| `ADMIN` | 운영 관리자 | 기존 ADMIN이 지명 → 대상자 수락 (2-9절), 또는 CLI 스크립트. 임기 6개월 |

- 역할은 하나. 중간 역할(모더레이터)은 MVP에서 만들지 않음.
- 공개 회원가입으로 ADMIN이 되는 경로는 없음.

### 2-2. 초기 관리자 생성 🔶

- CLI 스크립트 `npm run admin:create -- --email <이메일>`로 기존 계정을 ADMIN으로 승격.
- 웹에 노출되지 않음. 환경변수 기반 부트스트랩은 Phase 5에서 필요 시 추가.
- CLI로 만든 관리자도 웹에서 만든 관리자와 **같은 6개월 임기**를 가진다 (2-9절). 만료 후에는 CLI 또는 재지명으로만 복구한다.

### 2-3. 접근 범위 🔶

| 대상 | 비로그인 | USER 본인 | USER 타인 | ADMIN |
| --- | --- | --- | --- | --- |
| 공개 게시글 목록·상세 | ✅ 조회 | ✅ | ✅ | ✅ |
| 삭제된 게시글 상세 (사용자) | 본문 없이 "삭제된 게시글입니다." | 동일 | 동일 | — |
| 삭제된 게시글 상세 (관리자) | — | — | — | 본문 포함 |
| 게시글·댓글 수정, 삭제 | ❌ (비회원 글·댓글은 작성 때 비밀번호로 수정·삭제, 3-10·3-11절) | 본인 것만 | ❌ | 관리자 삭제 API로만 |
| 공개 프로필 조회 | ✅ | ✅ | ✅ | ✅ |
| 본인 개인정보 조회·수정 | ❌ | ✅ | ❌ | ❌ (타인 것 조회 불가) |
| `/api/admin/*` | 401 | 403 | 403 | ✅ |

- 401: 인증되지 않음. 403: 인증됐지만 권한 없음.

### 2-4. 백엔드 검증 흐름 🔶

```
요청
 → requireAuth         : 토큰 검증 + DB에서 사용자 조회 (role, status, token_version)
 → requireActive       : status가 SUSPENDED / WITHDRAWN이면 거부
 → requireRole(ADMIN)  : /api/admin/* 라우터 전체에 적용
 → controller
 → service             : 대상 리소스 권한 재확인
 → repository
```

- 역할과 상태는 토큰이 아니라 **요청마다 DB에서 조회**. 강등과 정지가 토큰 만료를 기다리지 않도록 함.
- `/api/admin` 라우터에 역할 미들웨어를 **라우터 단위로** 한 번에 연결.

### 2-5. 정지 계정의 기존 세션 무효화 🔶

- 방법: `users.token_version` 컬럼을 두고, 토큰에 발급 시점의 버전을 담음. `requireAuth`가 DB 값과 비교.
- 정지, 탈퇴, 강등 시 `token_version`을 증가시키면 **기존 토큰이 즉시 무효**.
- 요청마다 DB 조회를 하므로 정지 상태 확인은 어차피 발생. 추가 비용은 `token_version` 비교뿐.
- 쿠키 자체도 로그아웃 시 제거. 세션 테이블 방식은 사용하지 않음 (규모 대비 과함).
- 대안(❓): Redis 기반 블랙리스트. 현재 규모에서는 도입하지 않음.

### 2-6. CSRF와 보안 보완 🔶

- 상태 변경 요청(POST, PATCH, PUT, DELETE)에 `SameSite=Lax` 쿠키와 CSRF 토큰 함께 사용.
- `/api/admin/*`에 별도 rate-limit.
- 관리자 비밀번호 최소 길이 12자 이상 🔶 (일반 회원 정책은 별도 확정).
- 2단계 인증(2FA)은 MVP 제외. ❓

### 2-7. 마지막 관리자 보호 🔶

- 활성 상태의 ADMIN이 **최소 1명**은 항상 남아야 함.
- 강등, 정지, 탈퇴 요청이 마지막 ADMIN을 대상으로 하면 **409 `LAST_ADMIN`**.
- 판단은 트랜잭션 안에서 `SELECT ... FOR UPDATE`로 ADMIN 행을 잠그고 개수를 확인. 동시 요청으로 0명이 되는 상황을 막음.

### 2-8. 관리자 본인과 관리자 대상 처리 정책 🔶

| 상황 | 정책 |
| --- | --- |
| 관리자가 **본인**을 정지, 강등, 탈퇴 | 불가. 403 `SELF_TARGET_FORBIDDEN` |
| 관리자가 **다른 관리자**를 정지 | 가능. 단, 2-7의 마지막 관리자 보호 적용 |
| 관리자가 다른 관리자의 **삭제된 글** 복구 | 가능 |
| 다른 관리자가 작성한 콘텐츠를 관리자가 삭제 | 가능 (Q18 확정). 사유 필수. 행위자와 사유를 감사 로그에 기록 |

> 관리자끼리 정지할 수 있는지는 ✅ **확정 (Q3, 2026-12-04): 관리자 간 정지 허용.** 단, 2-7절의 마지막 관리자 보호를 적용한다.

### 2-9. 관리자 임기·지명·갱신 🔶 (4B 설계)

관리자 권한은 가입 승인이나 영구 부여가 아니라 **6개월 임기**로 준다. 임기가 끝나면 권한은 자동으로 사라지고, 계속 맡으려면 갱신 승인을 받아야 한다.

#### 2-9-1. 확정 정책 ✅

| 항목 | 정책 |
| --- | --- |
| 임기 | 6개월. `users.admin_expires_at`에 만료 시각을 기록 |
| 지명 | 활성 관리자(`ACTIVE`)가 활성 `USER`를 지명. 수락 기한은 지명 시각부터 14일 (D2 확정) |
| 수락 | 대상자 본인이 직접 수락해야 `ADMIN`이 됨. 수락 전에는 권한 없음. **임기는 수락 시각부터 시작**. 14일 안에 수락하지 않으면 만료되고 이후 수락 불가 |
| 자기 지명 금지 | 관리자가 본인을 지명하면 403 `SELF_TARGET_FORBIDDEN` |
| 자기 승인 금지 | 갱신 요청자는 본인의 갱신을 승인할 수 없음. 403 `SELF_APPROVAL_FORBIDDEN` |
| 갱신 | 만료 30일 전부터 만료 시각까지 본인이 요청하고, **다른 활성 관리자 1명**이 승인 (D1 확정). 승인 시각부터 6개월 (D3 확정), 잔여 임기 누적 없음 |
| 만료 알림 | 관리자 화면에 남은 기간 표시. 응답의 `adminExpiresAt`으로 전달 |
| 외부 알림 | 이메일 등 외부 알림은 별도 승인 전까지 구현하지 않음 |
| 최초 관리자 | 기존 CLI(`admin:create`)로 생성. 동일하게 6개월 임기 적용 |
| 감사 기록 | 지명·수락·거절·취소·갱신 요청·승인·거절·만료와 CLI 부여를 모두 `admin_action_logs`에 **사유와 함께** 기록 |
| 만료자 차단 | 만료된 관리자는 `/api/admin/*`와 지명·승인 기능을 모두 사용할 수 없음 |
| 권한 판정 | 요청마다 DB에서 판정. 기존 세션이 만료 후에도 권한을 유지하지 않음 |

#### 2-9-2. 유효 권한 판정 (단일 기준) 🔶

```
effective_role = (role = 'ADMIN'
                  AND admin_expires_at > NOW()
                  AND effective_status = 'ACTIVE') ? 'ADMIN' : 'USER'
```

- `effective_status`는 2-5절과 3-3절의 정지 기간 자동 해제 규칙을 그대로 쓴다.
- `requireRole(ADMIN)`, 지명·승인 서비스, 세션 조회(`Session.findActive`) 모두 이 판정식을 쓴다. 판정 로직을 여러 곳에 중복하지 않는다.
- 임기 만료는 조회 시점에 바로 반영된다. 강등 행 갱신(`role = 'USER'`)은 뒤의 정리 작업이 맡는다 (2-9-5절).

#### 2-9-3. 데이터 모델 (설계안, 마이그레이션은 4B에서 작성) 🔶

- `users.admin_expires_at DATETIME NULL` 추가.
- `admin_requests` 테이블 신설.

| 컬럼 | 설명 |
| --- | --- |
| `id` | PK |
| `type` | `NOMINATION` 또는 `RENEWAL` |
| `target_user_id` | 지명 대상 또는 갱신 요청자 |
| `requested_by` | 지명한 관리자 또는 갱신을 요청한 관리자 |
| `status` | `PENDING`, `ACCEPTED`, `REJECTED`, `APPROVED`, `CANCELLED`, `EXPIRED` |
| `decided_by` | 수락·거절·승인·취소를 처리한 사용자 (해당 없으면 NULL) |
| `reason` | 요청 사유 (필수, 500자 이하) |
| `expires_at` | 지명 수락 대기 기한 또는 갱신 요청 마감 |
| `pending_key` | `status='PENDING'`일 때만 `CONCAT(type, ':', target_user_id)`, 그 밖에는 NULL. **VIRTUAL 생성 컬럼** (STORED면 대상 FK의 CASCADE가 실패함을 4B-1에서 확인) |
| `created_at`, `decided_at` | 시각 |

- `UNIQUE(pending_key)`: 같은 대상에 대기 중 요청이 둘 생기지 않도록 DB에서 막는다. MySQL은 부분 인덱스가 없으므로 NULL이 여러 개 허용되는 생성 컬럼으로 대신한다.
- 인덱스: `(target_user_id, status)`, `(status, expires_at)`.

#### 2-9-4. 상태 전이 🔶

지명(NOMINATION)

| 현재 | 행위자 | 다음 | 조건 |
| --- | --- | --- | --- |
| (없음) | 활성 관리자 | `PENDING` | 대상은 활성 `USER`이며 정지된 회원이 아님 (E5 확정). 본인 아님. 대기 중 요청 없음. 사유 필수 |
| `PENDING` | 대상 본인 | `ACCEPTED` | `expires_at`(지명 시각 + 14일) 이내. 대상의 `role = ADMIN`, `admin_expires_at = 수락 시각 + 6개월`. 수락 시점에 대상이 정지 중이면 409 `TARGET_NOT_ELIGIBLE`, 요청은 `PENDING` 유지, 기한 내 정지가 풀리면 재시도 가능 (2026-12-04 확정, 사용자 지시. 지명 시점 차단인 E5와는 별도 규칙). 지명자도 수락 시점에 활성 관리자(임기 내, 정지 아님)여야 한다. 아니면 요청을 `CANCELLED`(시스템 무효, 로그 `ADMIN_NOMINATION_INVALIDATE`)로 바꾸고 409 `NOMINATOR_NOT_ELIGIBLE`. 자격이 회복돼도 되살리지 않으며 새 지명이 필요하다 (2026-12-04 확정, 방식 b. 새 상태값 없이 기존 `CANCELLED` 사용, 신규 상태는 마이그레이션 승인 후) |
| `PENDING` | 대상 본인 | `REJECTED` | 사유 선택 |
| `PENDING` | 지명한 관리자 | `CANCELLED` | 사유 필수 |
| `PENDING` | 시스템 | `EXPIRED` | `expires_at` 경과 (지명 후 14일, D2 확정). 경과 후 수락 시도 시에도 `EXPIRED`로 바꾸고 409 `REQUEST_EXPIRED` |

갱신(RENEWAL)

| 현재 | 행위자 | 다음 | 조건 |
| --- | --- | --- | --- |
| (없음) | 본인 (`ADMIN`) | `PENDING` | 갱신 기간 안 (2-9-6절). 사유 필수 |
| `PENDING` | 다른 활성 관리자 | `APPROVED` | 승인자 ≠ 요청자. `admin_expires_at = 승인 시각 + 6개월` (D3 확정) |
| `PENDING` | 다른 활성 관리자 | `REJECTED` | 사유 필수 |
| `PENDING` | 요청자 본인 | `CANCELLED` | 사유 필수 |
| `PENDING` | 시스템 | `EXPIRED` | 요청자의 임기 만료, 또는 `expires_at` 경과 |

- 모든 전이는 **대상 `users` 행과 `admin_requests` 행을 `FOR UPDATE`로 잠근 뒤** 실행한다.
- 상태 변경은 조건부 UPDATE(`WHERE id = ? AND status = 'PENDING'`)로 하고, 영향 행이 1이 아니면 409 `REQUEST_ALREADY_PROCESSED`로 응답한다. 같은 요청을 두 관리자가 동시에 승인해도 한 번만 처리된다.
- 상태 변경과 `admin_action_logs` INSERT는 같은 트랜잭션에서 한다 (7-4절). 예외: 기한이 지난 수락 시도는 `EXPIRED` 상태와 로그를 **커밋한 뒤** 409를 응답한다. 같은 트랜잭션에서 에러를 던지면 기록이 롤백되므로, 구현 시 이 순서를 지킨다. 이 경우 권한은 부여되지 않는다.

#### 2-9-5. 임기 만료 처리 🔶

- **즉시 판정**: 2-9-2의 판정식으로 만료를 바로 반영한다. 만료된 관리자는 어떤 관리자 API에서도 403 `FORBIDDEN_ROLE`이다.
- **정리 작업**: `settleExpiredAdmins()`가 `role = 'ADMIN' AND admin_expires_at <= NOW()`인 행을 찾아 `role = 'USER'`, `admin_expires_at = NULL`로 바꾸고 `token_version`을 올린 뒤 `ADMIN_TERM_EXPIRE`를 기록한다. 트랜잭션 안에서 행을 잠근 뒤 다시 확인하므로 여러 번 실행해도 결과가 같다 (멱등).
- 실행 시점: 관리자 API와 지명·승인 요청이 트랜잭션을 시작하기 전, 그리고 로그인 시. 별도 스케줄러는 쓰지 않는다 (새 의존성 없음).
- 기록 방식: `ADMIN_TERM_EXPIRE`와 `ADMIN_NOMINATION_EXPIRE`는 사람이 한 작업이 아니므로 `actor_type = 'SYSTEM'`, `admin_user_id = NULL`로 기록한다 (E1 확정).
- 만료 시 대기 중인 요청 처리는 2-9-4절 표를 따른다. 지명 `PENDING`은 그대로 두고 기한이 지나면 `EXPIRED`가 된다. 요청자 자신이 만료된 갱신 `PENDING`은 `EXPIRED`로 바꾼다.

#### 2-9-6. 갱신 기간 🔶

- 갱신 요청은 **만료 30일 전부터 만료 시각까지** 가능 (D1 확정). 기간 밖의 요청은 409 `RENEWAL_WINDOW_CLOSED`.
- 만료된 관리자는 갱신할 수 없다. 권한이 없으므로 **재지명**을 받아야 한다.
- 승인 시 임기는 승인 시각부터 6개월로 다시 계산한다. 남은 기간을 누적하지 않는다 (D3 확정).

#### 2-9-7. 마지막 관리자와 임기 만료의 충돌 정책 🔶

- **임기 만료는 2-7절의 마지막 관리자 보호로 막지 않는다.** 막으면 임기가 끝난 관리자가 권한을 계속 가지므로, "만료 시 USER로 강등"이라는 원칙과 충돌한다.
- 만료로 활성 관리자가 **0명**이 되는 것은 허용한다. 이 상태에서는 관리자 화면과 지명·승인이 모두 막힌다.
- 0명 상태의 복구는 **서버 운영자의 CLI**(`admin:create`, 6개월 임기 부여)로만 한다. 웹에는 복구 경로를 두지 않는다. 복구는 `ADMIN_CLI_GRANT`로 기록한다.
- 활성 관리자가 1명만 남은 경우의 경고 표시는 2-9-7-2절을 따른다. 외부 알림은 없다.
- 지명 수락이 만료 직전과 겹치면 수락 시각 기준으로 새 임기가 시작된다. 이 경우에도 관리자 0명 상태는 생기지 않는다.
- 갱신 승인자가 승인 트랜잭션 안에서 활성 관리자가 아니면 403 `FORBIDDEN_ROLE`로 막힌다. 승인자 행을 잠근 뒤 판정하므로, 승인자가 같은 순간 만료되거나 정지되어도 이중 승인은 생기지 않는다.

##### 2-9-7-1. 0명 상태의 CLI 복구 절차 🔶

임기 만료로 활성 관리자가 0명이 되면 웹에서는 아무도 복구할 수 없다. 복구는 서버 운영자가 CLI로만 한다.

실행 조건 (모두 충족해야 함):

| 조건 | 내용 |
| --- | --- |
| 실행 권한 | 서버 셸, `.env`, DB 접근이 가능한 운영자만 실행. 웹 API는 두지 않음 |
| 0명 상태 | 트랜잭션 안에서 유효 관리자(2-9-2 판정식) 수가 **0명**일 때만 허용. 1명 이상이면 거부하고 웹 지명 절차를 안내 (E3 확정) |
| 대상 계정 | 존재해야 함. ACTIVE는 일반 복구. SUSPENDED는 `--unsuspend`를 명시하고 사유 필수. WITHDRAWN은 복구 불가 (E4 확정) |
| 사유 | `--reason` 필수. 1~500자 (D4의 CLI 행위자는 사유 입력값을 기록) |
| 정지 필드 | `--unsuspend`로 SUSPENDED를 해제할 때만 `suspended_*`를 초기화한다 |
| 비밀번호 | 기본은 변경하지 않음. `--set-password`를 명시한 경우에만 `ORBIT_ADMIN_PASSWORD` 값으로 바꾸고, 12자 이상 정책(Q17)을 적용 (E2 확정) |

절차:

1. 운영자가 0명 상태를 DB에서 확인한다. 판정식으로 `role = 'ADMIN'` 개수를 세는 조회를 사용한다.
2. `npm run admin:create -- --email <이메일> --reason "<사유>"`를 실행한다.
3. CLI가 트랜잭션을 연다. 활성 관리자 행을 `FOR UPDATE`로 잠그고 0명을 **다시** 확인한 뒤, 대상 행을 잠근다.
4. 대상을 `role = ADMIN`, `admin_expires_at = 실행 시각 + 6개월`, `token_version + 1`로 바꾸고 기존 세션을 삭제한다. `--unsuspend`를 쓴 경우에만 정지 필드를 초기화하고 `status = ACTIVE`로 바꾼다. `--set-password`를 쓴 경우에만 비밀번호를 바꾼다.
5. 같은 트랜잭션에서 `ADMIN_CLI_GRANT`를 기록한다. `actor_type = 'CLI'`, `admin_user_id = NULL`, 입력한 사유를 남긴다. `--unsuspend`를 쓴 경우 `USER_UNSUSPEND`도 같은 트랜잭션에서 `actor_type = 'CLI'`로 기록한다.
6. 결과를 표준 출력한다. 실패하면 종료 코드 1로 끝나고 아무것도 바뀌지 않는다.
7. 복구된 관리자는 로그인해 임기를 확인하고, 후임 지명을 진행한다.

- `--unsuspend`, `--set-password`, `--reason`은 CLI 옵션이다. 정지 해제와 권한 부여는 한 트랜잭션에서 실행되며, 감사 로그도 같은 트랜잭션에 들어간다.
- WITHDRAWN 대상은 옵션과 무관하게 거부한다 (Q16: 탈퇴 계정 복구 절차 미도입).
- 2-2절의 기존 `admin:create`는 최초 생성용이다. 복구에 쓰는 것도 같은 명령이지만, 실행 조건(0명, ACTIVE 대상, 사유)은 복구 경로에서만 추가로 검사한다.
- 웹이나 API로 CLI 복구를 노출하지 않는다. 관리자 계정이 없는 상태에서 웹 경로가 생기면 권한 우회가 된다.

##### 2-9-7-2. 관리자 화면의 경고 표시 🔶

| 조건 | 대상 | 표시 |
| --- | --- | --- |
| 활성 관리자가 1명뿐 | 그 관리자 | 상단 경고: "마지막 관리자입니다. 임기 N일 남음. 후임 지명: 없음 또는 대기 중(수락 기한 N일)" |
| 임기 30일 이내 (E5 확정) | 본인 | "갱신 요청 가능. 만료일 YYYY-MM-DD" |
| 지명 대기 중 | 대상 회원 | 로그인 후 "관리자 지명을 받았습니다. 수락 기한 YYYY-MM-DD" |

- 경고는 관리자 화면과 지명 대상자 화면에만 표시한다. 이메일 등 외부 알림은 없다 (별도 승인 전까지 미구현).
- 표시 값은 `GET /api/auth/me`의 `adminExpiresAt`과 대기 중 요청 정보로 계산한다. 화면이 임의로 계산하지 않는다.

#### 2-9-8. 동시성 규칙 🔶

- 2-7절의 `assertNotLastActiveAdmin`을 강등·정지·탈퇴 경로와 같은 방식으로 쓴다.
- 지명 수락과 지명 취소, 갱신 승인과 갱신 취소, 승인과 임기 만료 정리가 경쟁하면, 먼저 잠근 쪽이 이기고 나머지는 조건부 UPDATE 실패로 409가 된다.
- 잠금 순서는 모든 경로에서 같다: **① `users` 행을 PK(`id`) 오름차순으로 잠근다 → ② `admin_requests` 행을 잠근다.** 교착을 막기 위해 순서를 고정한다. (2026-12-04 명시, 코드 주석과 함께 적용)
  - 지명: 지명자·대상 → 요청 생성
  - 수락: 지명자·대상 → 요청 (지명자 자격과 대상 자격을 같은 트랜잭션에서 확인, 지명자 실패 시 지명 무효 `CANCELLED` + 409 `NOMINATOR_NOT_ELIGIBLE`)
  - 승인·거절: 관리자 전체 + 승인자·요청자 → 요청
  - 취소: 요청자 → 요청
  - 임기 정리(`settleExpired`): 만료된 관리자 행 → 만료 대기 요청 (별도 트랜잭션)
  - CLI 복구: 관리자 행 → 활성 관리자 스캔 → 대상
  - 권한 해제(강등·정지·탈퇴 guard): 관리자 전체 + 대상 → 개수 확인
- **현재 방식의 전제와 재검토 대상**: `role`·임기 조건에 인덱스가 없어 관리자 전체 잠금과 활성 관리자 스캔은 `users` 전체를 PK 순서로 훑으며 모든 행을 잠근다 (REPEATABLE READ, 실측 `EXPLAIN`: type index PRIMARY, 293행). 교착 방지는 이 스캔 순서에 기대고 있다. 회원 수가 늘면 잠금 범위와 대기 시간이 커지므로 재검토한다. 인덱스를 추가하거나 격리 수준을 바꾸면 이 전제를 다시 확인한다.

#### 2-9-9. 관리자 권한과 기존 데이터 🔶

- CLI `promoteToAdmin`은 `admin_expires_at = NOW() + 6개월`을 설정한다. 또한 정지 필드(`suspended_*`)를 지운다. 4A 보완 때 확인된 항목이며 4B에서 처리한다.
- **사전 점검 (적용 전 모두 통과)**: ① MySQL 버전 8.0.16 이상 (CHECK 제약). 미만이면 중단 ② `orbit_test`에서 적용·롤백 확인 ③ 6개월 임기를 줄 기존 ADMIN 목록 확인 (D5) ④ `orbit` 백업 후 적용. `orbit` 적용은 사용자 승인 후에만 한다.
- 권한 부여와 해제는 모두 `token_version`을 올린다. 기존 세션은 다음 요청부터 무효다.
- 마이그레이션 0003은 `users.admin_expires_at`, `admin_requests`, `admin_action_logs` 변경(2-9-10절)을 담는다. 기존 ADMIN 행은 `admin_expires_at`이 NULL이고, 2-9-2의 판정식은 NULL을 권한 없음으로 본다. 그대로 적용하면 **기존 관리자가 적용 즉시 권한을 잃는다.** 적용 시점에 기존 관리자에게 6개월 임기를 부여한다 (D5 확정). 마이그레이션 0003에서 `role = 'ADMIN'`인 행에 `admin_expires_at = NOW() + INTERVAL 6 MONTH`를 설정한다.

#### 2-9-10. 감사 로그 확장 🔶

- `admin_action_logs.admin_user_id`를 NULL 허용으로 바꾸고, `actor_type ENUM('USER', 'CLI', 'SYSTEM') NOT NULL DEFAULT 'USER'`를 추가한다 (D4 승인, E1에서 `SYSTEM` 추가 승인).
- 규칙: `actor_type = 'USER'`이면 `admin_user_id`가 필수. `CLI`와 `SYSTEM`이면 `admin_user_id`는 NULL이다.
- DB에서도 강제한다: `CHECK (actor_type <> 'USER' OR admin_user_id IS NOT NULL)`. MySQL 8.0.16 이상에서 적용된다.
- 시스템 자동 만료는 `actor_type = 'SYSTEM'`으로 기록한다 (E1 확정).
- 7-3절 액션 목록에 아래 항목을 추가한다 (대상 유형은 모두 `USER`, 대상 ID는 회원 ID).

| action | 시점 |
| --- | --- |
| `ADMIN_NOMINATE` | 지명 |
| `ADMIN_NOMINATION_ACCEPT` | 지명 수락 (권한 부여) |
| `ADMIN_NOMINATION_REJECT` | 지명 거절 |
| `ADMIN_NOMINATION_CANCEL` | 지명 취소 |
| `ADMIN_NOMINATION_EXPIRE` | 지명 기한 만료 |
| `ADMIN_RENEW_REQUEST` | 갱신 요청 |
| `ADMIN_RENEW_APPROVE` | 갱신 승인 |
| `ADMIN_RENEW_REJECT` | 갱신 거절 |
| `ADMIN_RENEW_CANCEL` | 갱신 요청 취소 |
| `ADMIN_TERM_EXPIRE` | 임기 만료 정리 (강등) |
| `ADMIN_CLI_GRANT` | CLI로 권한 부여 (최초 또는 복구) |

- 모든 항목은 `reason`을 필수로 한다. 시스템 자동 만료는 고정 사유 문구를 쓰고 (예: "임기 만료 자동 강등"), CLI는 `--reason` 입력값을 쓴다.

#### 2-9-11. API 초안 🔶 (구현 시 `docs/04`에 반영)

| 메서드 | 경로 | 권한 | 설명 |
| --- | --- | --- | --- |
| POST | `/api/admin/admin-nominations` | ADMIN | 지명 (`userId`, `reason`) |
| POST | `/api/admin/admin-requests/:id/cancel` | ADMIN (요청자) | 지명·갱신 취소 |
| POST | `/api/admin/admin-requests/:id/approve` | ADMIN (승인자) | 갱신 승인 |
| POST | `/api/admin/admin-requests/:id/reject` | ADMIN (승인자) | 갱신 거절 |
| POST | `/api/admin/admin-renewals` | ADMIN (본인) | 갱신 요청 |
| GET | `/api/admin/admin-requests` | ADMIN | 요청 목록 (상태, 유형 필터) |
| POST | `/api/admin-nominations/:id/accept` | 로그인, 대상 본인 | 지명 수락. 권한이 없는 회원도 수락하므로 `/api/admin` 밖에 둔다 |
| POST | `/api/admin-nominations/:id/reject` | 로그인, 대상 본인 | 지명 거절 |

- 로그인 응답과 `GET /api/auth/me`에 `adminExpiresAt`과 대기 중 지명 여부를 추가한다. 이 필드는 본인에게만 보인다.

#### 2-9-12. 테스트 항목 (orbit_test에서만 실행) 🔶

- 만료 판정: 임기가 지난 ADMIN은 `/api/admin/*`에서 403. 만료 직후 세션도 권한이 없음.
- 자기 지명·자기 승인 금지 (403). 대상이 ADMIN이거나 정지 중이면 지명 불가 (409).
- 대기 중 요청 중복 생성 불가 (`pending_key` UNIQUE). 기한이 지난 지명 수락은 409.
- 갱신 기간 밖 요청은 409. 만료 관리자의 갱신 요청은 403.
- 동시성: 같은 지명을 두 번 수락하거나, 같은 갱신을 두 관리자가 승인하면 한 번만 성공 (여러 회차 반복).
- 마지막 관리자가 만료되면 0명 허용, CLI 복구 후 정상 동작, 복구 로그 기록.
- 모든 전이마다 `admin_action_logs`에 사유와 함께 한 줄이 생기고, 실패한 전이는 로그가 남지 않음 (트랜잭션 롤백).
- 임기 정리는 여러 번 실행해도 결과가 같음 (멱등).

- 14일 수락 기한: 기한 경과 후 수락은 409 `REQUEST_EXPIRED`이고, 상태는 `EXPIRED`로 남는다. 권한은 부여되지 않는다.
- CLI 복구: 0명일 때만 성공. 1명 이상이면 거부. 탈퇴 대상은 항상 거부. 정지 대상은 `--unsuspend`가 있을 때만 성공하고, 옵션 없이 정지 대상을 지정하면 거부. `--reason` 누락은 거부. `--set-password` 없이 복구하면 비밀번호 해시는 바뀌지 않는다. 성공 시 기존 세션이 무효화되고 `ADMIN_CLI_GRANT` 한 줄이 `actor_type = 'CLI'`, `admin_user_id = NULL`로 기록된다.
- CLI `--unsuspend`를 ACTIVE 대상에 주면 거부한다 (잘못된 옵션).
- `--set-password`를 주고 12자 미만 값이면 거부한다 (Q17).
- `actor_type` CHECK: `USER` 행에 `admin_user_id`가 NULL이면 INSERT가 실패한다.
- 경고 표시: 활성 관리자가 1명이면 임기 남은 일수와 후임 지명 상태가 맞게 계산된다. 임기 30일 이내면 갱신 안내가 나온다.

- CLI `--unsuspend`: SUSPENDED 대상은 옵션이 있을 때만 성공. 옵션 없이 거부. ACTIVE 대상에 옵션을 주면 거부. WITHDRAWN은 항상 거부. `USER_UNSUSPEND`와 `ADMIN_CLI_GRANT`가 한 트랜잭션에서 함께 남는다.
- CLI `--set-password`: 옵션이 없으면 비밀번호 해시가 바뀌지 않는다. 옵션이 있고 12자 미만이면 거부한다.
- `actor_type` CHECK: `USER` 행에 `admin_user_id`가 NULL이면 INSERT가 실패한다. `CLI`와 `SYSTEM` 행은 NULL이 허용된다.
- 정지 회원 지명 제외: 정지된 회원을 지명하면 409, 수락 시점에 정지 중이면 409 `TARGET_NOT_ELIGIBLE`.

#### 2-9-13. 4B 구현 순서 🔶

D1~D5 결정 후 아래 순서로 진행한다. 각 단계는 orbit_test에서 검증하고, orbit에는 마지막 승인 시점에만 적용한다.

1. **결정 확인**: D1~D5, E1~E5, Q3·Q14·Q18 확정 (2026-12-04). 4B 구현은 문서 검토 후 별도 승인.
2. **마이그레이션 0003**: `users.admin_expires_at`, `admin_requests`(pending_key UNIQUE), `admin_action_logs.admin_user_id` NULL 허용과 `actor_type`. 스키마 파일과 스냅샷을 함께 갱신. 기존 ADMIN 처리는 D5에 따름.
3. **판정식 통일**: `User.findStateById`, `Session.findActive`, `requireRole`을 2-9-2 판정식으로 바꾼다. 4A 테스트 전부 재실행해 회귀 확인.
4. **AdminActionLog 모델**: INSERT와 SELECT만. 로그 조회 API(`GET /api/admin/action-logs`, 7-5절).
5. **임기 서비스**: `settleExpiredAdmins`, 권한 부여·해제 공통 함수(`grantAdminTerm`, `revokeAdmin`). 모두 트랜잭션과 로그 기록을 포함.
6. **지명·수락·갱신 서비스**: 2-9-4절 전이표를 그대로 구현. 조건부 UPDATE와 409 처리 포함.
7. **관리자 API**: 회원 목록·상세·정지·해제·강등(2-7절 가드 사용), 게시글·댓글 관리자 삭제와 복구, 2-9-11절 API.
8. **테스트**: 2-9-12절 항목 전부. 동시성 테스트는 여러 회차 반복.
9. **관리자 화면**: 임기 배너, 지명·갱신 화면, 관리자 화면 7개 (2-10절). 화면 구현은 이 단계에서만 한다.
10. **문서 반영**: `docs/04` API 명세, `docs/03` ERD, README 기술 스택 표는 구현 후 맞춘다.

### 2-10. 4B 관리자 화면 7개 🔶

대시보드를 4B에 포함한다 (2026-12-04 지시). 모든 화면은 `/admin` 하위이며 `requireRole(ADMIN)`을 거친다.

| # | 화면 | 주요 기능 | 주요 API (4B) |
| --- | --- | --- | --- |
| 1 | 관리자 대시보드 | 회원·정지 수, 대기 중 지명·갱신 요청 수, 내 임기 경고 | `GET /api/admin/dashboard` |
| 2 | 회원 목록 | 상태·역할 필터, 아이디 검색, 페이지 이동. 응답에 이메일 없음 (Q19) | `GET /api/admin/users` |
| 3 | 회원 상세·관리 | 이메일 표시 (관리자 권한 확인 후, Q19), 정지(기간·무기한, 사유), 수동 해제, 강등, 정지·권한 이력 | `GET /api/admin/users/:id`, `POST …/suspend`, `…/unsuspend`, `…/demote` |
| 4 | 게시글·댓글 관리 | 삭제 포함 전체 조회, 관리자 삭제·복구 (사유 필수, 다른 관리자 콘텐츠 포함, Q18) | `GET /api/admin/posts`, `GET /api/admin/comments`, `POST …/delete`, `POST …/restore` |
| 5 | 관리자 지명 | 대상 검색 (정지 회원 제외, E5), 지명, 대기 목록, 취소 | `POST /api/admin/admin-nominations`, `GET /api/admin/admin-requests` |
| 6 | 임기·갱신 관리 | 내 임기와 만료일, 갱신 요청 (만료 30일 이내), 승인·거절 대기 목록 | `POST /api/admin/admin-renewals`, `POST /api/admin/admin-requests/:id/approve`, `…/reject` |
| 7 | 감사 로그 | 관리자·대상·액션·기간 필터, 조회 전용 | `GET /api/admin/action-logs` |

- 1번 화면의 경고 규칙은 2-9-7-2절, 6번 화면의 갱신 조건은 2-9-6절을 따른다.

#### 2-10-1. 4B-3a 구현 결정 (2026-12-04)

- 신규 API: `GET /api/admin/dashboard`, `GET /api/admin/users`(목록, 이메일 없음), `GET /api/admin/users/:id`(상세, 이메일 포함), `POST …/suspend`, `POST …/unsuspend`, `POST …/demote`, `GET /api/admin/nomination-candidates`, `GET·POST /api/admin/posts`·`…/delete`, `GET·POST /api/admin/comments`·`…/delete`.
- 정지 기간: `duration`(1D·7D·30D·INDEFINITE) 또는 `until`(YYYY-MM-DD HH:MM:SS, DB 시각 기준 미래여야 함). 둘 중 하나만 준다.
- 로그인 응답과 `GET /api/auth/me`: `adminTerm` 객체를 최상위에 추가한다 (`adminExpiresAt`, `remainingDays`, `pendingNomination`). `user` 객체 계약은 바꾸지 않는다.
- 콘텐츠 삭제 사유는 `admin_action_logs`에만 남긴다 (`POST_DELETE`, `COMMENT_DELETE`). `deleted_by`·`deleted_reason` 컬럼은 추가하지 않는다 (3-15절, 2026-12-18 결정).
- 강등 로그 행위 이름은 `ADMIN_DEMOTE` (문서에 이름이 없어 구현에서 정함).
- 복구(restore) 기능은 운영 승인 전까지 구현하지 않는다. 90일은 확정값이 아니다.
- 신규 오류 코드: `ALREADY_SUSPENDED`, `NOT_SUSPENDED`, `TARGET_NOT_ADMIN`, `ALREADY_DELETED`. 기존 `SELF_TARGET_FORBIDDEN`, `LAST_ADMIN`, `TARGET_NOT_ELIGIBLE`을 재사용한다.
- 미결: 관리자가 정지되면 DB의 `role`은 ADMIN으로 남고, 유효 판정상 권한만 없다. 해제하면 권한이 돌아온다. 정지 시 강등할지 여부는 확인이 필요하다.
- 정지 종료 시각 기준 (4B-5 확정): `suspended_until` 비교와 `until` 검사는 모두 DB 시각(`NOW()`)으로 한다. 대시보드 응답의 `serverNow`는 같은 DB 시각을 내려주며, 관리자 화면은 이 값과 서버 응답의 임기 필드만 쓴다. 클라이언트 시계는 판단에 쓰지 않는다.
- 신규 오류 코드 추가: `INVALID_UNTIL` (400, 정지 종료 시각이 과거). 목록은 `docs/04`의 오류 코드 표를 따른다.

---

## 3. 회원 관리

### 3-1. 상태 모델 ✅

| 상태 | 로그인 | 쓰기 작업 | 기존 콘텐츠 공개 |
| --- | --- | --- | --- |
| `ACTIVE` | ✅ | ✅ | 노출 |
| `SUSPENDED` | ❌ (403 `ACCOUNT_SUSPENDED`) | ❌ | **노출 유지** |
| `WITHDRAWN` | ❌ (403 `ACCOUNT_WITHDRAWN`) | ❌ | 노출 유지. 작성자는 "탈퇴한 회원" |

전이:

```
ACTIVE ──정지──▶ SUSPENDED ──해제 또는 기간 만료──▶ ACTIVE
   │
   └──탈퇴──▶ WITHDRAWN
```

- `WITHDRAWN`에서 `ACTIVE`로 되돌리는 경로는 MVP에 없음. ❓ 복구 절차 별도 검토.

### 3-2. 정지 ✅

- 기간제: `suspended_until`에 해제 예정 시각 저장.
- 무기한: `suspended_until = NULL`.
- 사유 필수 (2자 이상, 500자 이하).
- 같은 트랜잭션에서 처리:
  1. `status = 'SUSPENDED'`, `suspended_at`, `suspended_until`, `suspend_reason`, `suspended_by` 갱신
  2. `token_version` 증가 (2-5절)
  3. `admin_action_logs`에 `USER_SUSPEND` 기록
- 이미 정지된 회원에 다시 정지 요청 → 409 `ALREADY_SUSPENDED`.

### 3-3. 자동 해제 ✅

- `suspended_until`이 지나면 요청 시점에 `ACTIVE`로 간주. 배치 불필요.
- 자동 해제는 로그를 남기지 않음 (기간 만료는 작업이 아님). 🔶

### 3-4. 수동 해제 ✅

- 관리자가 언제든 해제 가능. 사유 필수.
- 해제 시 정지 관련 필드를 비움. 이력은 로그에 남음.
- `USER_UNSUSPEND` 기록.

### 3-5. 쓰기 차단 범위 ✅

정지 상태(`SUSPENDED`)에서 차단되는 작업:

| 작업 | 차단 | 비고 |
| --- | --- | --- |
| 게시글 작성, 수정, 삭제 | ✅ 차단 | |
| 댓글과 대댓글 작성, 수정, 삭제 | ✅ 차단 | |
| 좋아요 등 반응 | ✅ 차단 | 좋아요 기능 자체는 현재 없음. ❓ 도입 여부 별도 결정 |
| 프로필 수정 (닉네임, 이미지, 자기소개) | ✅ 차단 | 쓰기 작업으로 간주 🔶 |
| 공개 프로필 조회, 게시글·댓글 조회 | 허용 | 로그인하지 않은 상태와 동일 |

- 차단 응답: 403 `ACCOUNT_SUSPENDED`. 응답에 정지 사유와 해제 예정 시각 포함 (본인 요청일 때만).

### 3-6. 본인 탈퇴 🔶

- `DELETE /api/users/:userId` (기존 경로 유지, 2026-12-05 확정) → `status = 'WITHDRAWN'`, `withdrawn_at` 기록, `token_version` 증가, 세션 삭제, 이메일·아이디 NULL 처리, 비밀번호 해시 NULL, 재가입 차단 기록 생성 (3-8절).
- 4C-1에서 위 방식(WITHDRAWN 전환, 차단 기록)으로 바꾸었다 (2026-12-05 구현).
- 작성한 글과 댓글은 유지 ✅.
- 작성자 표시는 "탈퇴한 회원" ✅.
- 본인 탈퇴 후 로그인 불가.

### 3-7. 탈퇴 회원의 개인정보 ✅ / ❓

**확정된 부분 ✅**

- 탈퇴 후 기존 콘텐츠 응답에 **이메일을 포함하지 않음.**
- 작성자 정보는 응답 시점에 공개 프로필 필드(아이디, 닉네임 등)만 조인. 이메일 컬럼은 콘텐츠 응답에서 **조인하지 않음**으로 구조적으로 막음.
- 탈퇴 회원의 콘텐츠 응답은 `author: null`과 별도의 작성자 상태 필드를 준다 (2026-12-05 확정). "탈퇴한 회원" 문구는 클라이언트가 표시한다. 상태 필드 이름은 `authorStatus`로 제안 (미확정, 3-9절).

**별도 검토 ❓**

- `users.email`, `users.username`, `password_hash` 익명화 여부와 범위
- 익명화 시 `email`의 `NOT NULL`과 `UNIQUE` 제약 처리 방식
- 탈퇴 회원 데이터 실제 삭제 시점
- 개인정보 보관 기간. 관련 법령 확인 필요. 이 문서에서는 판단하지 않음.

### 3-8. 탈퇴 정책 확정 (2026-12-05)

사용자 결정 (확정):

- **탈퇴 방식**: 물리 삭제 대신 `status = WITHDRAWN` 전환 (`withdrawn_at` 기록).
- **이메일·사용자명 처리**: NULL 허용 마이그레이션 후 탈퇴 시 NULL로 비움. 고정·랜덤 placeholder는 쓰지 않는다 (UNIQUE 충돌 방지, DB에 가짜 값을 남기지 않기 위함).
- **비밀번호 해시**: 탈퇴 시 NULL. `WITHDRAWN`이면 `password_hash IS NULL`을 DB CHECK로 강제한다.
- **재가입 제한 (확정 2026-12-05, 이메일과 아이디 모두)**:
  - 탈퇴한 **이메일과 아이디를 모두** 30일간 재사용하지 못하게 한다. 정지 회피 방지가 목적이다.
  - 이메일과 아이디는 각각 별도의 HMAC-SHA-256 값으로 저장한다. 원본 값은 차단 테이블에 저장하지 않는다.
  - 가입 또는 이메일 변경 시 이메일 차단과 아이디 차단을 모두 검사하고, 둘 중 하나라도 유효한 차단 기록이 있으면 거부한다. **이메일 변경에도 이메일 차단 검사를 적용한다.**
  - 탈퇴 시 차단 기록의 만료 시각을 `NOW() + 30일`(DB 시각)로 설정한다. 가입 검사는 `expires_at > NOW()`인 기록만 본다.
  - 만료 기록의 정리는 별도 배치로 처리한다. 배치 주기와 방식은 미결 (아래 목록).
  - HMAC 비밀키는 환경변수로 관리한다. DB, 로그, 응답, 문서 어디에도 기록하지 않는다. `.env.example`에는 키 이름만 둔다.
  - **키 누락 또는 유효하지 않으면 fail-closed**: 애플리케이션 시작 시 환경변수를 검증한다. 런타임에 키가 무효하면 가입과 이메일 변경은 거부한다.
  - 해시값도 개인정보 파생값으로 취급한다. 접근은 가입·탈퇴·이메일 변경 처리 코드 경로로만 제한하고, 관리자 화면·API·감사 로그에는 노출하지 않는다.
  - 정규화 규칙과 차단 테이블 구조의 세부는 3-9절을 따른다.
- **복구 기능**: 두지 않는다. 익명화는 되돌릴 수 없다. docs/10 12절의 "90일 이내 복구"는 탈퇴 회원에게 적용하지 않는다 (Q16 미도입과 일치).
- **정지 중 탈퇴**: 허용하지 않는다. 정지된 회원의 탈퇴 요청은 거부한다 (403 `ACCOUNT_SUSPENDED`).

**아직 정하지 않은 항목 (미결, 임의 확정 안 함)**

- HMAC 비밀키 교체 정책: 키를 바꾸면 기존 차단 기록이 매칭되지 않는다. 교체 시 차단 처리 방식.
- HMAC 비밀키의 키 이름, 길이, 생성 절차. 키 구성 (키 1개 + 종류 접두사 또는 종류별 키 2개).
- 만료 차단 기록 정리 배치의 주기와 방식.
- 차단 해시의 DB 접근 권한 분리 (서버 계정 외 접근 차단 방법)와 DB 백업에 포함되는 범위.
- 탈퇴 사실 감사 로그 기록 방식 (관리자 로그 제외 제안).
- 탈퇴 회원 공개 프로필 응답 (404 제안).
- 탈퇴 응답 메시지 `User deleted successfully` 유지 여부 (계약 유지 제안).
- 보존 기간과 익명화 이후 개인정보 파기 일정 (Q2, Phase 5 판단 대상).

### 3-9. Phase 4C 설계 확정 (2026-12-05)

이 절은 구현 전 설계 기준이다. 코드, DB, 마이그레이션, 테스트는 아직 바뀌지 않았다.

**확정 결정 (사용자 확정)**

1. 이메일 변경에도 이메일 차단 검사를 적용한다.
2. 탈퇴한 이메일과 아이디를 모두 30일간 재사용 차단한다.
3. HMAC 정규화: 소문자 변환 후 앞뒤 공백 제거. 이메일과 아이디 각각 적용. (정규화와 DB 비교 규칙의 차이는 아래 "정규화 확인 결과" 참고)
4. 기존 API 경로를 유지한다. `/api/me`는 신설하지 않는다.
5. 탈퇴 회원의 콘텐츠 응답은 `author: null`과 별도의 작성자 상태 필드를 쓴다. 표시 문구는 클라이언트가 처리한다.
6. 닉네임은 선택 입력. 미입력 시 아이디를 기본값으로 쓴다. 닉네임 중복은 허용한다.
7. 프로필의 최근 글은 `GET /api/posts`에 작성자 필터를 추가해 가져온다.
8. 가입일은 공개하지 않는다.
9. 프로필 이미지는 4C 범위에서 제외하고 별도 작업으로 분리한다.
10. 삭제된 부모 댓글에는 새 대댓글을 작성할 수 없다.
11. 차단 구조는 이메일과 아이디를 함께 다루는 일반화 테이블로 한다. 각 값은 별도 HMAC으로 저장한다. 가입·이메일 변경 시 둘 중 하나라도 유효한 차단이 있으면 거부한다.
12. HMAC 키 누락 또는 무효는 fail-closed. 애플리케이션 시작 시 환경변수를 검증한다.

**정규화 확인 결과**

- DB 콜레이션은 `utf8mb4_0900_ai_ci` (docs/12 기록). UNIQUE 비교는 대소문자와 악센트를 구분하지 않는다. 0900 계열은 끝 공백을 무시하지 않는다 (NO PAD).
- 소문자 + trim 규칙은 대소문자 차이를 DB와 같게 본다. 악센트 차이(예: `é`와 `e`)는 DB는 같은 값으로 보지만 해시는 다른 값이 된다. 차단 우회 경로가 될 수 있다 (미결 1).
- 현재 구현 확인: `POST /api/users`와 `PUT /api/users/:userId`는 입력을 trim하지 않는다. 로그인(`services/authService.ts`)은 레이트 리밋 키에만 trim + 소문자 변환을 적용하고, DB 조회(`User.findLoginByEmail`)는 원본 입력을 쓴다.
- 따라서 trim을 해시 계산에만 적용하면 저장된 값과 어긋난다. 입력 단계에 trim을 도입할지는 미결 (입력 계약 변경, 미결 2).

**차단 테이블 구조 (제안, 마이그레이션 승인 때 확정)**

- 테이블명 예: `identifier_blocks`
- 컬럼: `kind` ENUM(`EMAIL`, `USERNAME`), `value_hmac` CHAR(64), `expires_at` DATETIME, `created_at` DATETIME
- 기본 키: (`kind`, `value_hmac`). 인덱스: `expires_at` (정리 배치용)
- 같은 값을 다시 탈퇴시키면 기존 행의 `expires_at`을 연장하는 방식을 제안 (미결 3)
- 원본 이메일과 아이디는 저장하지 않는다.

**마이그레이션 목록 (예상, 단계별 승인)**

| 번호 | 단계 | 내용 |
| --- | --- | --- |
| 0004 | 4C-1 | `users.withdrawn_at` 추가. `username`, `email`, `password_hash` NULL 허용. CHECK: `status = 'WITHDRAWN'`이면 `withdrawn_at IS NOT NULL`이고 `password_hash IS NULL`. `identifier_blocks` 테이블 생성 |
| 0005 | 4C-2 | `users.nickname`, `users.bio` 추가 (NULL 허용). 길이 타입은 미결 (3-9 미결 5) |
| 0006 | 4C-3 | `comments.parent_id` 추가, 인덱스. 기존 데이터는 모두 최상위 댓글 (NULL) |
| 별도 | — | 관리자 콘텐츠 삭제자·사유 컬럼 (4B-3a 미결)은 4C에 포함하지 않는다. 별도 승인 |
| 별도 | — | 프로필 이미지 컬럼은 이미지 작업에서 추가 |

각 마이그레이션은 `orbit_test`에서 먼저 검증하고, `orbit` 적용은 별도 승인을 받는다.

**구현 결과 (2026-12-05, 4C-1~4C-3, 미푸시)**

- 마이그레이션 0004·0005·0006 작성. `orbit_test`에서 검증했다. `orbit`에는 아직 적용하지 않았다 (별도 승인 필요).
- 테스트: 서버 222건 (withdrawal 18, profile 16, reply 8 추가), 클라이언트 87건, typecheck·lint 통과.
- 계약 변경 (특성 테스트에 반영): 본인 응답과 가입 응답에 `nickname`, `bio` 추가. 공개 프로필은 `id`, `username`, `nickname`, `bio`만 (`createdAt` 제거). 글·댓글 응답에 `author`, `authorStatus` 추가. 댓글 응답에 `parentId` 추가. 탈퇴 응답 메시지는 유지.
- 구현 기본값 (확정 전, 확인 필요): 닉네임 50자, 자기소개 300자, 오류 코드 `INVALID_PARENT_ID`, `PARENT_POST_MISMATCH`, `REPLY_DEPTH_EXCEEDED`, `PARENT_DELETED`, `INVALID_AUTHOR_ID`. 차단 응답은 일반 409 `Duplicate entry`.
- 미해결: 악센트 차이 우회 (NFKC로는 `é`와 `e`를 구분하지 않는다), 기존 저장값의 앞뒤 공백 처리, 탈퇴 감사 로그, 만료 차단 정리 배치, HMAC 키 교체 절차, 키 누락 시 서버 기동 실패의 운영 영향.

**API 변경 목록 (4C)**

| 엔드포인트 | 변경 | 계약 영향 |
| --- | --- | --- |
| `POST /api/users` | `nickname` 선택 필드 추가. 차단된 이메일·아이디면 거부 (오류 코드 미정) | 필드 추가 (허용). 새 거부 응답은 계약 확인 필요 |
| `PUT /api/users/:userId` | `nickname`, `bio` 추가. 이메일 변경 시 차단 검사 | 필드 추가 (허용) |
| `GET /api/users/:userId` | `nickname`, `bio` 추가. **`createdAt` 제거** | 기존 필드 제거 → 계약 변경 (승인 필요) |
| `DELETE /api/users/:userId` | 물리 삭제 → WITHDRAWN 전환과 익명화 | 동작 변경 (승인 필요). 응답 본문은 유지 |
| `GET /api/auth/me` | 변경 없음 | — |
| `GET /api/posts` | 작성자 필터 쿼리 추가. 응답에 `author`, `authorStatus` 추가 | 필드 추가 |
| `POST /api/comments` | `parentId` 선택 필드 추가. 삭제된 부모, 깊이 위반 거부 | 필드 추가. 새 거부 응답은 계약 확인 필요 |
| `GET /api/comments` | 응답에 `parentId`, `author`, `authorStatus` 추가 | 필드 추가 |
| `POST /api/auth/login` | 탈퇴 계정의 옛 자격 증명은 `INVALID_CREDENTIALS`가 된다 (`ACCOUNT_WITHDRAWN`은 API로 도달하지 않음) | 동작 변경 (승인 필요) |

**기존 테스트 계약 변경 목록**

- `server/test/auth.test.js` 337~345행: `WITHDRAWN`을 SQL로 직접 설정하고 로그인·쓰기 403 `ACCOUNT_WITHDRAWN`을 기대한다. 익명화 후에는 같은 상태에 API로 도달하지 않으므로 테스트 의도를 다시 써야 한다.
- `server/test/auth.test.js` 382~395행: `WITHDRAWN` 상태 직접 설정 픽스처 (`status: "WITHDRAWN"`) 사용. 재확인 후 수정 필요.
- `server/test/auth.test.js` 412행: 공개 회원 응답 키 `["createdAt", "id", "username"]`. `createdAt` 제거와 `nickname`·`bio` 추가로 변경.
- `server/test/characterization.test.js` 218행: 본인 회원 응답 키 `["createdAt", "email", "id", "username"]`. `nickname`·`bio` 추가로 변경 (본인 응답 계약 확인 필요).
- `server/test/characterization.test.js` 250행: 다른 회원 탈퇴 403 `NOT_SELF`. 변경 없음.
- 본인 탈퇴의 물리 삭제 동작을 검사하는 테스트는 grep으로 찾지 못했다. 구현 때 재확인하고, WITHDRAWN 전환 검증 테스트를 새로 추가한다.
- 정규화, 차단, 이메일 변경 검사, HMAC 키 누락 시 기동 실패는 새 테스트가 필요하다.

**API 경로 정리 (문서 표기와 실제 라우트)**

| 문서 표기 | 실제 라우트 | 결정 |
| --- | --- | --- |
| `DELETE /api/me` (3-6절) | `DELETE /api/users/:userId` | 기존 경로 유지 |
| `GET /api/me` (4-3절) | `GET /api/auth/me` | 기존 경로 사용 |
| `PATCH /api/me` (4-3절) | `PUT /api/users/:userId` | 기존 경로 사용 (PATCH 아님) |
| `/users/:username` 프로필 페이지 (4-4절) | 프론트 라우트 미구현 | 경로 기준은 미결 (아래 미결 6) |

**미결 (확정 아님, 임의 확정 금지)**

1. 악센트 차이 처리: 유니코드 정규화(NFKC 등) 또는 악센트 제거 추가 여부
2. 입력 단계 trim 도입 여부 (가입, 로그인, 이메일 변경, 아이디 변경). 입력 계약 변경
3. 같은 값 재탈퇴 시 만료 연장 방식 (제안: 연장)
4. HMAC 키 구성 (키 1개 + 종류 접두사 또는 종류별 키 2개), 키 이름, 길이, 생성 절차, 교체 정책
5. 프로필 자기소개 길이 (제안 300자), 닉네임 기본값 저장 시점 (가입 시 복사 또는 조회 시 대체)
6. 프로필 URL 기준 (아이디 또는 닉네임)
7. 차단 거부 응답 상태 코드와 오류 코드명. 가입 응답 409가 차단 여부를 드러내는지 (존재 노출 허용 여부)
8. 키 누락 시 서버 기동 실패의 운영 영향 확인 (시작 검증 확정에 따른 결과)
9. 탈퇴 응답 메시지 `User deleted successfully` 유지 여부
10. 탈퇴 사실의 감사 로그 기록 방식
11. 탈퇴 회원의 공개 프로필 응답 (404 제안)
12. 작성자 필터 파라미터 이름 (제안: `authorId`)
13. 작성자 상태 필드 이름 (제안: `authorStatus`)
14. 대댓글 깊이 위반과 삭제된 부모 거부의 오류 코드명
15. 보존 기간과 파기 일정 (Q2, Phase 5)

**4C 구현 순서 (갱신)**

1. **4C-1 탈퇴와 차단**: 0004, `identifier_blocks`, HMAC 모듈과 환경변수 검증, 탈퇴 익명화 서비스, 가입·이메일 변경 차단 검사, 테스트 계약 변경 (승인 후)
2. **4C-2 프로필**: 0005, 공개 프로필 확장과 `createdAt` 제거 (승인 후), 닉네임 기본값, 작성자 필터, `author`·`authorStatus`
3. **4C-3 대댓글**: 0006, `parentId`, 깊이 검사, 삭제된 부모 거부
4. **별도 작업**: 프로필 이미지

각 단계는 `orbit_test` 검증 후 `orbit` 적용을 따로 승인받는다.

---

### 3-10. 비회원 글쓰기 (확정 2026-12-05)

- **적용 범위**: 게시글만. 댓글과 대댓글의 비회원 작성은 3-11절에서 따로 정한다 (확정, 구현 완료).
- **작성**: 로그인하지 않은 요청도 `POST /api/posts`로 글을 쓸 수 있다.
  - 필수: `title`, `content`, `password` (4자 이상, UTF-8 72바이트 이하)
  - 선택: `nickname` (50자 이하, 공백만 있으면 없는 것으로 본다)
  - 로그인 상태에서 같은 요청을 하면 회원 글로 저장한다. 비회원 경로를 타지 않는다. 정지·탈퇴 회원은 기존대로 차단한다.
- **IP 저장**: 원본 IP는 저장하지 않는다. 두 값만 저장한다.
  - `posts.guest_ip_hmac`: `HMAC-SHA256(IDENTIFIER_HMAC_KEY, "guest_ip:" + ip.trim())`. 도배 방지와 식별용.
  - `posts.guest_ip_masked`: 부분 IP (예: `203.0.*.*`). 2026-12-05에는 관리자 전용으로 확정했고, 2026-12-17에 닉네임 옆 공개 표시로 바꿨다 (아래 2026-12-17 개정 참고).
    - IPv4는 앞 2옥텟만 남긴다. IPv6는 앞 3그룹(48비트)만 남기고 `2001:db8:1::*` 형태로 쓴다. IPv4-mapped IPv6(`::ffff:a.b.c.d`)는 IPv4로 본다. 형식을 알 수 없으면 저장하지 않는다(NULL).
    - 값은 요청 처리 때 계산해 바로 저장한다. 원본 IP는 함수 밖으로 넘기지 않는다 (`server/src/utils/ipMask.ts`).
    - 읽는 곳: 관리자 콘텐츠 목록(`GET /api/admin/posts`)의 `guestIpMasked`에만 싣는다. 공개 목록·상세, 작성 응답, 회원 응답에는 넣지 않는다.
    - 삭제: 글을 소프트 삭제하면 `guest_ip_hmac`과 함께 NULL로 지운다.
    - 보관 기간: 별도의 자동 삭제 기간은 아직 정하지 않았다. 현재는 글이 살아 있는 동안 남는다 (미결, TODO 참고).
    - 마이그레이션 0008: `posts.guest_ip_masked varchar(45)` 추가 (NULL 허용).
  - 용도: 악용 글 식별. 관리자 화면과 API 응답에 노출하지 않는다.
  - 글을 삭제하면 NULL로 지운다.
- **비밀번호**: bcrypt 해시를 `posts.guest_password_hash`에 저장한다. 어떤 응답에도 포함하지 않는다.
- **작성자 표시**: 응답은 `author: null`, `authorStatus: "GUEST"`, `guestNickname` (닉네임 또는 `null`)을 준다. 화면에는 닉네임이 있으면 닉네임, 없으면 "비회원"으로 표시한다.
- **수정·삭제**: `PUT`·`DELETE /api/posts/:postId`의 본문에 `password`를 준다.
  - 누락: 400 `PASSWORD_REQUIRED`, 불일치: 403 `INVALID_PASSWORD`
  - 회원 글은 기존과 같다. 로그인이 필요하고(401 `AUTH_REQUIRED`), 작성자만 가능하다.
  - 관리자는 비회원 글을 일반 수정·삭제 API로 바꾸지 않는다. 관리자 콘텐츠 화면에서 사유를 적고 삭제한다 (5절).
- **삭제 후**: 소프트 삭제 시 `guest_password_hash`와 `guest_ip_hmac`을 NULL로 지운다. 닉네임은 남긴다.
- **도배 방지**: IP 기준 메모리 고정 창 제한. 비회원 글쓰기는 **1분에 3회** (제안값, 운영 중 조정 가능).
  - 키는 IP의 HMAC 값이며, 원본 IP는 메모리에도 두지 않는다.
  - 한도 값은 환경변수 `GUEST_WRITE_LIMIT_MAX` (기본 3, 1~1000)로 바꿀 수 있다. 기본값은 제안값이다. 이 파일의 테스트는 값을 올려 두고, 도배 테스트만 기본값으로 서버를 다시 띄운다.
  - 초과하면 429 `GUEST_WRITE_RATE_LIMITED`와 `Retry-After` 헤더를 준다.
  - 서버를 재시작하면 카운터가 초기화된다. 인스턴스가 여러 대면 한도가 인스턴스마다 따로 적용된다 (현재는 단일 프로세스 가정).
- **HMAC 키 교체**: 키를 바꾸면 기존 IP 해시와 비교할 수 없게 된다. 이 값은 식별 용도로만 쓰므로 영향은 제한적이다.
- **기존 데이터**: `user_id`가 NULL이고 `guest_password_hash`도 NULL인 기존 글은 관리자만 수정·삭제한다 (기존 규칙 유지).
- **스키마**: 마이그레이션 0007. `posts`에 `guest_nickname varchar(50)`, `guest_password_hash varchar(255)`, `guest_ip_hmac char(64)` 추가. CHECK `chk_posts_author`: `user_id`와 `guest_password_hash`가 동시에 값을 가질 수 없다.
- **새 오류 코드**: `PASSWORD_REQUIRED`(400), `PASSWORD_INVALID`(400), `NICKNAME_INVALID`(400), `NICKNAME_TOO_LONG`(400), `INVALID_PASSWORD`(403), `GUEST_WRITE_RATE_LIMITED`(429).
- **화면 (client)**: 로그인하지 않은 방문자에게 글쓰기 폼(닉네임 선택, 비밀번호 필수)을 보인다. 비회원 글 상세에는 비밀번호 입력란과 수정·삭제 버튼을 보인다. 작성자 표시는 2026-12-17부터 "닉네임 (부분 IP)" (예: `ㅇㅇ (203.0.*.*)`)이다.

### 3-11. 댓글 비회원 작성 (확정 2026-12-05, 구현 완료)

이 절은 2026-12-05에 확정된 정책이며, 같은 날 구현했다 (브랜치 `feat/guest-comments`, 미커밋). 3-10절(게시글)과 같은 원칙을 따르며, 아래에 다른 점만 적는다.

- **적용 범위**: 최상위 댓글과 대댓글 모두. 대댓글의 깊이 2단계 규칙과 삭제된 부모 거부(Q13)는 그대로 둔다.
- **작성**: 로그인하지 않은 요청도 `POST /api/comments`로 댓글을 쓸 수 있다.
  - 필수: `postId`, `content`, `nickname`, `password`
  - `nickname`: 선택 (2026-12-17 개정). 50자 이하. 비우거나 공백만 있으면 서버가 `ㅇㅇ`으로 저장한다. `NICKNAME_REQUIRED`는 더 이상 쓰지 않는다.
  - `password`: 4자 이상, UTF-8 72바이트 이하. 게시글과 같은 `PASSWORD_REQUIRED` / `PASSWORD_INVALID` 규칙.
  - 로그인 상태에서 같은 요청을 하면 회원 댓글로 저장한다. 비회원 경로를 타지 않는다. 정지·탈퇴 회원은 기존대로 차단한다.
- **수정·삭제**: 비회원 댓글은 작성 때의 `password`로만 판정한다 (로그인 여부와 관계없음). 누락 400 `PASSWORD_REQUIRED`, 불일치 403 `INVALID_PASSWORD`. 회원 댓글은 기존 규칙(로그인, 작성자 본인, 관리자 제외)을 그대로 쓴다.
- **삭제 후**: 소프트 삭제 시 `guest_password_hash`, `guest_ip_hmac`, `guest_ip_masked`를 NULL로 지운다. 닉네임은 남긴다 (3-10절과 같음).
- **작성자 표시**: 응답은 `author: null`, `authorStatus: "GUEST"`, `guestNickname`, `guestIpMasked`. 화면은 "닉네임 (부분 IP)"으로 표시한다 (2026-12-17 개정).
- **IP 저장과 공개 범위**: 3-10절의 규칙을 그대로 쓴다.
  - 원본 IP는 저장하지 않는다. HMAC 값(`guest_ip_hmac`)과 부분 IP(`guest_ip_masked`)만 둔다.
  - 공개 응답(글·댓글 목록, 단건, 작성 응답)에는 부분 IP(`guestIpMasked`)를 넣는다 (2026-12-17 개정). 원본 IP와 해시는 넣지 않으며, 전체 IP 공개는 금지한다.
  - 부분 IP는 관리자 목록(`GET /api/admin/comments`, `GET /api/admin/posts`)에도 같은 값으로 보인다.
  - 관리자 API의 접근 제어(`requireRole(ADMIN)`, 활성 상태 확인)는 바꾸지 않는다.
- **도배 방지**: 게시글과 같은 1분 3회 (제안값, `GUEST_WRITE_LIMIT_MAX`를 댓글에도 쓴다). 키는 IP의 HMAC 값이다.
  - 재사용: `guestIpHmac`, `maskIp`, 비밀번호 해시(bcrypt cost 10), 오류 처리(`AppError`, `Retry-After`).
  - 분리: 댓글은 별도 카운터(별도 `FixedWindowLimiter` 인스턴스)를 쓴다. 게시글 한도를 댓글이 소진하지 않게 하기 위해서다. 같은 카운터를 쓸지는 결정 사항 D-2로 남긴다.
  - 구현 방식: `guestWriteLimit.ts`의 제한기를 팩토리 함수로 바꿔 두 인스턴스를 만든다.
- **새 오류 코드**: 없음 (2026-12-17 개정으로 `NICKNAME_REQUIRED`는 쓰지 않는다). 나머지는 기존 코드(`PASSWORD_REQUIRED`, `PASSWORD_INVALID`, `NICKNAME_INVALID`, `NICKNAME_TOO_LONG`, `INVALID_PASSWORD`, `GUEST_WRITE_RATE_LIMITED`)를 재사용한다.
- **스키마 (DB 변경 필요)**: 마이그레이션 0009 (생성, `orbit_test`에 적용 완료. `orbit` 적용은 별도 승인 대기).
  - `comments`에 `guest_nickname varchar(50)`, `guest_password_hash varchar(255)`, `guest_ip_hmac char(64)`, `guest_ip_masked varchar(45)` 추가 (모두 NULL 허용).
  - CHECK `chk_comments_author`: `user_id`와 `guest_password_hash`가 동시에 값을 가질 수 없다 (`chk_posts_author`와 같은 방식).
  - 기존 댓글은 모두 `user_id`가 있거나 NULL이고 해시가 없으므로 영향이 없다. 적용 순서는 `orbit_test` → `orbit`(별도 승인).
- **관리자 화면**: 관리자 댓글 목록에 `isGuest`, `guestNickname`, `guestIpMasked`를 추가한다 (관리자 응답 전용, 게시글과 같은 필드명).

#### 결정 사항 (2026-12-05 승인, 확정)

- D-1 대댓글도 비회원이 달 수 있는지: 확정, 허용 (최상위와 같은 규칙).
- D-2 도배 카운터를 게시글과 분리할지: 확정, 분리 (별도 인스턴스, 같은 한도 1분 3회).
- D-3 비회원 댓글이 달린 글을 비회원이 삭제할 때 댓글 처리: 확정, 댓글은 유지한다 (6-4절).
- D-4 회원 댓글의 "비회원 댓글 쓰기 허용" 여부: 확정, 정지 회원은 기존대로 차단한다 (로그인 상태이면 비회원 경로를 타지 않음).

#### 영향 범위 (API)

| 엔드포인트 | 변경 |
| --- | --- |
| POST `/api/comments` | 비로그인 허용. `nickname`, `password` 추가. 로그인 시 기존 동작 유지 |
| PUT `/api/comments/:id` | 비회원 댓글은 `password`로 판정. 회원 댓글은 기존 규칙 |
| DELETE `/api/comments/:id` | 같은 방식. 본문에 `password` 가능 |
| GET `/api/comments`, GET `/api/comments/:id` | 응답에 `authorStatus: "GUEST"`, `guestNickname` 추가. IP 관련 값은 없음 |
| GET `/api/admin/comments` | 관리자 전용으로 `isGuest`, `guestNickname`, `guestIpMasked` 추가 |

#### 테스트 계획

구현 결과 (2026-12-05): 서버 테스트 15개 파일 257건, 클라이언트 테스트 12개 파일 105건 통과 (서버는 `orbit_test`만 사용). 새 테스트는 `server/test/guest-comments.test.js` 14건과 클라이언트 `PostDetail.test.tsx`의 비회원 댓글 5건이다. 브라우저 수동 확인은 아직 하지 않았다.

기존 테스트 (14개 파일, 회귀 대상): `characterization`, `auth`, `admin-schema`, `admin-term`, `admin-concurrency`, `admin-member`, `admin-member-concurrency`, `admin-suspend-term`, `withdrawal`, `profile`, `reply`, `reply-concurrency`, `ip-mask`, `guest-posts`. 클라이언트 12개 파일 100건.

- 계약 변경으로 수정될 기존 테스트: `auth.test.js` 146행 (비로그인 댓글 작성 → 401 기대). 새 계약에서는 `NICKNAME_REQUIRED` 또는 `PASSWORD_REQUIRED`를 기대하도록 바꾼다. 나머지 회원 댓글 권한 테스트(268~306행)는 그대로 둔다.
- 새로 추가할 테스트 `server/test/guest-comments.test.js` (게시글 테스트 구조와 같이, 포트·접두어 분리):
  - 비회원 댓글 201, 응답에 비밀번호·해시·IP 값 없음, DB에 HMAC과 부분 IP만 저장 (원본 IP 형태 없음)
  - 닉네임 누락·공백·51자 오류, 비밀번호 누락·짧음·72바이트 초과
  - 비회원 대댓글 허용, 깊이 3 거부, 삭제된 부모 거부(409) 유지
  - 비회원 수정·삭제: 비밀번호 누락 400, 불일치 403, 일치 200. 삭제 시 해시·IP 값 지움
  - 회원 댓글: 비밀번호 없이 기존 규칙으로 동작, 비밀번호를 보내도 비회원 댓글이 되지 않음
  - 정지 회원의 로그인 상태 댓글 작성은 403 (비회원 경로로 빠지지 않음)
  - 공개 응답(목록, 단건)에 부분 IP가 붙고, 원본 IP와 해시는 없음 (2026-12-17 개정)
  - 관리자 댓글 목록에만 `guestIpMasked`가 있음, 일반 회원 세션으로는 관리자 API가 403
  - 도배: 비회원 댓글 1분 3회 후 429, 게시글 카운터와 분리되어 있음 (게시글 3회 후에도 댓글 작성 가능)
  - DB CHECK: 회원 댓글과 비밀번호 해시가 함께 있는 행 거부
- 클라이언트 테스트 (새로 추가): 로그인하지 않은 방문자 댓글 폼 (닉네임·비밀번호 필드), 비회원 댓글 수정·삭제 비밀번호 입력, 작성자 표시 "닉네임 (비회원)", 관리자 댓글 목록의 부분 IP 표시.
- 수동 확인: 브라우저에서 게시글 비회원 글쓰기와 댓글 쓰기를 번갈아 해도 서로 영향이 없는지, 공개 화면에서 IP 값이 어디에도 보이지 않는지.

#### 문서 변경 범위

- `docs/10`: 3-10 적용 범위 문구, 3-11 (이 절), 2절 권한 표 비로그인 칸, 9절 IP 예외 (댓글 포함), IP 표 (댓글 포함)
- `docs/04`: 댓글 API 절 (구현 때 변경)
- `TODO.md`: 승인 대기 항목으로 추가

### 3-12. 2026-12-17 개정: 비회원 닉네임 기본값과 부분 IP 공개

- **닉네임 기본값**: 비회원 글과 댓글의 닉네임은 선택이다. 비우거나 공백만 있으면 서버가 `ㅇㅇ`으로 저장한다 (`GUEST_DEFAULT_NICKNAME`). 3-10절과 3-11절의 닉네임 필수 규칙을 이 개정으로 바꿨다.
- **부분 IP 공개**: 공개 응답(글·댓글 목록, 단건, 작성 응답)에 `guestIpMasked`(부분 IP, IPv4 앞 2옥텟, IPv6 앞 48비트)를 넣는다. 원본 IP와 HMAC 값은 응답에 없다. 삭제되면 부분 IP도 지운다 (기존과 같음).
- **표시**: 작성자 표시는 "닉네임 (부분 IP)"이다 (예: `ㅇㅇ (203.0.*.*)`). 부분 IP가 없으면 닉네임만 쓴다.
- **영향**: 정상 요청의 응답 필드가 늘어나고, 비우면 닉네임이 `ㅇㅇ`이 된다. 3-10절과 3-11절의 공개 범위 문구는 이 절로 대체한다. 승인: 사용자 (2026-12-17).

### 3-13. 2026-12-18 개정: 비회원 IP 공개 중지 (익명 표시)

- **배경**: 3-12절의 부분 IP 공개는 로컬 테스트에서 IPv6 루프백이 `0:0:0::*`로 보이는 등 의미가 없었고, 공개 응답에 IP 조각이 나가는 것은 실제 IP를 노출하지 않는다는 방향과 맞지 않는다.
- **공개 응답**: 글·댓글 목록, 단건, 작성 응답에서 `guestIpMasked`를 뺀다. 원본 IP, HMAC, 부분 IP 모두 공개 응답에 없다.
- **공개 표시**: 비회원 작성자는 닉네임만 보인다 (예: `ㅇㅇ`). 닉네임을 비우면 `ㅇㅇ`이다. IP 표시는 없다.
- **관리자**: 관리자 콘텐츠 목록(`GET /api/admin/posts`, `GET /api/admin/comments`)에는 `guestIpMasked`가 그대로 있다 (관리자 전용, 3-10절·3-11절).
- **저장**: 변경 없음. 부분 IP는 글·댓글이 살아 있는 동안 저장하고, 삭제하면 지운다 (기존과 같음). 원본 IP는 저장하지 않는다.
- **영향**: 공개 응답에서 `guestIpMasked` 키가 사라진다 (정상 요청의 응답 필드를 줄이는 변경). 클라이언트는 이 값을 공개 화면에 쓰지 않으므로 화면 변화는 작성자 표시에서 IP 부분이 빠지는 것뿐이다. 3-12절의 부분 IP 공개 문구는 이 절로 대체한다. 승인: 사용자 (2026-12-18, "익명 표시" 정책 변경 승인).

### 3-14. 2026-12-18 확정: 비회원 작성자 판별과 삭제된 비회원 글 표시

- **비회원 판별 기준**: `guest_nickname IS NOT NULL AND user_id IS NULL`을 비회원 작성 콘텐츠의 기준으로 쓴다. 삭제된 글·댓글도 이 기준으로 비회원이었음을 안다.
- **삭제 후 지우는 값**: 소프트 삭제 시 `guest_password_hash`, `guest_ip_hmac`, `guest_ip_masked`는 3-10절·3-11절대로 NULL로 지운다. `guest_nickname`은 작성자 유형 판별을 위해 유지한다.
- **기존 데이터**: `guest_nickname IS NULL`인 행은 비회원으로 추정하지 않는다. 이런 행은 "작성자 정보 없음"으로 둔다.
- **탈퇴 회원 표시**: "탈퇴한 회원"은 실제 회원 탈퇴 상태(`WITHDRAWN`)에만 쓴다. 비회원에게 쓰지 않는다.
- **공개 표시**: 삭제된 비회원 글·댓글은 닉네임을 노출하지 않고 "삭제된 비회원 글"로 표시한다. 정상 비회원 글은 3-13절대로 닉네임만 보인다.
- **관리자 표시**: 관리자 화면도 삭제된 비회원 글을 "삭제된 비회원 글"로 구분한다. 작성자 유형을 판별할 수 없는 기존 데이터는 "작성자 정보 없음"으로 둔다.
- **구현 (2026-12-18, 계약 변경 승인)**: 삭제된 비회원 글·댓글은 공개 응답에서 `authorStatus: "GUEST_DELETED"`(닉네임 없음)이다. 관리자 목록의 `isGuest`도 이 기준을 쓴다. 관리자 삭제도 해시·IP를 지우고 닉네임을 남긴다 (이전에는 관리자 삭제가 해시·IP를 남기던 차이가 있었다).

### 3-15. 2026-12-18 확정: 콘텐츠 삭제자·사유 기록 (방안 A)

- **기준 데이터**: 관리자 콘텐츠 삭제의 행위자와 사유는 `admin_action_logs`(`POST_DELETE`, `COMMENT_DELETE`)를 기준으로 한다.
- **컬럼**: `posts`, `comments`에 `deleted_by`, `deleted_by_role`, `deleted_reason`을 추가하지 않는다. 5-2절·8-2절의 해당 컬럼 설계는 이 결정으로 대체한다.
- **화면**: 관리자 화면에서 삭제자·사유가 필요하면 감사 로그를 대상 기준(`targetType`, `targetId`)으로 조회해 보여준다.
- **로그가 없는 경우**: 삭제자나 사유를 추정하지 않는다. "기록 없음"으로 표시한다.
- **구현 (2026-12-18)**: `GET /api/admin/posts`·`/comments` 항목의 `deleteLog`. 관리자 콘텐츠 화면은 "삭제: 아이디 · 사유 · 시각" 또는 "삭제 기록 없음"으로 보인다.
- **재검토 시점**: 복구 기능을 도입할 때 컬럼 추가 필요성을 다시 검토한다. 복구는 여전히 운영 승인 전까지 구현하지 않는다.

## 4. 공개 프로필과 본인 개인정보 API ✅ (A 선택)

### 4-1. 두 API 분리 원칙 ✅

| 구분 | 경로 | 응답 대상 | 포함 정보 |
| --- | --- | --- | --- |
| 공개 프로필 | `GET /api/users/:userId` | 누구나 | 공개 가능 정보만 |
| 본인 개인정보 | `GET /api/auth/me`, `PUT /api/users/:userId` | 본인만 | 이메일 포함. `/api/me`는 신설하지 않음 (2026-12-05 확정) |

- **공개 회원 목록(`GET /api/users`)은 만들지 않음.** 이메일 공개도 허용하지 않음.
- 회원 목록은 관리자 전용 `GET /api/admin/users`에서만 제공.

### 4-2. 공개 가능 정보 ✅

| 필드 | 공개 | 설명 |
| --- | --- | --- |
| `id` | ✅ | 내부 식별자 |
| `username` | ✅ | 아이디 (작성자 이름 표시에도 사용) |
| `nickname` | ✅ | 닉네임. 표시 이름 |
| `profileImageUrl` | ✅ | 프로필 이미지 |
| `bio` | ✅ | 자기소개 |
| `createdAt` | ❌ | 가입일은 공개하지 않음 (2026-12-05 확정). 현재 공개 응답에 있는 필드이므로 제거는 계약 변경 (3-9절) |
| `email` | ❌ | 본인에게만 |
| `password_hash` | ❌ | 어떤 응답에도 포함하지 않음 |
| `role`, `status` | ❌ 공개 | 본인에게만. 관리자 화면에서만 노출 |

### 4-3. 본인 전용 정보 ✅

- `GET /api/auth/me` (기존 경로): 본인 정보 + `email` + `role` + `status` + 정지 중이면 사유와 해제 예정 시각.
- `PUT /api/users/:userId` (기존 경로, 본인만): `nickname`, `bio`, `email`, `username`, `password`. `profileImageUrl`은 4C 범위에서 제외 (별도 작업). 정지 중에는 차단 (3-5절).

### 4-4. 프로필 페이지 ✅

- 경로: `/users/:userId` (구현 2026-12-18, 회원 번호 기준. 공개 API `GET /api/users/:userId`가 번호로 조회하므로 아이디 주소는 새 API가 필요해 보류. 아이디 기준 주소는 미결)
- **1차 범위 (2026-12-18 승인)**: 공개 정보(아이디, 닉네임, 자기소개)만 표시하고 본인이면 닉네임·자기소개를 수정한다 (`PUT /api/users/:userId`, 기존 계약). 정지 중에는 수정 폼 대신 안내만 보인다. 헤더 "내 프로필" 링크로 진입한다.
- **보류 (별도 승인)**: 최근 글 목록 (`GET /api/posts` 작성자 필터 추가 = 새 쿼리 파라미터, 계약 확장), 이미지 업로드 (4-5절 제외 결정)
- 본인 프로필 페이지에서만 수정 폼 노출.

### 4-5. 미확정 ❓

- **닉네임 (확정 2026-12-05)**: 선택 입력. 미입력 시 아이디를 기본값으로 쓴다. 중복은 허용한다. 기본값을 저장 시점에 복사할지 조회 시 대체할지는 3-9절 미결.
- **프로필 이미지 (확정 2026-12-05)**: 4C 범위에서 제외하고 별도 작업으로 분리한다. 로컬 저장인지 외부 스토리지인지는 그 작업에서 결정.
- **자기소개 길이 제한**: 300자로 구현됨 (`backend/src/schemas/user.ts`). 정책 확정 대기 (2026-12-18 기록, Q9).
- **가입일 공개 (확정 2026-12-05)**: 공개하지 않는다. 4-2절 표 참고.

---

## 5. 게시글 관리

### 5-1. 관리자 조회 🔶

- `GET /api/admin/posts?includeDeleted=true`로 삭제 포함 목록.
- 상세는 본문 포함. 사용자 응답과 스키마를 분리.
- 필터: 상태, 작성자 ID, 기간, 제목 키워드.

### 5-2. 삭제와 복구 🔶

| 항목 | 규칙 |
| --- | --- |
| 삭제 방식 | 소프트 삭제 (`deleted_at`). 본문은 DB에 보존 |
| 사유 | 관리자 삭제는 필수. 작성자 본인 삭제는 선택 |
| 주체 기록 | 감사 로그 기준 (`deleted_by` 컬럼 없음, 3-15절 2026-12-18 결정) |
| 복구 | 관리자만 가능. 작성자 본인 삭제 글도 관리자가 복구 |
| 복구 기한 | **삭제 후 90일 이내** (6절) |
| 이미 정상인 글 복구 | 409 `POST_NOT_DELETED` |

### 5-3. 정지 회원 콘텐츠와의 관계 ✅

- 회원이 정지되어도 그 회원의 글은 자동 삭제되지 않음.
- 관리자가 필요하면 **글 단위로** 삭제. 계정 정지와 콘텐츠 삭제는 별개 작업이며 각각 로그가 남음.

---

## 6. 소프트 삭제 보존과 복구 정책

### 6-1. 보존 기간 🔶 / ❓

- 제안: 소프트 삭제된 콘텐츠는 **90일 보존**, 이후 배치로 물리 삭제 (Phase 5).
- 90일 복구 기한은 제안 값. ❓ 운영 정책 확정 필요.
- 물리 삭제 대상: 게시글, 댓글. 관리자 로그는 **삭제 대상이 아님** (6-3절).

### 6-2. 복구 정책 🔶

- 복구는 관리자만. 사유 필수.
- 복구 가능 조건: `deleted_at`으로부터 90일 이내.
- 90일이 지나 물리 삭제된 콘텐츠는 복구 불가. 이때 로그에 남은 기록으로 이력은 확인 가능.
- 복구 시 `deleted_at`, `deleted_by`, `deleted_by_role`, `deleted_reason`을 비우고 `POST_RESTORE` 또는 `COMMENT_RESTORE` 기록.

### 6-3. 로그의 보존 🔶

- `admin_action_logs`는 콘텐츠 purge와 무관하게 **보존**. 보존 기간은 ❓ 별도 결정.

### 6-4. 댓글 정책 (09번 연계) ✅ / 🔶

- 부모 댓글을 삭제해도 대댓글은 유지. (09번 6-3절)
- 게시글 삭제 시 댓글 전부 유지. (09번 6-1절)
- 삭제된 부모에 새 대댓글 작성은 막음. ✅ 확정 (2026-12-05, Q13). 이미 달린 대댓글은 유지한다.

---

## 7. 관리자 작업 이력 (AdminActionLog)

### 7-1. 기록 항목 ✅

| 컬럼 | 기록 | 설명 |
| --- | --- | --- |
| `admin_user_id` | ✅ | 관리자 ID |
| `action` | ✅ | 작업 종류 |
| `target_type`, `target_id` | ✅ | 대상 유형과 ID |
| `reason` | ✅ | 처리 사유 |
| `created_at` | ✅ | 작업 시각 |
| `before_state`, `after_state` | 🔶 | 변경 핵심 값 (선택) |
| `ip_address` | **❌ 수집하지 않음** | 9절 참고 |

### 7-2. 테이블 정의 🔶

```sql
CREATE TABLE admin_action_logs (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  admin_user_id INT NOT NULL,
  action        VARCHAR(40) NOT NULL,
  target_type   VARCHAR(20) NOT NULL,        -- USER | POST | COMMENT | ADMIN_ROLE
  target_id     INT NOT NULL,                -- FK 없음 (대상이 사라져도 기록 유지)
  reason        VARCHAR(500) NOT NULL,
  before_state  JSON NULL,
  after_state   JSON NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_logs_target (target_type, target_id, created_at),
  INDEX idx_logs_admin (admin_user_id, created_at),
  INDEX idx_logs_created (created_at)
);
```

### 7-3. 액션 목록 🔶

| action | target_type | 시점 |
| --- | --- | --- |
| `USER_SUSPEND` | USER | 정지 |
| `USER_UNSUSPEND` | USER | 수동 해제 |
| `USER_ROLE_GRANT` | USER | ADMIN 부여 |
| `USER_ROLE_REVOKE` | USER | ADMIN 해제 |
| `ADMIN_NOMINATE` 외 10종 | USER | 임기·지명·갱신 (2-9-10절 목록) |
| `POST_DELETE` | POST | 관리자 삭제 |
| `POST_RESTORE` | POST | 복구 |
| `COMMENT_DELETE` | COMMENT | 관리자 삭제 |
| `COMMENT_RESTORE` | COMMENT | 복구 |

### 7-4. 변경과 삭제 방지 🔶

- **애플리케이션 계층**: 이 테이블에 대한 UPDATE, DELETE 쿼리를 코드에 두지 않음. 리포지토리는 `insert`와 `find`만 노출.
- **DB 권한 계층**: 애플리케이션 DB 사용자에게 `admin_action_logs`의 `INSERT`, `SELECT` 권한만 부여. `UPDATE`, `DELETE`, `TRUNCATE`는 부여하지 않음.
- **마이그레이션 계층**: 스키마 변경과 권한 설정은 마이그레이션 파일로 관리. 운영 DB에서 수동 변경하지 않음.
- **트랜잭션**: 대상 변경과 로그 INSERT는 같은 트랜잭션. 실패하면 둘 다 롤백.
- 확장 후보 ❓: 로그마다 이전 로그의 해시를 담는 체인 구조로 변조 감지. 현재 규모에서는 도입하지 않음.

### 7-5. 로그 조회 🔶

- `GET /api/admin/action-logs`: `adminId`, `targetType`, `targetId`, `action`, `from`, `to`, `cursor`.
- 대상 상세 화면에서는 해당 대상의 이력만 표시 (예: 회원 상세 하단 정지 이력).
- ADMIN만 조회 가능.

---

## 8. 댓글 관리

### 8-1. 관리자 조회 🔶

- `GET /api/admin/comments?postId=&includeDeleted=true`.
- 대댓글은 부모와 함께 중첩 표시.

### 8-2. 삭제와 복구 🔶

- 소프트 삭제 (`deleted_at`). ※ 2026-12-18 결정 3-15절: `deleted_by`·`deleted_by_role`·`deleted_reason` 컬럼은 추가하지 않고 `admin_action_logs`를 기준으로 한다.
- 관리자 삭제는 사유 필수. `COMMENT_DELETE` 기록.
- 복구는 90일 이내, 관리자만. `COMMENT_RESTORE` 기록.
- 사용자 본인 삭제는 로그에 남기지 않음.

### 8-3. 댓글 삭제 방식 ✅

- Q14 확정 (2026-12-04): 댓글은 **소프트 삭제** (`comments.deleted_at`). 09번 6-3절도 같은 방향으로 맞춘다.

---

## 9. 관리자 로그 IP ✅

- **기본적으로 IP 주소를 수집하지 않음.** `admin_action_logs`에 `ip_address` 컬럼을 두지 않음.
- 예외: 비회원 글쓰기와 댓글의 IP는 원본이 아닌 HMAC 값과 부분 IP만 둔다 (3-10절, 댓글은 3-11절 승인 대기). 관리자 로그에는 적용되지 않는다.
- 보안 감사 요구가 생기면 별도 검토 ❓. 그때 수집 목적, 보존 기간, 개인정보 처리 방침을 함께 정함.
- 액세스 로그(웹 서버 로그)의 IP 보관은 이 문서 범위 밖. 배포 단계(Phase 5)에서 별도 확인.

---

## 10. 일정 재배치

09번 Phase 4를 세 단계로 나눕니다. 인증이 먼저 끝나야 관리자 기능을 올릴 수 있기 때문입니다.

| 단계 | 내용 | 기간 (추정) |
| --- | --- | --- |
| **Phase 4A** 인증과 권한 | 로그인·로그아웃, `role`·`status`·`token_version`, `requireAuth`·`requireActive`·`requireRole`, CSRF, 정지 로그인 차단 | 약 1주 |
| **Phase 4B** 관리자 MVP | AdminActionLog, 회원 목록·상세·정지·해제·권한 변경, 게시글·댓글 관리자 삭제와 복구, 관리자 화면 | 약 2주 |
| **Phase 4C** 작성자 연결, 대댓글, 프로필 | `posts.user_id`, `comments.user_id`, 대댓글, 본인 탈퇴, 공개 프로필 API, 프로필 페이지 | 약 1.5주 |
| **Phase 5** 운영 | 90일 purge 배치, 관리자 환경변수 부트스트랩, 로그, 배포 | 약 1주 |
| **Phase 6** 확장 | 강제 탈퇴, 숨김, 고급 대시보드, 2FA, CSV 내보내기, 좋아요 등 | 필요 시 |

- 09번 Phase 4의 "회원 API 확정 범위 구현"은 **A 선택에 따라 4A, 4C에 분산 구현**.

---

## 11. 작업 견적

### 11-1. 기준

- 1인 개발, 하루 유효 작업 약 5시간 기준.
- 1 man-day(인일) = 하루 유효 작업 1회분.
- 학습, 리뷰, 디버깅 시간은 **버퍼 1.5배**로 별도 표기.
- 아래 값은 **추정치**이며, 미확정 항목 결정에 따라 달라짐.

### 11-2. 단계별 견적

| 단계 | 포함 범위 | 인일 (최소~최대) |
| --- | --- | --- |
| Phase 0 | 기준 태그, 프로젝트명 변경, 의존성 제거 5종, README와 문서 정정 | 1.5 ~ 2 |
| Phase 1 | 모노레포, Express 5 + TS, Drizzle, Docker MySQL, ESLint, CI | 4 ~ 6 |
| Phase 2 | service 계층, Zod, 에러 코드, 게시글 소프트 삭제, 커서 페이지네이션, API 테스트 | 6 ~ 8 |
| Phase 3 | Vite + TS, Tailwind, TanStack Query, 게시글 수정 UI, 삭제 상태 화면, 에러 처리 | 6 ~ 9 |
| Phase 4A | 로그인·로그아웃, role·status·token_version, 미들웨어, CSRF, 정지 차단, 테스트 | 4 ~ 5 |
| Phase 4B | 관리자 API 전체(회원·게시글·댓글·로그·권한), 임기·지명·갱신, CLI 복구, AdminActionLog, 대시보드 포함 관리자 화면 7개, 테스트 | 18 ~ 26 |
| Phase 4C | 작성자 연결, 대댓글 2단계, 본인 탈퇴, 공개 프로필 API, 프로필 페이지(이미지 업로드 제외) | 5 ~ 7 |
| Phase 5 | purge 배치, 환경변수 부트스트랩, 로그, 배포, 모니터링 | 4 ~ 6 |
| **합계** | | **약 48.5 ~ 69** |

> 합계: 최소 48.5인일, 최대 69인일 (2026-12-04 재산정). 기존 표기 55.5는 합산 오류였고, 기존 실제 합계는 최대 55인일이었다.

#### 11-2a. Phase 4B 견적 내역 🔶

| 항목 | 인일 (최소~최대) |
| --- | --- |
| 임기·지명·갱신 (마이그레이션 0003, `admin_requests`, 임기 정리, 전이 서비스, API 8개) | 3 ~ 4 |
| 판정식 통일과 4A 회귀 정리 | 0.5 ~ 1 |
| AdminActionLog 모델, 조회 API, `actor_type` | 1 ~ 1.5 |
| 회원 관리 API (목록, 상세 이메일 포함, 정지·해제·강등) | 2 ~ 3 |
| 게시글·댓글 관리 API (삭제·복구, 사유, Q18) | 1.5 ~ 2 |
| CLI 복구 (`--unsuspend`, `--set-password`, 0명 조건, 감사) | 1 ~ 1.5 |
| 대시보드 기본 집계 API | 0.5 ~ 1 |
| 관리자 화면 7개 (대시보드 포함, 2-10절) | 6.5 ~ 9 |
| 테스트 (2-9-12절, 동시성 반복) | 2 ~ 3 |
| **합계** | **18 ~ 26** |

#### 11-2b. 견적 변경 기록 (2026-12-04)

| 항목 | 기존 | 변경 | 차이 | 사유 |
| --- | --- | --- | --- | --- |
| Phase 4B | 9 ~ 12 | 18 ~ 26 | +9 ~ +14 | 임기·지명·갱신 신규 설계, CLI 복구, 기본 대시보드 포함, 화면 상세화, 테스트 증가 |
| 전체 합계 | 39.5 ~ 55 (표기 55.5) | 48.5 ~ 69 | +9 ~ +14 | 4B 차이와 동일 |
| 기간 환산 (주 4일, 버퍼 1.5배) | 15 ~ 21주 | 18 ~ 26주 | +3 ~ +5주 | 합계 기준 재환산 |

- 고급 대시보드(차트, 기간별 추이, 2 ~ 3인일)는 11-3절 추가 견적으로 남기고 Phase 6에 둔다.

### 11-3. 미확정 항목별 추가 견적

미확정 항목이 확정되면 아래 만큼 늘어납니다. **현재 합계에는 포함하지 않았습니다.**

| 항목 | 추가 인일 | 비고 |
| --- | --- | --- |
| 프로필 이미지 업로드 (로컬 저장) | 2 ~ 3 | 용량·형식 검증, 리사이즈 포함 |
| 프로필 이미지 업로드 (외부 스토리지) | 3 ~ 5 | 계정, 비용, 키 관리 포함 |
| 닉네임과 아이디 분리 | 1 ~ 1.5 | 가입 폼, 중복 검사, 기존 데이터 처리 |
| 개인정보 익명화 구현 | 1 ~ 2 | 법무 검토 시간은 제외 |
| 좋아요 기능 | 2 ~ 3 | 신규 도메인, 쓰기 차단 적용 |
| DB 권한 분리 (로그 INSERT·SELECT 전용) | 0.5 ~ 1 | 운영 DB 계정 설계 포함 |
| 관리자 2FA | 2 ~ 3 | Phase 6 |
| 고급 대시보드 (차트, 기간별 추이) | 2 ~ 3 | Phase 6. 기본 대시보드는 4B 포함 |
| 로그 해시 체인 (변조 감지) | 1 ~ 2 | 현재 미도입 |

### 11-4. 기간 환산

| 구분 | 인일 | 주 4일 근무 기준 | 버퍼 1.5배 포함 |
| --- | --- | --- | --- |
| 기본 범위 | 48.5 ~ 69 | 약 12 ~ 17주 | 약 18 ~ 26주 |
| + 프로필 이미지 (로컬) | +2 ~ 3 | +0.5 ~ 1주 | +1 ~ 1.5주 |
| + 좋아요 | +2 ~ 3 | +0.5 ~ 1주 | +1 ~ 1.5주 |

- 평일 근무 여부와 학습 시간에 따라 달라짐.
- Phase 6은 기간 환산에서 제외.

---

## 12. MVP와 확장 구분

### 12-1. MVP (4A, 4B, 4C)

| 영역 | 포함 |
| --- | --- |
| 권한 | USER/ADMIN, 라우터 단위 검증, 정지 차단, 토큰 무효화, CSRF, 마지막 관리자 보호 |
| 회원 | 관리자 목록·상세, 정지(기간제·무기한), 수동 해제, 역할 변경, 본인 탈퇴 |
| 공개 프로필 | 공개 프로필 API, 프로필 페이지 (이미지 업로드는 ❓ 결정 후) |
| 게시글 | 관리자 목록·상세, 관리자 삭제, 90일 이내 복구 |
| 댓글 | 대댓글 2단계, 관리자 삭제, 90일 이내 복구 |
| 이력 | AdminActionLog 기록과 조회, 변경·삭제 방지 |
| 관리자 계정 | CLI 생성, 역할 변경 |
| 화면 | `/admin` 하위 7개 (대시보드 포함, 2-10절) |

### 12-2. 확장 (Phase 5, 6 이후)

| 항목 | 이유 |
| --- | --- |
| 관리자 강제 탈퇴 | 정지로 대부분 해결 |
| 숨김(hide) 처리 | 삭제와 구분되는 중간 조치. 정책 확정 후 |
| 개인정보 익명화 | ❓ 법적 보관 기간 확인 필요 |
| 탈퇴 계정 복구 | 승인 절차 필요 |
| 정지 기간 만료 로그 | 필요성 낮음 |
| 로그 CSV 내보내기 | 운영 요구 발생 후 |
| 고급 대시보드 (차트, 기간별 추이) | 데이터가 쌓인 뒤 |
| 관리자 2FA | 운영 규모 확대 시 |
| 로그 해시 체인 | 감사 요구 발생 시 |
| 삭제 데이터 purge 배치 | Phase 5에서 구현, 보존 기간 확정 후 |
| 이의 신청 | 운영 정책 필요 |
| 중간 역할(모더레이터) | 권한 세분화 필요 확인 후 |
| 좋아요 | ❓ 도입 여부 결정 후 |

---

## 13. 기존 계획서(09번)와의 정합성 확인

### 13-1. 충돌 여부 결과

| 09번 내용 | 10번 결정 | 결과 |
| --- | --- | --- |
| 회원 API A/B/C 미확정 (09 §1, §5, §8) | A 선택 | **갱신 필요.** 09번 해당 항목을 확정으로 수정 |
| 프로필 페이지 필요 여부 미확정 (09 §8) | 필요 | **갱신 필요** |
| 09 Phase 4의 회원 API 구현 (5절 결정 후) | A 기준으로 4A, 4C에 분산 | **갱신 필요** |
| 이메일 노출 (09 §5-2, C 선택지에서 "노출") | 공개 금지 | 충돌 없음. C는 선택되지 않음 |
| 정지 관련 내용 | 09에는 없음 | 충돌 없음. 신규 추가 |
| 댓글 삭제 소프트 삭제 (09 §6-3) | 10에서도 소프트 삭제 전제 | Q14 확정 (2026-12-04). 09 6-3절도 확정 표기 |
| 게시글 소프트 삭제, 상세 200 (09 §6-1) | 동일하게 유지 | 충돌 없음 |
| 대댓글 2단계 (09 §6-2) | 동일 | 충돌 없음 |
| 탈퇴 회원 글 유지 | 09에는 탈퇴 정책 없음 | 충돌 없음. 신규 추가 |
| IP 관련 | 09에는 없음 | 충돌 없음 |
| Phase 5에 purge (09 §7) | 10의 90일 purge를 Phase 5에 배치 | 일치 |

### 13-2. 09번 갱신 방향

- 09번 §1 결정 표의 회원 API 행을 "A 선택, 10번 참고"로 수정.
- 09번 §5 제목을 "A 선택 (확정)"으로 수정.
- 09번 §8 결정 목록에서 1, 2번을 해결 처리.
- 09번 Phase 4 항목의 회원 API 문구를 A 기준으로 수정.

> 09번 수정은 이번 작업에서 함께 진행합니다. 변경 내용은 위 4곳에 한정되며, 나머지 내용은 그대로 둡니다.

---

## 14. 미확정 항목 목록 (❓)

구현 전에 결정하거나, 구현 범위에서 제외해야 하는 항목입니다. **임의로 확정하지 않았습니다.**

| 번호 | 항목 | 영향 단계 | 기본 처리 (제안) |
| --- | --- | --- | --- |
| Q1 | 탈퇴 회원 개인정보 익명화 범위와 시점 | 4C, 5 | 현행 유지 (탈퇴 시 아이디·이메일·비밀번호 해시 NULL, 재가입 차단 HMAC 보관). **법무 검토 요청 (2026-12-18)** |
| Q2 | 개인정보 보관 기간 (법령 기준) | 5 | 현행 유지 (purge 없음). **법무 검토 요청 (2026-12-18)** |
| Q3 | 관리자끼리 정지 가능 여부 | 4B | ✅ 확정 (2026-12-04): 관리자 간 정지 허용. 2-7절 가드 적용 |
| Q4 | 복구 기한 90일의 적정성 | 5 | 90일 (제안). 복구 기능 미구현 유지. Q2 확정 후 결정, **법무 검토 요청 (2026-12-18)** |
| Q5 | 로그 보존 기간 | 5 | 현행 유지 (삭제 코드 없음, 사실상 영구 보존). **법무 검토 요청 (2026-12-18)** |
| Q6 | 보안 감사 요구 시 IP 수집 | 6 | 수집하지 않음 |
| Q7 | 닉네임과 아이디 분리 | 4C | ✅ 확정 (2026-12-05): 닉네임 선택 입력, 미입력 시 아이디 기본값, 중복 허용 |
| Q8 | 프로필 이미지 업로드 방식 (로컬 또는 외부) | 4C | ✅ 4C 범위에서 제외 (2026-12-05). 별도 작업에서 결정 |
| Q9 | 자기소개 길이 제한 | 4C | 300자로 구현 완료. 정책 확정 대기 (2026-12-18) |
| Q10 | 가입일 공개 여부 | 4C | ✅ 확정 (2026-12-05): 공개하지 않음 |
| Q11 | 프로필 URL 기준 (아이디 또는 닉네임) | 4C | ✅ 결정 (2026-12-18): 숫자 ID 경로 `/users/:userId` 유지 |
| Q12 | 좋아요 기능 도입 여부 | 6 | 미정. 도입 시 쓰기 차단 규칙 자동 적용 |
| Q13 | 삭제된 부모에 새 대댓글 허용 | 4C | ✅ 확정 (2026-12-05): 막음 |
| Q14 | 댓글 소프트 삭제 확정 | 4B | ✅ 확정 (2026-12-04): 댓글 소프트 삭제 |
| Q15 | 정지 중 프로필 수정 차단 | 4C | ✅ 확정 (4A 승인): 차단 |
| Q16 | `WITHDRAWN` 계정 복구 절차 | 6 | 미도입 |
| Q17 | 관리자 비밀번호 최소 길이 | 4A | ✅ 확정 (4A 승인): 12자 |
| Q18 | 관리자 본인 콘텐츠를 다른 관리자가 삭제하는 정책 | 4B | ✅ 확정 (2026-12-04): 다른 관리자가 작성한 콘텐츠도 관리자 권한으로 삭제 가능. 행위자와 사유를 감사 로그에 기록 |
| D1 | 갱신 요청 가능 기간 (2-9-6절) | 4B | ✅ 확정 (2026-12-04): 만료 30일 전부터 만료 시각까지 |
| D2 | 지명 수락 대기 기한 (2-9-4절) | 4B | ✅ 확정: 지명 시각부터 14일 이내 수락. 이후 수락 불가 |
| D3 | 갱신 승인 시 임기 계산 (2-9-6절) | 4B | ✅ 확정: 승인 시각부터 6개월, 잔여 임기 누적 없음. 신규 임기는 수락 시각부터 |
| D4 | `admin_action_logs.admin_user_id` NULL 허용과 `actor_type` (2-9-10절) | 4B | ✅ 승인: `actor_type`은 `USER`·`CLI`, `SYSTEM`은 E1에서 추가. USER는 `admin_user_id` 필수, CLI·SYSTEM은 NULL 허용 |
| D5 | 마이그레이션 적용 시 기존 ADMIN 처리 (2-9-9절) | 4B | ✅ 확정: 적용 시점에 기존 관리자에게 6개월 임기 부여 |
| E1 | 시스템 자동 만료(`ADMIN_TERM_EXPIRE`, `ADMIN_NOMINATION_EXPIRE`)의 `actor_type` | 4B | ✅ 확정 (2026-12-04): `SYSTEM` 추가. `actor_type`은 `USER`·`CLI`·`SYSTEM`. CLI와 SYSTEM은 `admin_user_id` NULL 허용, DB CHECK 반영 |
| E2 | CLI 복구 시 대상 계정 비밀번호 | 4B | ✅ 확정 (2026-12-04): 기본은 비밀번호를 바꾸지 않음. `--set-password`를 명시한 경우에만 `ORBIT_ADMIN_PASSWORD` 값으로 재설정 (현재 4A CLI는 항상 재설정하므로 구현 시 분기 필요) |
| E3 | CLI 복구 실행 조건 (0명일 때만 허용) | 4B | ✅ 확정 (2026-12-04): 활성 관리자 0명일 때만 허용. 2-9-7-1절 |
| E4 | CLI 복구 대상이 정지·탈퇴 계정일 때 | 4B | ✅ 확정 (2026-12-04): ACTIVE는 일반 복구. SUSPENDED는 `--unsuspend`와 사유 필수. WITHDRAWN은 복구 불가. 상태 변경과 감사 로그는 같은 트랜잭션 |
| E5 | 임기 30일 이내 경고, 지명 대상 정지 중 지명 불가 | 4B | ✅ 확정 (2026-12-04): 임기 만료 30일 이내 경고 표시. 정지된 회원은 지명 대상에서 제외 |
| Q19 | 관리자 회원 목록·상세의 이메일 노출 범위 | 4B | ✅ 확정 (2026-12-04): 목록 API 응답에는 이메일 미포함. 상세 API는 관리자 권한 확인 후 이메일 반환 |

---

## 15. Phase 0 실행 준비 상태

### 15-1. Phase 0 항목 점검

| 항목 | 상태 |
| --- | --- |
| 프로젝트명 Orbit 확정 | ✅ 준비됨 |
| 의존성 제거 5종 승인 | ✅ 승인 완료 (실행 지시 대기) |
| reportWebVitals 제거 영향 범위 | ✅ 확인 완료 (`index.js` 3줄 + 파일 1개) |
| `@fortawesome/*` 사용처 | ✅ 0건 확인, 대체 불필요 |
| README, `.env.example` 정정 범위 | ✅ 확인 완료 |
| 현재 상태 실행 확인 (MySQL 필요) | ⏳ 실행 환경 필요 |
| 기준 태그 `v0.1.0-legacy` | ⏳ 실행 지시 대기 |

### 15-2. 판정

- **Phase 0은 실행 가능한 상태입니다.** 미확정 항목(Q1~Q18)은 Phase 0 작업에 영향을 주지 않습니다.
- 실행 전 필요한 것은 **실행 지시 한 번**과 **MySQL 환경**(실행 확인용)입니다.
- 프로젝트명 변경 시 DB 이름 `bit_universe` → `orbit` 전환 방식 (재시드 또는 덤프 복원)을 함께 정해야 합니다. 이것은 Phase 0 블로커가 아니라 Phase 0 중 결정 사항입니다.

---

## 16. 다음 단계

1. Phase 4A 이전 결정 (Q17 관리자 비밀번호 12자, Q15 프로필 수정 차단, Q3 관리자 상호 정지)은 모두 확정됨
2. Phase 0 실행 지시
3. Phase 4A 시작 브랜치: `feat/auth-roles` (기준 `develop`)
