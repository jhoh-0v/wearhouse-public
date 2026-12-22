# Recommendation and Virtual Try-On Presentation Notes

## Purpose

이 문서는 추천/가상피팅 담당자가 캡스톤 발표나 기술 리뷰에서 설명할 핵심 내용을 정리한다.

이 문서는 development-layer 발표 보조 문서다.
새 구현 또는 스펙을 승인하지 않는다.

## One-Minute Summary

WearHouse 추천/가상피팅 파트는 사용자의 실제 옷장과 active marketplace listing만 사용한다.
AI는 추천이나 이미지를 생성할 수 있지만, 새 옷이나 새 엔티티를 직접 만들 수 없다.
모든 AI output은 backend validation을 거치며, 저장되는 결과는 canonical `Recommendation`, `RecommendationFeedback`, `MediaAsset`뿐이다.

핵심 차별점:

- 상황과 날씨를 반영한 옷장 기반 추천
- 선호 스타일 cold-start prior
- 제외할 옷을 반영하는 사용자 제어
- 좋아요/싫어요/보통 피드백
- 로컬 ML 가중치와 compatibility scoring
- 추천 결과와 중고장터 상품의 가상피팅
- 체형 기반 transient mannequin preset
- 품질과 비용을 측정하는 offline evaluator

## Architecture

```mermaid
flowchart LR
  Mobile["Mobile Client"] --> Backend["Backend API"]
  Backend --> UserSvc["User Service"]
  Backend --> ClosetSvc["Closet Service"]
  Backend --> RecSvc["Recommendation Service"]
  Backend --> MarketSvc["Marketplace Service"]
  Backend --> MediaSvc["Media Service"]
  Backend --> Weather["Weather Providers"]
  Backend --> OpenAI["OpenAI Provider"]

  ClosetSvc --> Clothing["ClothingItem"]
  RecSvc --> Recommendation["Recommendation"]
  RecSvc --> Feedback["RecommendationFeedback"]
  MarketSvc --> Listing["MarketplaceItem"]
  MediaSvc --> Media["MediaAsset"]

  OpenAI --> Backend
  Weather --> Backend
```

Important:

- Mobile calls backend only.
- Backend calls external providers.
- AI output is never persisted directly.
- Media Service owns generated preview media.

## Recommendation Flow

```mermaid
sequenceDiagram
  participant M as Mobile
  participant B as Backend
  participant W as Weather API
  participant C as Closet Service
  participant R as Recommendation Service
  participant AI as OpenAI/Ranking

  M->>B: GET /weather/current or /weather/locations
  B->>W: Resolve transient weather context
  W-->>B: weather_condition, temperature_celsius
  B-->>M: Weather context
  M->>B: POST /recommendations/generate
  B->>C: Load authenticated user's closet
  B->>R: Build candidate set
  R->>AI: Generate/rank outfit candidates
  AI-->>R: Candidate item IDs
  R->>R: Validate ownership, count, skeleton, excluded IDs
  R-->>B: Canonical Recommendation
  B-->>M: Recommendation response
```

## Virtual Try-On Flow

```mermaid
sequenceDiagram
  participant M as Mobile
  participant B as Backend
  participant C as Closet Service
  participant MK as Marketplace Service
  participant U as User Service
  participant AI as OpenAI Image Provider
  participant MS as Media Service

  M->>B: POST /virtual-tryon/previews
  B->>C: Validate direct clothing_item_ids
  B->>MK: Resolve active marketplace_item_id when provided
  B->>U: Load gender, height_cm, weight_kg
  B->>B: Select transient mannequin preset
  B->>AI: Generate preview image
  AI-->>B: Generated image
  B->>MS: Store generated preview
  MS-->>B: MediaAsset
  B-->>M: Canonical MediaAsset
```

## ML and Quality Positioning

ML Core v1 is deliberately conservative.
It does not create new user profile fields, embedding storage, or model registry entities.

Allowed:

- local synthetic preference-learning artifact
- Polyvore-derived compatibility artifact when license constraints are respected
- style-prior overlay through existing `preferred_style`
- transient ranking score

Not allowed:

- new canonical preference profile entity
- new feedback dimensions
- learned scores in API responses
- learned scores overriding hard validation failures

Quality is tested with:

- unit tests
- recommendation scorecard fixture
- metadata robustness mutations
- configurable cost estimator

## Product Readiness Message

Capstone MVP readiness:

- core recommendation and try-on architecture is implemented
- validation and safety boundaries are documented
- offline quality and cost checks exist
- cross-team handoffs exist

Not yet production-ready:

- final UI integration is pending
- actual AWS deployment resources are pending
- clothing recognition/tagging quality is pending
- real user quality metrics are not available yet
- provider cost guardrails are documented but not yet fully enforced

## Suggested Talking Points

Use these points during Q&A:

- "AI는 옷을 새로 만들지 않고, 기존 ClothingItem ID만 추천합니다."
- "추천 결과는 backend validation을 통과해야 저장됩니다."
- "날씨 위치 정보는 추천 기록에 직접 저장하지 않고, 해석된 날씨 context만 사용합니다."
- "선호 스타일은 User schema를 바꾸지 않고 preferred_style context로만 사용합니다."
- "가상피팅 결과는 MediaAsset으로 저장되고 signed URL 정책을 따릅니다."
- "비용은 고정값이 아니라 provider 가격표와 usage 가정으로 계산되게 만들었습니다."
- "태그 오류에 대한 robustness 테스트로 추천 품질 리스크를 볼 수 있게 했습니다."

## Final Demo Claim

```text
WearHouse 추천/가상피팅은 GPT 기능을 붙인 것이 아니라,
canonical schema, backend validation, media storage, feedback learning, cost estimation을 포함한
서비스형 AI 기능으로 설계했습니다.
```

