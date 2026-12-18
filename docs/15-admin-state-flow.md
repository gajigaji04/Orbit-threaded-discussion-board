# 15. 관리자 지명·정지·갱신 상태 흐름 (2026-12-18 점검)

- 상태: **코드 기준 정리본**. 정책 원문은 `docs/10-admin-extension-plan.md` (2-9절, 14절 D1~D5, E1~E5)가 기준이다.
- 코드 기준: `backend/src/db/schema.ts`, `services/adminRequest.ts`, `services/adminTerm.ts`, `models/Session.ts`.

## 1. 데이터 모델

| 대상             | 필드               | 값                                                                                   |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------ |
| `users`          | `role`             | `USER`, `ADMIN` (저장된 값. 실제 권한은 아래 `effectiveRole`)                        |
| `users`          | `status`           | `ACTIVE`, `SUSPENDED`, `WITHDRAWN` (정지 시간은 `suspended_until`, NULL이면 무기한)  |
| `users`          | `admin_expires_at` | 임기 종료 시각 (6개월, 승인 또는 지명 수락 시각부터)                                 |
| `admin_requests` | `type`             | `NOMINATION` (지명), `RENEWAL` (갱신)                                                |
| `admin_requests` | `status`           | `PENDING`, `ACCEPTED`, `REJECTED`, `APPROVED`, `CANCELLED`, `EXPIRED`                |
| `admin_requests` | `expires_at`       | 요청 기한 (지명 14일, 갱신은 현재 임기 만료 시각)                                    |
| `admin_requests` | `pending_key`      | `PENDING`일 때만 `type:대상 id`. UNIQUE로 같은 대상의 대기 요청 중복을 DB에서 막는다 |

## 2. 권한 판정 (요청마다 DB 시각으로)

`models/Session.ts`의 `effectiveRole`이 권한을 정한다.

```
effectiveRole = ADMIN  if  role = 'ADMIN' AND admin_expires_at > NOW() AND 상태 = ACTIVE
              = USER   otherwise
```

- 임기가 끝났거나, 정지·탈퇴 상태이면 저장된 `role`이 `ADMIN`이어도 **즉시** `USER`로 본다.
- 따라서 정리 작업이 늦어도 권한 누수는 없다. 아래 3절의 지연은 저장 상태와 화면 집계에만 영향을 준다.

## 3. 상태 전환

### 3-1. 지명 (`NOMINATION`)

| 전환                     | 조건                                                                                        | 결과                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 생성                     | 활성 관리자가 활성 회원을 지명 (본인 지명 금지, 대기 중 지명은 하나)                        | `PENDING`, 기한 14일                                                           |
| 수락                     | 대상자가 수락. 정지 중이거나 이미 관리자면 409 `TARGET_NOT_ELIGIBLE`, 요청은 `PENDING` 유지 | `ACCEPTED`, 임기 시작 (수락 시각부터 6개월)                                    |
| 수락 시 지명자 자격 상실 | 지명자가 관리자 자격을 잃었음                                                               | `CANCELLED`, 409 `NOMINATOR_NOT_ELIGIBLE`. 되살리지 않는다 (2026-12-04 확정 b) |
| 거절                     | 대상자가 거절                                                                               | `REJECTED`                                                                     |
| 기한 경과                | 14일 초과                                                                                   | `EXPIRED` (정리 작업 또는 요청 처리 시점, 409 `REQUEST_EXPIRED`)               |

### 3-2. 갱신 (`RENEWAL`)

| 전환      | 조건                                                                                 | 결과                                                      |
| --------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| 생성      | 본인 관리자, 만료 30일 전부터 만료 시각까지 (D1). 밖이면 409 `RENEWAL_WINDOW_CLOSED` | `PENDING`, 기한은 현재 임기 만료 시각                     |
| 승인      | 다른 활성 관리자 1명 (본인 요청 승인 금지, 403 `SELF_APPROVAL_FORBIDDEN`)            | `APPROVED`, 승인 시각부터 6개월 (D3, 잔여 임기 누적 없음) |
| 거절      | 다른 관리자                                                                          | `REJECTED`                                                |
| 취소      | 요청자 또는 시스템                                                                   | `CANCELLED`                                               |
| 기한 경과 | 임기 만료 시각 경과                                                                  | `EXPIRED`                                                 |

### 3-3. 정지와 해제

- 정지: `status = SUSPENDED`. 관리자 역할은 DB에 그대로 둔다. 권한은 `effectiveRole`에서 빠진다 (2026-12-04 결정).
- 해제: 임기가 남았으면 권한이 돌아오고, 정지 중 임기가 끝났으면 `USER`가 된다.
- 정지 중 대기 중 지명 수락은 막힌다 (3-1). 갱신 승인 자격 검사의 세부는 4절 5번에서 확인이 필요하다.

### 3-4. 임기 자동 정리 (`settleExpired`)

- 실행 시점: 관리자 요청과 조회의 진입점, 로그인에서 호출한다 (`adminRequest`, `adminMember`, `adminOverview`, `authService`).
- 하는 일: (1) 임기가 끝난 `ADMIN`을 `USER`로 내리고 세션을 무효화, (2) 기한이 지난 `PENDING` 요청을 `EXPIRED`로 바꾼다. 둘 다 `SYSTEM` 로그를 남긴다.
- 여러 번 실행해도 결과가 같다 (멱등). 잠금 순서는 회원 행 → 요청 행.

## 4. 점검 결과

1. **갱신 30일 제한**: 구현과 테스트가 있다 (`admin-term.test.js`, `RENEWAL_WINDOW_CLOSED`). 정책 D1과 일치한다. 추가 작업 없음.
2. **지명 수락 시 정지 대상**: 409 `TARGET_NOT_ELIGIBLE`, 요청은 `PENDING` 유지. 정책과 일치한다.
3. **지명자 자격 상실**: `CANCELLED`로 무효 처리하고 되살리지 않는다. 정책과 일치한다.
4. **정리 지연 (G1, 결정 필요)**: 스케줄러가 없어서 정리는 요청이 들어올 때만 실행된다. 그 전까지 DB에는 만료된 `ADMIN`과 기한이 지난 `PENDING`이 남는다.
   - 보안 영향: 없음 (2절). 권한은 요청마다 판정된다.
   - 화면 영향: 정리 전에는 집계와 목록에 옛 상태가 보일 수 있다.
   - 선택지: (a) 현재대로 둔다, (b) 주기 실행 작업을 추가한다. (b)는 운영 방식 결정이 필요하다 (`TODO-ops.md`).
5. **갱신 승인자 자격**: 승인 시점에 승인자의 자격을 다시 확인하는지는 이번 점검에서 코드를 끝까지 읽지 않았다. 필요하면 테스트로 확인한다.
