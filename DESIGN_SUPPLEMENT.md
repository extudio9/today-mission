# 기획·시스템·설계 보완서 (v1.1 → v1.2 실행 보완)

원본 설계 문서(`3남매_자기주도_시스템_웹앱_기반_설계_v1.1`)에서 **미검증·미정의**로 남아 있던 부분을 실제 운영 가능한 코드와 규칙으로 보완한 문서입니다.

## 1. 데이터·동기화 보완
| 항목 | v1.1 기존 한계 | 보완 내용 (이번 구현에 반영) |
|---|---|---|
| CORS 사전 확인(OPTIONS) | 1/2 실측 전 미검증 | `POST` 요청을 `Content-Type: text/plain;charset=utf-8`으로 전송해 preflight 요청을 회피 |
| 동시 쓰기 충돌 | Apps Script 동시 실행 한도 미명시 | `Code.gs`에 `LockService.getScriptLock().tryLock(10000)` 적용으로 패드·폰 동시 적립 보호 |
| 중복 적립(Idempotency) | 클라이언트 중복 제거만 언급 | 서버(`Code.gs`)에서도 `coin`은 `id` 기준 중복 무시, `day_card`는 `status` 진행도(`planned < running < skipped < done`) + `updated_at` 기준 병합 |
| 기기 시계 오차 | 로컬 시각 기준 동기화 | `pull` 응답에 `serverTime`을 포함해 기기 간 시계가 조금 달라도 `since` 커서가 어긋나지 않음 |
| 자정/KST 경계 | `월 00:00` 기준만 명시 | `toISOString()`(UTC) 대신 로컬 연·월·일 기반 `formatDateLocal`, `getWeekStartStr` 사용 (오전 00:00~09:00 날짜 어긋남 방지) |
| 비밀 관리 | 가족 코드 입력 위치만 명시 | `FAMILY_CODE`는 Google Apps Script `PropertiesService`(스크립트 속성)에만 저장, 프론트 코드·시트 셀·GitHub 공개 저장소에 절대 미포함 |
| 백업/복구 | 내보내기 버튼 개념만 존재 | `S1 설정`에 JSON `백업 내보내기` + `백업 복구 가져오기(기존 기록과 id 병합)` 모두 구현 |
| 취소/수정 규칙 | coin append-only 원칙만 명시 | 마켓 승인 시 `spend` 음수 행 자동 추가, 보류 시 상태만 복원해 잔액 불일치 방지 |

## 2. 기획·UX 보완
| 항목 | v1.1 기존 한계 | 보완 내용 |
|---|---|---|
| `review` 탭 위치 | 3장은 보조 표로 기재, 6.3은 시트 제외 | `Code.gs`에 `review` 탭을 포함해 주간 리뷰도 다기기 보존 가능(원치 않으면 미사용 무방) |
| 마켓 토요일 테스트 | 평일 개발·검수 시 잠금만 보임 | `P3 마켓 승인`에 부모 전용 `토요일 외 임시 열기` 토글을 두어 아이 화면 오염 없이 사전 점검 가능 |
| 부모 PIN 최초 설정 | 코드에 PIN을 넣지 않을 때 진입 방법 미정의 | `parentPin`이 비어 있는 첫 기기에서 자동으로 4자리 PIN 생성 패드를 표시 |
| 아이 화면 실수 방지 | K0 전환 확인만 명시 | `K2 타이머`에서 `[그만]` 누를 때 1회 확인 모달, `K5 마켓`에서 `[신청]` 시 1회 확인 모달 추가 |
| 일요일 휴무 처리 | 카드 없음 원칙만 명시 | 일요일에는 `일요일은 쉬는 날이야` 안내 + 가족 합산 게이지만 노출 |
| 채훈(초3) 촉감 병행 | 스티커 언급 | `K3 완료 모달`과 `K4 내 보드`에서 20칸 스티커 보드를 노출하고 벽 판 붙이기 안내 문구 제공 |

## 3. 아직 현장에서 확정해야 할 항목 (부모 결정 8번 중 남은 것)
1. **기기 현황(1번)**: 패드 대수·OS 버전·개인 기기 여부를 확정한 뒤 각 기기 `S1 설정`에서 `기본 프로필` 고정 여부를 선택합니다.
2. **iPadOS 저장 정책(6.7)**: 반드시 `Safari > 공유 > 홈 화면에 추가`로 실행해야 브라우저 데이터 자동 정리를 피할 수 있습니다.
3. **1/2 실측**: `S1 > 지금 동기화` 응답 시간을 확인하고 1초 초과 시에도 앱은 로컬 먼저 반영하므로 아이 체감은 유지됩니다.
4. **8번 시트 소유 계정**: 아빠 구글 계정 1개로 확정하여 `Code.gs`를 배포합니다(만 14세 미만 아이 계정 미생성).


---

## 6. [선택·자발적] Season 90 동기화 가정 서버 원자 구매 프로토콜 설계 (`s90-atomic-v1`)

> **중요 안전 원칙**: 이 프로토콜은 기존 사용자의 Google Sheets 구조나 `Code.gs`를 자동으로 변경하지 않으며, 기본 배포본(`v2.7.1`)의 `Code.gs`는 `v2.6.7(8fa18cf)`과 100% 동일하게 유지됩니다. 동기화 가정의 기존 사용자는 무료 성장판·스타터 선택·13주 성취·착용/해제·목표 찜을 제한 없이 사용할 수 있으며, 서버 원자 구매를 지원하는 별도 백엔드/스크립트를 자발적으로 연동한 가정에만 유료 상점 결제가 활성화됩니다.

### 6.1 클라이언트 안전 게이트 (`store.js`)
- 공개 API `MissionStore.purchaseSeason90Item(kidId, sku, opts)`는 **클라이언트 주입 영수증(`opts.serverReceipt`)을 일절 신뢰하지 않으며**, `canSync(homeId) === true`인 동기화 가정에서는 항상 `sync_atomic_purchase_unsupported`로 차단합니다.
- 오직 비동기 서버 어댑터 경로 `MissionStore.purchaseSeason90ItemWithServer(kidId, sku, serverAdapter, opts)`만:
  1. `serverAdapter.getCapabilities({ homeId })`로 `atomicPurchase === true`를 사전 확인하고,
  2. `serverAdapter.confirmPurchase({ homeId, kidId, sku, price, eventId })`를 호출해 서버 잠금(`LockService` 등) 기반 원장 검증 결과를 받은 뒤,
  3. 비공개 내부 심볼 토큰(`INTERNAL_SERVER_PURCHASE_TOKEN`)을 통해서만 로컬 원장·소유권 반영을 허용합니다.

### 6.2 선택 서버 응답 규격
- `getCapabilities({ homeId }) -> { atomicPurchase: true, protocolVersion: "s90-atomic-v1" }`
- `confirmPurchase({ homeId, kidId, sku, price, eventId }) -> { accepted: true, atomicVerified: true, homeId, kidId, sku, txId, confirmedBalance }`
- 서버는 동일 `eventId` 재시도에 멱등 응답을 반환하고, 잔액 부족 또는 이미 보유한 SKU에 대해 `accepted: false`로 거절해야 합니다.
