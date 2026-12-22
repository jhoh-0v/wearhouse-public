# Codex Handoff: Frontend Recommendation and Virtual Try-On

## Purpose

이 문서는 프론트엔드 담당자가 본인 Codex 세션에 첨부해서 WearHouse 추천/가상피팅 UI 작업을 이어가기 위한 인수 문서다.

프론트엔드는 백엔드 API 계약을 그대로 소비해야 하며, AI API를 직접 호출하면 안 된다.

## Current Backend Contract

관련 API:

- `GET /weather/current`
- `GET /weather/locations`
- `POST /recommendations/generate`
- `POST /recommendations/{recommendation_id}/feedback`
- `POST /virtual-tryon/previews`
- `GET /media/{media_asset_id}`
- `GET /marketplace/items`
- `GET /marketplace/items/{marketplace_item_id}`

모든 인증 API는 `Authorization: Bearer <access_token>`이 필요하다.

## Recommendation Request

`POST /recommendations/generate`

```json
{
  "occasion": "work",
  "weather_condition": "rain",
  "temperature_celsius": 19.6,
  "preferred_style": null,
  "excluded_item_ids": ["UUID"],
  "source_outfit_id": null
}
```

프론트 UX 기준:

- `occasion`은 사용자가 선택하는 상황 값이다.
- 현재 위치 또는 선택 지역 날씨는 먼저 Weather API로 resolve한다.
- raw latitude, longitude, 장소 검색어는 recommendation generate body에 넣지 않는다.
- 제외할 옷은 사용자의 옷장 아이템 중에서 선택하고 `excluded_item_ids`로 보낸다.
- 자유 입력 선호 스타일은 현재 핵심 플로우가 아니다.

## Recommendation Feedback

`POST /recommendations/{recommendation_id}/feedback`

```json
{
  "feedback_type": "like"
}
```

허용 값:

- `like`
- `dislike`
- `neutral`

백엔드는 같은 사용자와 추천에 대해 피드백을 idempotent하게 갱신한다.

## Virtual Try-On Request

`POST /virtual-tryon/previews`

내 옷장 아이템 직접 선택:

```json
{
  "clothing_item_ids": ["UUID", "UUID"],
  "source_outfit_id": null
}
```

중고장터 active listing 아이템:

```json
{
  "marketplace_item_id": "UUID"
}
```

내 옷장 아이템과 중고장터 아이템 조합:

```json
{
  "clothing_item_ids": ["UUID"],
  "marketplace_item_id": "UUID",
  "source_outfit_id": null
}
```

요청 규칙:

- `clothing_item_ids`는 `marketplace_item_id`가 있을 때 생략 가능하다.
- 직접 전달하는 `clothing_item_ids`는 인증 사용자의 옷장 아이템이어야 한다.
- `marketplace_item_id`는 존재하고 `active` 상태여야 한다.
- 직접 아이템과 marketplace-derived 아이템을 합쳐 1개 이상이어야 하며 중복이 없어야 한다.
- 중복 아이템이 생기면 `INVALID_REQUEST`가 반환된다.
- 성공 응답은 canonical `MediaAsset`이다.
- 생성된 `MediaAsset.owner_user_id`는 요청자다.

## Frontend Flow Guidance

추천 결과에서 가상피팅 진입:

- 추천 응답의 `recommended_item_ids`를 `/virtual-fitting?itemIds=<comma-separated ids>` 형태로 넘긴다.
- 기존 화면은 `clothing_item_ids` 요청을 이미 지원한다.

중고장터 상세에서 가상피팅 진입:

- listing detail 화면에서 active listing일 때 가상피팅 버튼을 노출한다.
- `/virtual-fitting?marketplaceItemId=<marketplace_item_id>` 또는 동등한 라우팅 상태를 사용한다.
- 생성 요청 body에는 `{ "marketplace_item_id": marketplaceItemId }`를 넣는다.

직접 선택 화면:

- 한 번에 1개 이상 선택 가능하게 하며 중복 선택만 막는다.
- marketplace item과 closet item을 섞는 UI를 만들 경우 최종 목록도 중복 없이 유지한다.

## Current Mobile Type Update

`mobile/src/services/types.ts`의 `VirtualTryOnPreviewRequest`는 다음 계약을 반영한다.

```ts
export type VirtualTryOnPreviewRequest = {
  clothing_item_ids?: string[] | null;
  marketplace_item_id?: string | null;
  source_outfit_id?: string | null;
};
```

## Error Handling

중요 에러:

- `INVALID_REQUEST`: 요청 body가 비었거나 개수/중복 규칙 위반
- `CLOTHING_ITEM_NOT_FOUND`: 직접 선택한 옷장 아이템이 없음
- `CLOTHING_ITEM_ACCESS_DENIED`: 직접 선택한 옷장 아이템을 사용자가 소유하지 않음
- `MARKETPLACE_ITEM_NOT_FOUND`: listing 없음
- `MARKETPLACE_ITEM_NOT_ACTIVE`: listing이 active가 아님
- `MEDIA_PROCESSING_FAILED`: AI 렌더링 또는 결과 검증 실패
- `SERVICE_UNAVAILABLE`: 외부 AI provider 사용 불가

프론트는 `error.code`를 기준으로 사용자 메시지를 매핑한다.

## UX Copy Guidance

한국어 UI 문구 예시:

- 추천 생성: `오늘 입을 코디 추천받기`
- 제외 옷 선택: `이번 추천에서 제외할 옷`
- 중고장터 피팅: `이 상품으로 가상 피팅`
- inactive listing: `현재 판매 중인 상품만 가상 피팅할 수 있어요.`
- 생성 실패: `미리보기를 생성하지 못했습니다. 잠시 후 다시 시도해 주세요.`

## Validation Already Run

다음 검증이 통과된 상태다.

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat --no-daemon test

cd C:\WearHouse-Project\mobile
npm run lint
```

## Codex Start Prompt

프론트 담당 Codex에 다음처럼 시작시키면 된다.

```text
WearHouse 프론트 작업을 이어간다. 첨부한 handoff 문서를 기준으로 recommendation/virtual try-on UI를 구현한다.
모바일은 backend API만 호출해야 하며 AI provider를 직접 호출하면 안 된다.
우선 marketplace detail에서 active listing의 `marketplace_item_id`를 `POST /virtual-tryon/previews`로 보내는 UI 흐름을 연결하라.
기존 UI 컨셉과 한글 문구를 유지하고, 변경 후 `npm run lint`를 실행하라.
```
