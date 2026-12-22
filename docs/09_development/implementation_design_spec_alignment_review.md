# Implementation Design Spec Alignment Review

## Executive Summary

이 문서는 pre-freeze 시점에 작성된 구현 설계서 `docs/06_mobile/frontend_rebuild_plan.md`를 현행 `v1-spec-freeze` 기준으로 정렬하기 위한 분석 및 수정 초안이다.

핵심 결론은 다음과 같다.

- 기존 구현 설계서는 `frontend/` 중심의 재구축 계획과 legacy 화면 명칭을 전제로 하므로, 현재 active surface인 `mobile/` 및 현행 canonical API baseline과 직접 일치하지 않는다.
- 현재 `mobile` 구현은 단순 UI 목업이 아니라, canonical API 연동 및 로컬 실검증이 완료된 범위가 넓다.
- 따라서 기존 설계서는 더 이상 "재구축 계획"으로 유지하면 안 되며, 현행 기준에서는 "구 설계/legacy 정렬 대상 문서"로 재분류하고, 실제 구현/검증 상태와 남은 spec gap을 반영하는 문서로 수정되어야 한다.
- 특히 `Outfit Detail`, `Recommendation history`, `Comment edit/delete`, `Message edit/delete`, `Account Settings`, `Post media access`, `customer-center/admin/payment/review` 계열은 각각 `미구현`, `범위 밖`, `문서 충돌`, `추가 spec 필요`로 엄격히 분리해야 한다.

---

## 목적

본 문서의 목적은 다음과 같다.

- `docs/06_mobile/frontend_rebuild_plan.md`를 현행 authoritative spec baseline에 맞게 수정하기 위한 기준을 제공한다.
- 현재 `mobile` 구현 진행 상태를 canonical spec 관점에서 재정리한다.
- 기존 구현 설계서의 outdated, unsupported, over-scoped, conflicting 항목을 식별한다.
- 기존 구현 설계서를 수정할 때 허용되는 범위와 금지되는 내용을 명확히 한다.

본 문서는 구현을 승인하는 문서가 아니다.
본 문서는 기존 설계서를 수정하기 위한 정렬 분석 초안이다.

---

## 기준 문서

본 검토는 다음 문서를 우선 기준으로 사용했다.

### 최우선 기준

- `docs/MASTER_INDEX.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/entity_index.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`

### 함께 검토한 문서

- `docs/governance/ai_development_contract.md`
- `docs/governance/ai_spec_validation_rules.md`
- `docs/system/system_spec.md`
- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/navigation_structure.md`
- `docs/06_mobile/state_management.md`
- `docs/07_features/community_feature.md`
- `docs/07_features/chat_feature.md`
- `docs/07_features/marketplace_feature.md`

### 적용 baseline

- `v1-spec-freeze`

문서 충돌 시 적용 우선순위는 다음과 같다.

`governance -> canonical -> system -> architecture -> backend -> ai -> mobile -> features -> operations -> development -> ai_safety`

---

## 검토 대상 문서

### 주 검토 대상

- `docs/06_mobile/frontend_rebuild_plan.md`

### 보조 참조 문서

- `docs/06_mobile/frontend_alignment_status.md`

보조 참조 문서는 현재 구현 경과를 추적하는 데 유용하지만, authoritative source는 아니다.
특히 `frontend/`를 active implementation surface로 전제하는 부분은 현재 `mobile/` 기준과 직접 일치하지 않을 수 있으므로 보조 증거로만 사용해야 한다.

---

## 현재 구현 상태 요약

현재 `mobile` 구현은 단순 UI 목업 단계가 아니다.
현재 상태는 canonical API 연동과 로컬 실검증이 진행된 모바일 클라이언트 상태로 보는 것이 타당하다.

현재 active client surface는 다음과 같이 해석해야 한다.

- active implementation layer: `mobile/`
- authoritative behavior source: `docs/`
- backend orchestration required domains: recommendation, virtual try-on, media access, chat authorization

현 시점에서 구현/검증 상태를 요약하면 다음과 같다.

- 인증과 프로필 흐름은 canonical auth/user API에 연결되어 있다.
- 옷장, 커뮤니티, 마켓플레이스, 채팅은 조회/생성/상세/일부 수정 흐름까지 로컬 실검증이 완료되었다.
- buyer/seller 양방향 채팅 플로우까지 로컬 실검증이 완료되었다.
- 반면 outfit detail/update/delete, recommendation history/list, comment edit/delete, message edit/delete 등은 canonical API 부재로 인해 현재 범위에 포함되지 않는다.
- `Account Settings`는 mobile 문서에는 존재하지만, canonical user/auth API 관점에서 별도 backend contract가 명확하지 않다.
- `Post Detail`의 media 표시 기대와 canonical media owner-only access rule 사이에는 문서 충돌이 존재한다.

---

## 실검증 완료 범위

다음 항목은 현재 구현 진행 보고 기준으로 실제 API 연동 및 로컬 실검증이 완료된 범위다.

### Auth / User

- `POST /auth/signup`
- `POST /auth/login`
- `POST /auth/refresh`
- `GET /users/me`
- `PATCH /users/me`

### Closet

- `GET /closet/items`
- `POST /closet/items`
- `GET /closet/items/{clothing_item_id}`
- `PATCH /closet/items/{clothing_item_id}`
- `DELETE /closet/items/{clothing_item_id}`

### Outfit

- `GET /outfits`
- `POST /outfits`

### Recommendation / Virtual Try-On

- `POST /recommendations/generate`
- `POST /virtual-tryon/previews`

### Community

- `GET /posts`
- `POST /posts`
- `GET /posts/{post_id}`
- `PATCH /posts/{post_id}`
- `GET /posts/{post_id}/comments`
- `POST /posts/{post_id}/comments`

### Marketplace

- `GET /marketplace/items`
- `POST /marketplace/items`
- `GET /marketplace/items/{marketplace_item_id}`
- `PATCH /marketplace/items/{marketplace_item_id}`
- `DELETE /marketplace/items/{marketplace_item_id}`

### Chat

- `POST /chat/rooms`
- `GET /chat/rooms`
- `GET /chat/rooms/{chat_room_id}`
- `GET /chat/rooms/{chat_room_id}/messages`
- `POST /chat/messages`

### 플로우 검증 메모

- buyer가 active listing을 보고 seller contact를 통해 chat room을 생성하는 흐름이 검증되었다.
- buyer가 보낸 메시지를 seller participant가 읽는 흐름이 검증되었다.
- marketplace listing status transition은 `draft -> active`와 logical remove 흐름이 검증되었다.
- community post author update는 canonical mutable field만 사용해 검증되었다.

---

## 스펙상 미구현 항목

다음 항목은 현 canonical spec에는 정의되어 있으나, 현재 구현 진행 보고 또는 현재 `mobile` 구현 기준으로 아직 구현/정렬/실검증이 완료되지 않은 범위다.

### 구현 또는 검증 미완료

- `POST /closet/items/upload`
  - canonical API에는 존재하지만, 현재 `mobile` verified scope는 `POST /closet/items` 중심이다.
  - image file upload 기반 옷장 생성은 현 진행 보고 기준 실검증 완료 범위에 포함되지 않는다.

- `POST /media/upload`
  - canonical API에는 존재한다.
  - community/media attachment의 fully aligned mobile flow는 현재 verified scope에 포함되지 않는다.

- `POST /recommendations/{recommendation_id}/feedback`
  - canonical API에는 존재한다.
  - 현재 구현 진행 보고의 verified scope에는 포함되지 않는다.

- `GET /media`
  - canonical API에는 존재한다.
  - 현재 mobile 구현 범위에서는 일반 media browser 성격의 화면 흐름이 정리되어 있지 않다.

주의:
위 항목은 canonical에 정의되어 있으므로 "추가 spec 없이 구현 가능" 범주에 가깝다.
다만 현 구현 보고 기준으로는 완료 상태로 보지 않아야 한다.

---

## 현재 canonical 범위 밖 항목

다음 항목은 현재 canonical API 또는 canonical entity 범위 밖이므로, 기존 구현 설계서에서 구현 대상으로 유지하면 안 된다.

### API 부재로 인한 범위 밖

- Outfit Detail
- Outfit Update
- Outfit Delete
- Recommendation history/list
- Comment edit
- Comment delete
- Message edit
- Message delete

근거:

- `docs/canonical/api_contract.md`에는 `GET /outfits`와 `POST /outfits`는 있으나 detail/update/delete는 없다.
- `docs/canonical/api_contract.md`에는 `GET /recommendations`가 없다.
- `docs/canonical/api_contract.md`에는 comment/message edit/delete API가 없다.

### legacy / unsupported feature scope

- customer center
- inquiry flow
- admin console / admin workflow
- payment processing
- purchase confirmation
- refund / exchange
- shipping lookup
- review / 후기
- favorites / wishlist
- direct mannequin generation
- direct VTON endpoint flow
- body-type persistence for try-on

근거:

- `docs/canonical/entity_index.md`에 해당 전용 canonical entity가 없다.
- `docs/07_features/marketplace_feature.md`는 transaction/payment 계열을 명시적으로 scope 밖으로 둔다.
- `docs/system/system_spec.md` 및 canonical docs는 customer-center/admin/review/payment 도메인을 정의하지 않는다.

이 항목들은 다음 중 하나로만 다뤄야 한다.

- `범위 외`
- `legacy`
- `추가 spec 필요`

구현 설계서에서 활성 구현 대상처럼 유지하면 안 된다.

---

## 문서 충돌 및 해석 필요 항목

### 1. Post Detail media 표시 기대 vs canonical media owner-only access

- `docs/06_mobile/screen_spec.md`와 `docs/07_features/community_feature.md`는 post detail에서 associated media 표시 기대를 준다.
- 그러나 `docs/canonical/api_contract.md`의 `GET /media/{media_asset_id}`는 Media Core v1에서 owner-only access rule을 가진다.
- 따라서 타인 post의 `media_asset_ids`를 mobile client가 안정적으로 전부 표시할 수 있다는 전제는 canonical 기준으로 보장되지 않는다.

정렬 원칙:

- 구현 설계서에는 "post detail may attempt media resolution only within canonical media access constraints" 수준으로 보수적으로 써야 한다.
- 타인 글 media에 대해 공개 접근이 가능한 것처럼 적으면 안 된다.

### 2. Account Settings navigation vs canonical API ambiguity

- `docs/06_mobile/screen_spec.md`는 Profile Screen에서 account settings 접근을 언급한다.
- 그러나 canonical user/auth API는 `GET /users/me`, `PATCH /users/me`, `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh` 중심이다.
- 별도 `Account Settings` 전용 backend contract는 명시되어 있지 않다.

정렬 원칙:

- `Account Settings`는 현행 baseline에서 별도 backend 기능으로 쓰면 안 된다.
- 가능하더라도 `Profile` 내 canonical `User` 수정 범위를 UI/내비게이션 수준으로 분리하는 정도로만 기술해야 한다.
- 별도 password change, notification settings, security device list 같은 내용을 추가하면 안 된다.

### 3. Outfit Detail required screen expectation vs canonical API absence

- `docs/06_mobile/frontend_rebuild_plan.md`는 Outfit Detail을 required missing screen처럼 서술한다.
- 그러나 higher-precedence canonical `api_contract`에는 해당 endpoint가 없다.

정렬 원칙:

- Outfit Detail은 "현재 baseline에서 구현 필수"로 쓰면 안 된다.
- `spec update 필요` 또는 `현재 canonical 범위 밖`으로 분류해야 한다.

### 4. `frontend/` active surface 전제 vs 현재 `mobile/` active implementation

- 기존 설계서는 `frontend/`를 effective surface로 둔다.
- 현재 구현 진행과 repository 운영 기준은 `mobile/`을 active mobile client surface로 봐야 한다.

정렬 원칙:

- 구현 설계서의 경로 기준은 `mobile/`로 수정해야 한다.
- legacy `components/...` inventory는 historical reference로만 남기거나 삭제해야 한다.

### Conflict Register

| ID | 항목 | 문제 유형 | 현재 기준 | 정렬 방향 |
|---|---|---|---|---|
| CR-01 | mobile screen expectation vs canonical media access restriction | 문서 충돌 | `screen_spec`는 post media 표시 기대, `api_contract`는 `GET /media/{id}` owner-only | canonical 우선, 제한적 표시 또는 추가 spec 필요로 기록 |
| CR-02 | account settings navigation vs canonical API ambiguity | 해석 필요 | mobile 문서는 navigation 기대, canonical은 별도 account-settings 계약 부재 | UI 분리 가능성으로만 기술, backend contract 추가 금지 |
| CR-03 | legacy customer-center/admin/payment/review scope vs current canonical baseline | 범위 충돌 | canonical entity/API 부재, marketplace feature는 payment out-of-scope 명시 | `범위 외` 또는 `spec update 필요`로 표기 |
| CR-04 | `frontend/` active surface vs `mobile/` current implementation | 문서 노후화 | 구 설계서는 `frontend/`, 현재 구현은 `mobile/` | active surface 표기를 `mobile/`로 수정 |
| CR-05 | Outfit Detail required screen vs canonical API absence | 상하위 문서 불일치 | lower mobile planning 문서는 기대, canonical API 부재 | `spec update 필요` 또는 `현재 범위 밖`으로 이동 |

---

## 구현 설계서 수정 원칙

기존 구현 설계서를 수정할 때는 아래 원칙을 따라야 한다.

1. `재구축 계획`보다 `현행 spec 정렬 문서`로 성격을 바꾼다.
2. 현재 구현 완료 범위를 "verified implemented scope"로 명시한다.
3. 구현 미완료 항목은 반드시 다음 네 종류 중 하나로 분류한다.
   - 실제 구현 및 로컬 실검증 완료
   - spec에는 정의되어 있으나 아직 미구현
   - 현재 canonical 범위 밖
   - 문서 충돌 또는 해석 필요
4. `frontend/` 기반 경로와 legacy component 목록은 현재 active path인 `mobile/` 기준으로 고친다.
5. "필수 구현"처럼 적힌 항목이라도 canonical API가 없으면 `spec update 필요`로 내려야 한다.
6. customer-center/admin/payment/review 관련 내용은 보수적으로 `범위 외` 또는 `추가 spec 필요`로 처리한다.
7. `publish`는 용어상 편의를 위한 UI 표현일 수 있으나, 설계 문서에는 `listing status transition`으로 기술한다.
8. Account Settings는 새로운 backend contract를 만들지 말고, existing user/auth scope 내부의 UI 분리 가능성으로만 기술한다.

---

## 구현 설계서 섹션별 수정 제안

아래 표는 기존 `docs/06_mobile/frontend_rebuild_plan.md`의 주요 섹션 및 대응 설계 항목을 기준으로 정리한 수정 제안이다.

| 설계서 섹션 | 분류 | 왜 문제가 되는지 | 기준 문서 | 어떻게 고쳐야 하는지 | 새로 쓰면 안 되는 내용 |
|---|---|---|---|---|---|
| 목적 (`Purpose`) | 수정 | 현재 문서는 "rebuild plan" 중심인데, 현재 `mobile`은 이미 다수 canonical flow가 구현/검증된 상태다 | `docs/MASTER_INDEX.md`, `docs/system/system_spec.md` | 문서 목적을 "legacy implementation design을 현행 spec에 정렬하기 위한 상태 기반 수정 문서"로 바꾼다 | 전체 client가 아직 mock/prototype 단계라는 표현 |
| 현재 계획 기준 (`Effective frontend surface`) | 수정 | `frontend/`를 active surface로 전제한다 | `docs/09_development/repository_structure.md`, 현행 구현 상태 | active surface를 `mobile/`로 수정하고, `frontend/` 언급은 legacy reference로 내린다 | `frontend/src`를 현재 source of truth로 단정 |
| 엔티티/데이터 모델 (`Canonical entities involved`) | 유지 | canonical entity 집합 자체는 대체로 맞다 | `docs/canonical/entity_index.md`, `docs/canonical/canonical_data_schema.md` | entity list는 유지하되, 별도 entity 확장 금지 문구를 강화한다 | customer-service, review, payment 같은 비-canonical entity 추가 |
| 요구사항/범위 (`Phase-Based Rebuild Plan`) | 수정 | 구현 완료 항목과 미구현 항목이 섞여 있고, phase ordering이 현재 상태와 맞지 않는다 | `docs/canonical/api_contract.md`, 현재 구현 보고 | phase 계획 대신 `구현 완료`, `미구현`, `범위 밖`, `충돌/해석 필요` 중심으로 재구성한다 | canonical API 없는 기능을 Phase 필수 항목으로 유지 |
| 시스템 구조/소스 경로 | 수정 | legacy `components/...`와 `frontend/...` 기준이라 현재 repo state와 맞지 않는다 | `docs/09_development/repository_structure.md` | 경로 예시는 `mobile/app`, `mobile/src/services`, `mobile/src/state` 기준으로 바꾼다 | 삭제된 prototype path를 current target path로 취급 |
| UI / 화면 그룹 (`Screen Grouping Per Phase`) | 수정 | Outfit Detail, Account Settings, Customer Service 등 서로 다른 상태의 항목을 같은 수준으로 나열한다 | `docs/06_mobile/screen_spec.md`, `docs/canonical/api_contract.md` | 각 화면을 `구현 완료`, `spec-defined but pending`, `범위 밖`, `해석 필요`로 재분류한다 | Account Settings를 별도 backend feature처럼 기술 |
| Sequence / API 흐름 (`Required Backend APIs Per Phase`) | 수정 | phase 중심 설명이 outdated이며, `Virtual try-on if reintroduced` 문구는 현 canonical baseline과 어긋난다 | `docs/canonical/api_contract.md` | phase 기준을 버리고 domain별 API matrix로 바꾼다. virtual try-on은 current canonical scope로 명시한다 | `/mannequin/generate`, `/vton`, 비공식 endpoint, body-profile field |
| Component / Process (`Keep / Rewire / Redesign Mapping`) | 수정 | old component inventory가 현재 active mobile 구조와 불일치한다 | `docs/06_mobile/app_architecture.md`, `docs/09_development/repository_structure.md` | legacy component 목록은 historical appendix로 내리고, 현재 `mobile` screen/service/state 기준으로 다시 맵핑한다 | `secondhand`를 canonical domain명처럼 유지 |
| 클래스/화면 모델 | 수정 | 일부 화면이 canonical API 부재 상태인데도 구현 대상처럼 서술된다 | `docs/canonical/api_contract.md`, `docs/canonical/canonical_data_schema.md` | mutable field, read-only field, unsupported field를 명확히 분리한다 | non-canonical request/response field 추가 |
| ERD / 데이터 관계 해석 | spec update 필요 | Outfit Detail, Review, Payment, Inquiry 등은 canonical entity/API 부재로 설계 확장이 필요하다 | `docs/canonical/entity_index.md`, `docs/canonical/canonical_data_schema.md` | 현 문서에는 canonical 관계만 남기고, 필요한 추가 관계는 spec update backlog로 분리한다 | review/payment/admin용 임의 테이블/관계 |
| Completion Criteria | 수정 | "Phase completion" 서술이 현재 진행 상태와 맞지 않고, 일부 완료/미완료가 뒤섞여 있다 | 현재 구현 보고, `docs/09_development/testing_strategy.md` | `실검증 완료 기준`, `남은 정렬 작업`, `추가 spec 필요 항목`으로 재작성한다 | 검증하지 않은 기능을 완료로 표기 |
| Deferred / Removed Features List | 수정 | 방향성은 유효하지만 일부 항목은 단순 deferred가 아니라 현 baseline 밖이다 | `docs/07_features/marketplace_feature.md`, `docs/canonical/entity_index.md` | `deferred`와 `out-of-scope`를 분리하고 legacy/customer-center/payment/review/admin를 명시적으로 `범위 외`로 재분류한다 | 범위 밖 기능을 “다음 phase 후보”처럼 표현 |
| Media direction | 수정 | media 일반 표시 기대와 owner-only access rule 충돌을 반영하지 않는다 | `docs/canonical/api_contract.md`, `docs/06_mobile/screen_spec.md` | post media는 canonical media access constraints 아래에서만 표시 가능하다고 명시한다 | 모든 post media가 공개적으로 조회 가능하다는 전제 |

---

## 우선 수정 대상 TOP 8

1. `docs/06_mobile/frontend_rebuild_plan.md`의 active surface를 `frontend/`에서 `mobile/`로 수정
2. `Phase-Based Rebuild Plan`을 현재 구현 상태 기반 분류 문서로 전환
3. `Outfit Detail / Update / Delete`를 필수 구현 항목에서 제거하고 `spec update 필요`로 이동
4. `Account Settings`를 별도 backend feature처럼 쓰지 말고 `Profile` 하위 UI 분리 가능성으로만 축소
5. `secondhand`, `MyPage`, `AccountManagement`, `CustomerService` 같은 legacy 명칭/경로를 canonical domain 명칭 또는 legacy appendix로 정리
6. `Virtual try-on if reintroduced` 문구를 제거하고, current canonical scope로 재기술
7. `customer center / inquiry / admin / payment / review` 계열을 명시적으로 `현재 canonical 범위 밖`으로 표기
8. `Post Detail media` 부분에 canonical media access restriction을 반영한 conflict note 추가

---

## 후속 액션 제안

### 문서 작업

1. `docs/06_mobile/frontend_rebuild_plan.md`를 직접 수정하기 전에 본 문서를 기준 초안으로 리뷰한다.
2. 수정 시 문서 제목을 그대로 유지할지, 아니면 `frontend_rebuild_plan`을 `mobile_spec_alignment_plan` 성격으로 바꿀지 결정한다.
3. `docs/06_mobile/frontend_alignment_status.md`도 별도 후속 정리 대상으로 잡는다.
   - 이유: `frontend/` 기준 문맥과 현재 `mobile/` 진행 상태가 완전히 일치하지 않을 수 있다.

### 구현/검증 후속

1. spec-defined but pending 항목인 `POST /closet/items/upload`, `POST /media/upload`, `POST /recommendations/{recommendation_id}/feedback`의 실제 mobile 반영 여부를 따로 결정한다.
2. `Account Settings`는 UI 분리 수준에서 필요한지 먼저 합의하고, 별도 backend contract 요구사항을 만들지 않는다.
3. Outfit Detail 계열은 구현을 진행하지 말고, 필요한 경우 먼저 canonical API spec update를 요청한다.

### governance / spec 정리

1. post media access rule과 mobile post detail expectation 충돌은 작은 spec clarification 문서 또는 conflict register 업데이트 대상으로 다룬다.
2. legacy customer-center/admin/payment/review 범위는 "구 설계서 legacy residue"로 명시하고, 향후 문서에서 재사용되지 않도록 한다.

---

## 정리

현재 `docs/06_mobile/frontend_rebuild_plan.md`는 현행 baseline에서는 "재구축 실행 계획"이라기보다 "legacy mobile/frontend 설계 초안"에 가깝다.

현행 `v1-spec-freeze` 기준에서는 다음 원칙으로 정렬되어야 한다.

- 현재 구현/실검증 완료 범위를 먼저 반영
- spec-defined but pending 항목을 별도 관리
- canonical API 부재 항목은 구현 목표에서 제외
- customer-center/admin/payment/review 등 legacy 범위는 명시적으로 out-of-scope 처리
- 충돌 항목은 구현 실수로 취급하지 않고 문서 충돌/해석 필요로 등록

이 문서는 기존 구현 설계서를 수정하는 기준 문서로 바로 사용할 수 있어야 하며, 문서화되지 않은 시스템 동작을 새로 만들어내지 않는 것을 최우선 원칙으로 한다.
