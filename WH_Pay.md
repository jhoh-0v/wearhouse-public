# WH Pay 개요 및 운영 문서

## 1. 목적과 범위

WH Pay는 WearHouse의 내부 가상 지갑 기반 결제 체계다. 본 문서는 마켓플레이스 구매 경험에서 WH Pay가 어떻게 동작하는지, 어떤 데이터를 사용하고, 어떤 API와 보안 규칙을 따르는지, 모바일에서 어떻게 연동되는지 전체를 정리한다.

WH Pay Core v1의 범위는 다음과 같다.

- 구매자의 내부 가상 잔액 기반 결제
- 마켓플레이스 상품 구매를 위한 주문 생성 및 검증
- 구매자의 결제 PIN 설정 및 갱신
- 구매자의 가상 잔액 충전
- `pending` 주문의 안전한 취소
- 결제 완료 후 마켓플레이스 상태 갱신

WH Pay Core v1은 외부 PG SDK 또는 외부 결제 위젯을 직접 사용하지 않는다. 결제 검증과 주문 완료는 서버가 소유하는 내부 흐름으로 처리된다.

---

## 2. 설계 원칙

### 2.1 백엔드 권한

- 결제 상태 변경, 잔액 차감, `PaymentTransaction` 생성, `Order` 상태 변경, `MarketplaceItem.status` 변경은 백엔드가 최종 권한을 가진다.
- 모바일은 결제 UI와 사용자 입력을 담당할 뿐, 비즈니스 규칙을 직접 구현하지 않는다.
- 서버가 검증하지 않은 결제 성공은 구매 완료로 인정되지 않는다.

### 2.2 내부 가상 지갑

- 구매자의 `User.virtual_balance` 는 WH Pay의 핵심 잔액 데이터다.
- 결제 성공 시 백엔드는 잔액을 차감하고 `PaymentTransaction` 을 기록한다.
- 충전은 `POST /payment/recharge` 를 통해 수행되며, 응답에는 갱신된 `virtual_balance` 가 포함된다.

### 2.3 결제 검증 흐름

- 주문 생성 (`POST /payment/orders`) 은 `pending` 상태의 주문을 만든다.
- 결제 검증 (`POST /payment/verify`) 은 PIN, 잔액, `merchant_uid`, 주문 상태를 검증한 뒤에만 완료한다.
- 모바일은 결제 요청을 보여주고 PIN을 입력받는 역할만 수행한다.

### 2.4 최소 정보 노출

- 결제 요청에는 카드 번호, 카드 인증정보, 기타 민감한 결제 수단 정보가 포함되지 않는다.
- 모바일은 PIN 입력과 주문 진행 상태만 다룬다.
- 서버는 민감한 결제 데이터와 PIN 원문을 응답하거나 로그로 노출하지 않는다.

---

## 3. 서비스 및 소유 엔티티

### 3.1 Payment Service

Payment Service는 WH Pay의 소유 서비스다.

#### 소유 엔티티

- `Order`
- `PaymentTransaction`

#### 책임

- 활성 마켓플레이스 상품에 대한 WH Pay 주문 생성
- 서버 소유 `merchant_uid` 생성
- 클라이언트가 결제 흐름을 진행할 수 있도록 `payment_session` 제공
- 외부 결제 결과 검증 전후의 상태 관리
- 검증된 결제 완료 후 `PaymentTransaction` 기록
- 주문 상태 갱신 (`pending` → `paid`, `pending` → `cancelled`, `pending` → `failed`)
- 검증된 결제 완료 후 Marketplace Service와 연계하여 상품을 `sold` 로 전환
- 결제 금액 위조 방지 및 민감 정보 보호

### 3.2 User Service

User Service는 다음 엔티티를 소유한다.

- `User`

#### WH Pay와의 연관

- `User.virtual_balance` 는 구매자의 가상 잔액 원천이다.
- `User.payment_pin` 은 구매자의 WH Pay PIN 해시를 저장하는 내부 전용 필드다.
- 모바일은 PIN 원문을 저장하거나 노출하지 않는다.

### 3.3 Marketplace Service

Marketplace Service는 다음 엔티티를 소유한다.

- `MarketplaceItem`

#### WH Pay와의 연관

- 결제 검증 성공 후 Marketplace Service와 연계하여 상품 상태를 `sold` 로 전환한다.
- Marketplace Service는 결제 서비스의 직접적인 검증 및 결제 기록 생성에 관여하지 않는다.

### 3.4 서비스 경계 규칙

- Payment Service는 `MarketplaceItem` 을 참조할 수 있지만, 별도의 문서화된 검증 완료 흐름을 거치지 않고는 직접 `MarketplaceItem.status` 를 변경할 수 없다.
- Payment Service는 카드 번호, 카드 인증정보, 비밀번호, 비밀번호 해시, PIN 원문을 저장하거나 반환하지 않는다.
- AI는 주문 생성, 결제 검증, 결제 상태 변경, `merchant_uid` 생성, PIN 검증에 관여할 수 없다.

---

## 4. 핵심 데이터 구조

### 4.1 User

`User` 는 WH Pay의 잔액과 PIN 정책을 포함하는 핵심 사용자 엔티티다.

#### 필드

- `id`: UUID
- `email`: string
- `username`: string
- `password_hash`: string
- `display_name`: string
- `profile_image_url`: string | null
- `gender`: enum
- `age_group`: enum
- `height_cm`: integer | null
- `weight_kg`: integer | null
- `virtual_balance`: decimal
- `payment_pin`: string
- `created_at`: timestamp
- `updated_at`: timestamp

#### 규칙

- `virtual_balance` 는 내부 가상 지갑 잔액이다.
- `payment_pin` 은 User Service가 소유하는 내부 전용 필드다.
- `password_hash` 와 `payment_pin` 는 외부 API 요청/응답에 노출되지 않는다.
- plaintext PIN과 plaintext password는 저장되지 않는다.

### 4.2 Order

`Order` 는 마켓플레이스 상품 구매 요청을 나타내는 엔티티다.

#### 필드

- `id`: UUID
- `item_id`: UUID
- `buyer_id`: UUID
- `seller_id`: UUID
- `total_amount`: decimal
- `status`: enum
- `created_at`: timestamp
- `updated_at`: timestamp

#### Order 상태 enum

- `pending`
- `paid`
- `cancelled`
- `failed`

#### 의미

- `pending`: 주문이 생성되었고, 결제 검증 대기 중
- `paid`: 서버가 검증을 완료하여 결제가 확정됨
- `cancelled`: 사용자의 취소 또는 안전한 실패 정리로 주문이 종료됨
- `failed`: 결제 검증 실패 또는 비정상 종료 상태

### 4.3 PaymentTransaction

`PaymentTransaction` 은 주문과 1:N 관계를 가지는 거래 기록이다.

#### 필드

- `id`: UUID
- `order_id`: UUID
- `imp_uid`: string
- `merchant_uid`: string
- `pg_provider`: string
- `amount`: decimal
- `status`: enum
- `created_at`: timestamp

#### PaymentTransaction 상태 enum

- `success`
- `failed`
- `refunded`

#### 의미

- `success`: 백엔드 검증을 통과한 성공 거래
- `failed`: 결제 실패 기록
- `refunded`: 환불/반려와 같은 후속 상태가 확장될 때 사용

### 4.4 MarketplaceItem

WH Pay는 `MarketplaceItem` 을 참조하여 구매 대상 상품을 식별한다.

#### 주요 필드

- `id`: UUID
- `seller_user_id`: UUID
- `title`: string
- `description`: string | null
- `price`: decimal
- `condition`: enum
- `status`: enum
- `created_at`: timestamp
- `updated_at`: timestamp

#### MarketplaceItem 상태 enum

- `draft`
- `active`
- `reserved`
- `sold`
- `removed`

#### WH Pay와의 관계

- `POST /payment/orders` 는 `status = active` 인 상품만 허용한다.
- 결제 검증 성공 후 `MarketplaceItem.status` 는 `sold` 로 변경된다.
- 주문 생성 시점에는 상품이 `sold` 로 바뀌지 않는다.
- 취소 또는 실패 시 `MarketplaceItem` 은 `sold` 로 변경되지 않는다.

---

## 5. API 계약

### 5.1 POST /payment/orders

#### 목적

활성화된 마켓플레이스 상품에 대해 WH Pay 주문을 생성한다.

#### 인증

필수

#### 요청

```json
{
  "item_id": "UUID",
  "pg_provider": "whpay"
}
```

#### 요청 규칙

- `item_id` 는 필수다.
- `item_id` 는 존재하는 `MarketplaceItem` 를 참조해야 한다.
- 대상 상품의 `status` 는 `active` 여야 한다.
- 인증된 사용자는 `buyer_id` 가 된다.
- 상품의 `seller_user_id` 가 `seller_id` 가 된다.
- 구매자와 판매자는 같을 수 없다.
- `pg_provider` 는 필수이며 `whpay` 여야 한다.
- 카드 정보나 기타 결제 수단 정보와 같은 미문서화 필드는 허용되지 않는다.

#### 처리 규칙

- Payment Service 는 결제 가능한 `Order` 를 생성한다.
- `Order.status` 는 `pending` 이다.
- `Order.total_amount` 는 현재 `MarketplaceItem.price` 와 동일해야 한다.
- 서버는 `merchant_uid` 를 생성한다.
- 주문 생성 시 `PaymentTransaction` 은 생성되지 않는다.
- 주문 생성 시 상품은 `sold` 로 전환되지 않는다.

#### 응답

```json
{
  "data": {
    "order": {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "pending",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z"
    },
    "payment_session": {
      "merchant_uid": "string",
      "pg_provider": "whpay",
      "amount": 50000,
      "currency": "KRW",
      "item_name": "Marketplace listing title"
    }
  }
}
```

#### 응답 규칙

- `order` 는 canonical `Order` 스키마를 만족해야 한다.
- `payment_session` 은 클라이언트 결제 흐름을 위한 transport-only 데이터다.
- 민감한 결제 인증정보는 응답에 포함되지 않는다.

### 5.2 POST /payment/verify

#### 목적

PIN과 내부 가상 잔액을 검증하고 주문을 완료한다.

#### 인증

필수

#### 요청

```json
{
  "order_id": "UUID",
  "imp_uid": "string",
  "merchant_uid": "string",
  "pg_provider": "whpay",
  "payment_pin": "123456"
}
```

#### 요청 규칙

- `order_id`, `imp_uid`, `merchant_uid`, `pg_provider`, `payment_pin` 은 필수다.
- `order_id` 는 존재하는 `Order` 를 참조해야 한다.
- 인증된 사용자는 `Order.buyer_id` 여야 한다.
- `Order.status` 는 `pending` 이어야 한다.
- `pg_provider` 는 `whpay` 여야 한다.
- `payment_pin` 은 정확히 6자리 숫자 문자열이어야 한다.
- `payment_pin` 은 구매자의 저장된 PIN과 일치해야 한다.
- raw provider payload 또는 결제 수단 인증정보는 허용되지 않는다.

#### 처리 규칙

- Payment Service 는 구매자의 `User.virtual_balance` 를 검사한다.
- `merchant_uid` 는 서버가 생성한 값과 일치해야 한다.
- 검증 성공 시 다음이 수행된다.
  1. 구매자의 잔액에서 주문 금액만큼 차감
  2. `PaymentTransaction` 생성 (`status = success`)
  3. `Order.status` 를 `paid` 로 변경
  4. Marketplace Service 와 연계하여 `MarketplaceItem.status` 를 `sold` 로 변경
- 잔액 부족 시 `PAYMENT_INSUFFICIENT_FUNDS` 를 반환한다.
- PIN 불일치 시 `PAYMENT_PIN_INVALID` 를 반환한다.
- 요청 형식 오류, 주문 불일치, `merchant_uid` 불일치 등은 `PAYMENT_VERIFICATION_FAILED` 를 반환한다.

#### 응답

```json
{
  "data": {
    "order": {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "paid",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:32:00Z"
    },
    "payment_transaction": {
      "id": "UUID",
      "order_id": "UUID",
      "imp_uid": "string",
      "merchant_uid": "string",
      "pg_provider": "whpay",
      "amount": 50000,
      "status": "success",
      "created_at": "2025-01-15T10:32:00Z"
    }
  }
}
```

#### 응답 규칙

- `order` 는 canonical `Order` 스키마를 만족해야 한다.
- `payment_transaction` 는 canonical `PaymentTransaction` 스키마를 만족해야 한다.
- 민감한 provider 데이터는 응답에 포함되지 않는다.

### 5.3 POST /payment/recharge

#### 목적

구매자의 WH Pay 잔액을 충전한다.

#### 인증

필수

#### 요청

```json
{
  "amount": 50000
}
```

#### 요청 규칙

- `amount` 는 필수다.
- `amount` 는 양수 decimal 값이어야 한다.
- 인증된 사용자는 자신의 잔액만 충전할 수 있다.

#### 처리 규칙

- Payment Service 는 `User.virtual_balance` 에 요청 금액을 더한다.
- 응답에는 갱신된 `virtual_balance` 가 포함된다.

#### 응답

```json
{
  "data": {
    "virtual_balance": 100000
  }
}
```

#### 응답 규칙

- 응답은 갱신된 `virtual_balance` 를 포함해야 한다.
- 민감한 결제 인증정보는 응답에 포함되지 않는다.

### 5.4 POST /payment/cancel

#### 목적

사용자 취소 또는 안전한 실패 처리 이후 `pending` 주문을 취소한다.

#### 인증

필수

#### 요청

```json
{
  "order_id": "UUID",
  "reason": "user_closed_pin_sheet"
}
```

#### 요청 규칙

- `order_id` 는 필수다.
- `order_id` 는 존재하는 `Order` 를 참조해야 한다.
- 인증된 사용자는 `Order.buyer_id` 여야 한다.
- `status = pending` 인 주문만 취소 가능하다.
- `reason` 는 optional이며 transport-only 정보다.

#### 처리 규칙

- Payment Service 는 `Order.status` 를 `cancelled` 로 변경한다.
- 취소는 `MarketplaceItem.status` 를 변경하지 않는다.
- 이미 `paid`, `failed`, `cancelled` 인 주문에 대한 취소는 `INVALID_PAYMENT_STATUS` 로 처리한다.

#### 응답

```json
{
  "data": {
    "order": {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "cancelled",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:31:00Z"
    }
  }
}
```

### 5.5 POST /users/me/payment-pin

#### 목적

사용자의 WH Pay PIN을 설정하거나 갱신한다.

#### 인증

필수

#### 요청

```json
{
  "payment_pin": "123456"
}
```

#### 요청 규칙

- `payment_pin` 은 필수다.
- `payment_pin` 은 정확히 6자리 숫자 문자열이어야 한다.
- 잘못된 형식은 `INVALID_REQUEST` 를 반환한다.

#### 처리 규칙

- 서버는 PIN 원문을 평문으로 저장하지 않는다.
- 서버는 안전한 해시 알고리즘으로 PIN을 해싱한 뒤 `User.payment_pin` 에 저장한다.
- PIN 원문은 로그, 응답, 네트워크 응답에 포함되지 않는다.
- 사용자 `updated_at` 이 갱신된다.

#### 응답

```json
{
  "data": {
    "id": "UUID",
    "email": "user@example.com",
    "username": "string",
    "display_name": "string",
    "profile_image_url": "/media/local/550e8400-e29b-41d4-a716-446655440000.jpg",
    "gender": "male",
    "age_group": "twenties",
    "height_cm": 175,
    "weight_kg": 70,
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z"
  }
}
```

#### 응답 규칙

- 응답은 canonical `User` 스키마를 만족해야 한다.
- PIN 원문 또는 PIN 관련 민감정보는 응답에 포함되지 않는다.

---

## 6. UX 흐름 요약

### 6.1 잔액 충전

1. 사용자가 프로필 화면에서 `충전하기` 를 탭한다.
2. 모바일은 `POST /payment/recharge` 를 호출한다.
3. 서버는 `virtual_balance` 를 갱신하고 응답으로 반환한다.
4. 모바일은 잔액 카드와 안내 메시지를 갱신한다.

### 6.2 PIN 설정

1. 사용자가 프로필 화면에서 `PIN 설정` 을 탭한다.
2. 모바일은 PIN 입력 시트를 연다.
3. 사용자는 6자리 PIN을 1차 입력하고 재확인 입력한다.
4. 입력이 일치하면 `POST /users/me/payment-pin` 를 호출한다.
5. 서버가 해싱 후 저장하고 성공 메시지를 표시한다.

### 6.3 구매 흐름

1. 사용자가 판매 중인 상품 상세 화면에서 WH Pay 구매를 선택한다.
2. 모바일은 `POST /payment/orders` 를 호출한다.
3. 서버는 `pending` 주문과 `payment_session` 을 반환한다.
4. 모바일은 PIN 입력 UI를 띄운다.
5. 사용자가 6자리 PIN을 입력하면 `POST /payment/verify` 를 호출한다.
6. 서버는 PIN, 잔액, `merchant_uid`, 주문 상태를 검증한다.
7. 검증 성공 시 `Order` 는 `paid` 로 변경되고 `PaymentTransaction` 이 생성된다.
8. Marketplace Service 와 연계하여 `MarketplaceItem.status` 가 `sold` 로 변한다.
9. 모바일은 결제 완료 안내를 표시한다.
10. 검증 실패 또는 사용자 취소 시 안전한 오류/취소 흐름으로 전환된다.

### 6.4 사용자 취소

1. 결제 PIN 입력 화면이 닫히면 모바일은 해당 주문이 `pending` 인지 확인한다.
2. `pending` 주문이면 `POST /payment/cancel` 를 시도해 정리한다.
3. 이미 `paid` 또는 이미 종료된 주문은 취소 요청 대상이 아니다.

---

## 7. 예외 및 에러 처리

### 7.1 대표 에러 코드

- `ORDER_NOT_FOUND`
- `PAYMENT_VERIFICATION_FAILED`
- `PAYMENT_INSUFFICIENT_FUNDS`
- `PAYMENT_PIN_INVALID`
- `PAYMENT_PIN_REQUIRED`
- `PAYMENT_ITEM_ALREADY_SOLD`
- `PG_COMMUNICATION_ERROR`
- `INVALID_PAYMENT_STATUS`

### 7.2 오류 처리 원칙

- `PAYMENT_PIN_INVALID` 가 반환되면 PIN 입력을 다시 받는다.
- `PAYMENT_INSUFFICIENT_FUNDS` 가 반환되면 사용자는 프로필에서 충전 후 다시 시도해야 한다.
- `PAYMENT_VERIFICATION_FAILED` 가 반환되면 주문은 완료되지 않으며 재시도 안내를 제공해야 한다.
- `PAYMENT_ITEM_ALREADY_SOLD` 가 반환되면 이미 판매가 끝난 상품으로 판단하고 구매를 중단한다.
- `INVALID_PAYMENT_STATUS` 가 반환되면 주문 상태를 재확인하고 더 이상 같은 상태 변경을 시도하지 않는다.
- `PG_COMMUNICATION_ERROR` 는 외부 결제 게이트웨이 통신 이슈를 의미하지만, WH Pay Core v1 에서는 외부 SDK 직접 연동을 사용하지 않는다.

### 7.3 실패 시 상태 보존

- PIN 오류, 잔액 부족, 검증 실패 시 `Order` 는 `paid` 로 전환되지 않는다.
- Marketplace 상품은 `sold` 로 전환되지 않는다.
- `pending` 주문은 필요한 경우에만 `cancelled` 로 정리된다.

---

## 8. 보안 및 운영 고려사항

### 8.1 보안 원칙

- 결제 PIN은 서버에 저장되며 모바일은 저장된 PIN을 직접 다루지 않는다.
- PIN 원문은 로그에 남기지 않는다.
- 카드 정보, 결제 수단 인증정보, raw provider payload는 저장하지 않는다.
- 모바일은 내부 결제 흐름에 필요한 UI와 사용자 입력만 담당한다.
- `User.virtual_balance` 는 서버가 소유하고 갱신한다.

### 8.2 로그 및 모니터링

- 로그에는 민감한 결제 정보, PIN 원문, 카드 정보, 인증정보가 포함되지 않아야 한다.
- 주문 생성, 검증, 취소, 충전 이벤트는 감사 가능하도록 기록하되 민감 정보는 마스킹한다.
- 결제 실패/취소/잔액 부족 등은 운영 관점에서 추적 가능해야 한다.

### 8.3 운영 가이드

- WH Pay 변경 시 다음을 반드시 확인한다.
  1. `User.virtual_balance` 와 `payment_pin` 정책이 문서와 일치하는가
  2. `POST /payment/orders`, `/payment/verify`, `/payment/recharge`, `/payment/cancel`, `/users/me/payment-pin` 의 요청/응답 형식이 유지되는가
  3. 성공 결제 시 `Order.status = paid`, `PaymentTransaction.status = success`, `MarketplaceItem.status = sold` 가 보장되는가
  4. 모바일이 백엔드 규칙을 우회하지 않는가
  5. 실패 시 사용자에게 안전한 안내가 제공되는가

---

## 9. 현재 모바일 구현과의 연결점

현재 모바일 앱은 WH Pay를 아래 위치에서 연동한다.

### 9.1 프로필 화면

프로필 화면은 다음 기능을 담당한다.

- 현재 `virtual_balance` 표시
- `POST /payment/recharge` 호출을 통한 충전
- `POST /users/me/payment-pin` 호출을 통한 PIN 설정/갱신
- WH Pay 보호 안내와 UX 안내 배너 표시

현재 모바일 구현은 다음 흐름을 사용한다.

1. `getAuthenticatedUser` 로 최신 프로필과 잔액을 조회한다.
2. `rechargeWallet` 로 50,000원을 충전한다.
3. `setPaymentPin` 으로 PIN을 저장한다.
4. 충전 완료 또는 PIN 설정 완료 메시지를 화면에 표시한다.

### 9.2 마켓플레이스 상세 화면

마켓플레이스 상세 화면은 구매 흐름을 담당한다.

- `POST /payment/orders` 로 주문을 생성한다.
- 서버에서 돌아온 `payment_session` 을 기반으로 PIN 입력 UI를 표시한다.
- `POST /payment/verify` 로 결제를 검증한다.
- `pending` 주문이면 `POST /payment/cancel` 로 정리할 수 있다.

현재 모바일 구현은 다음 함수를 통해 이 흐름을 구현한다.

- `createPaymentOrder`
- `verifyPayment`
- `cancelPayment`
- `PinPadBottomSheet`

### 9.3 공통 UI 원칙

- WH Pay 관련 화면은 카드형 레이아웃과 공통 UI 컴포넌트를 사용해 일관된 시각 언어를 유지한다.
- 안내 배너, 버튼, 섹션 헤더, 카드형 컨테이너를 사용해 결제 흐름을 명확하게 전달한다.
- 모바일은 비즈니스 규칙을 화면에 넣지 않고, 백엔드 응답을 표현하는 역할에 집중한다.

---

## 10. 현재 구현과 문서 기준의 정합성

WH Pay 문서는 다음 기준을 충족해야 한다.

- 백엔드가 소유한 결제 흐름과 모바일 표현 계층의 책임 분리를 유지한다.
- `User.virtual_balance`, `Order`, `PaymentTransaction`, `MarketplaceItem` 의 상태 전환 규칙을 문서화한다.
- API 계약과 에러 코드가 변경될 때 WH Pay 문서도 함께 갱신한다.
- 카드/핀/잔액/주문 관련 민감정보가 문서에 직접 노출되지 않도록 한다.

---

## 11. WH Pay 요약 체크리스트

WH Pay 관련 변경 시 다음을 반드시 점검한다.

- [ ] `User.virtual_balance` 와 `payment_pin` 정책이 유지되는가
- [ ] `POST /payment/orders`, `/payment/verify`, `/payment/recharge`, `/payment/cancel`, `/users/me/payment-pin` 의 요청/응답이 문서와 일치하는가
- [ ] 성공 결제 시 `Order.status = paid`, `PaymentTransaction.status = success`, `MarketplaceItem.status = sold` 가 보장되는가
- [ ] 주문 생성 시 `PaymentTransaction` 이 생성되지 않는가
- [ ] 취소 시 `MarketplaceItem` 이 `sold` 로 바뀌지 않는가
- [ ] 모바일이 백엔드 검증 결과를 우회하지 않는가
- [ ] PIN, 카드 정보, 인증정보가 로그/응답/문서에 노출되지 않는가

---

## 12. 참고 문서

WH Pay 문서의 기준은 다음 문서들이다.

- `docs/canonical/api_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_error_codes.md`
- `docs/07_features/marketplace_feature.md`
- `mobile/src/services/api.ts`
- `mobile/src/services/types.ts`
