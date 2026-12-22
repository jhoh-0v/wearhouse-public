# Codex Handoff: AI and Backend Recommendation / Virtual Try-On

## Purpose

이 문서는 AI/백엔드 담당자가 본인 Codex 세션에 첨부해서 WearHouse 코디 추천, preference feedback, virtual try-on 구현을 이어가기 위한 인수 문서다.

현재 MVP 기준 핵심 구현은 완료되어 있으며, 다음 작업은 고도화와 운영 안정화다.

## Implemented Scope

추천:

- GPT 기반 recommendation provider
- local fallback recommendation provider
- recent feedback 기반 candidate ranking signal
- deterministic compatibility scorer
- generated recommendation backend validation
- occasion alias handling for values such as `trip`, `exercise`, `daily`, `데이트`, `면접`

가상피팅:

- GPT image generation provider
- local/mock provider
- authenticated user profile 기반 mannequin preset selection
- mannequin image root runtime config
- recommendation result based try-on
- direct closet item try-on
- active marketplace listing try-on

날씨:

- Weather Context API
- KMA domestic weather path
- global provider path through OpenWeather when configured

## Main Backend Files

Recommendation:

- `backend/src/modules/recommendation/service/RecommendationService.java`
- `backend/src/modules/recommendation/service/RecommendationCandidateRanker.java`
- `backend/src/modules/recommendation/service/RecommendationOutfitCompatibilityScorer.java`
- `backend/src/modules/recommendation/service/OpenAIRecommendationAiClient.java`
- `backend/src/modules/recommendation/service/LocalRecommendationAiClient.java`
- `backend/src/modules/recommendation/validator/RecommendationRequestValidator.java`

Virtual try-on:

- `backend/src/modules/virtualtryon/service/VirtualTryOnService.java`
- `backend/src/modules/virtualtryon/service/MannequinPresetSelector.java`
- `backend/src/modules/virtualtryon/service/OpenAIVirtualTryOnGenerationClient.java`
- `backend/src/modules/virtualtryon/validator/VirtualTryOnRequestValidator.java`
- `backend/src/modules/virtualtryon/dto/CreatePreviewRequest.java`

Cross-reference validation:

- `backend/src/modules/reference/service/ReferenceValidationService.java`
- `backend/src/modules/reference/entity/MarketplaceItemReferenceEntity.java`

Weather:

- `backend/src/modules/weather/service/WeatherService.java`
- `backend/src/modules/weather/controller/WeatherController.java`

## Compatibility Rules

Recommendation Core v1 accepts only valid outfit skeletons:

- `top + bottom`
- `dress`
- optional support categories: `outerwear`, `shoes`, `bag`, `accessory`

Invalid examples:

- shoes + bag only
- top + top
- bottom + bottom
- duplicate item IDs

Compatibility scoring is transient.
Do not persist compatibility scores unless canonical schema is updated.

## Preference Learning Current State

Current behavior:

- `RecommendationFeedback` supports `like`, `dislike`, `neutral`
- feedback is idempotent per user and recommendation
- recent feedback is converted into transient `RecommendationPreferenceSignal`
- ranking promotes items similar to liked recommendations and demotes items similar to disliked recommendations

Current limitation:

- no extra feedback dimensions exist
- do not add fields such as situation-fit, coordination-quality, or personal-style-score without canonical schema changes

## Virtual Try-On Marketplace Contract

`POST /virtual-tryon/previews` now accepts:

```json
{
  "marketplace_item_id": "UUID"
}
```

Rules:

- listing must exist
- listing status must be `active`
- backend derives `ClothingItem` from `MarketplaceItem.clothing_item_id`
- derived ClothingItem may belong to another user
- generated `MediaAsset` belongs to the requester
- listing, seller clothing item, and marketplace state are not modified

## Remaining Backend / AI Work

Good next tasks:

- add fallback recommendation generation when GPT returns incompatible output
- define offline ML training dataset format
- add synthetic labels for good and bad outfit combinations
- evaluate Polyvore-like compatibility data or similar public datasets
- add provider usage metrics and latency logging
- improve prompt regression tests with more Korean occasion examples

Do not start real ML training until feature schema and label format are written down.

## Validation Already Run

All backend tests passed:

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat --no-daemon test
```

Mobile lint passed:

```powershell
cd C:\WearHouse-Project\mobile
npm run lint
```

The Mockito inline mock maker issue on Windows/Microsoft JDK 21 was fixed by:

```text
backend/test/resources/mockito-extensions/org.mockito.plugins.MockMaker
```

with content:

```text
mock-maker-subclass
```

## Spec Notes

Relevant docs:

- `docs/canonical/api_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/04_ai/recommendation_pipeline.md`
- `docs/04_ai/recommendation_system.md`
- `docs/04_ai/preference_learning.md`
- `docs/04_ai/virtual_tryon_system.md`
- `docs/07_features/recommendation_feature.md`
- `docs/07_features/virtual_tryon_feature.md`
- `docs/07_features/marketplace_feature.md`

The project owner approved the canonical API change for marketplace-origin virtual try-on.

## Codex Start Prompt

AI/백엔드 담당 Codex에 다음처럼 시작시키면 된다.

```text
WearHouse AI/백엔드 추천 및 가상피팅 작업을 이어간다. 첨부한 handoff 문서를 기준으로 현재 구현을 파악하라.
새 엔티티나 API 필드는 문서 업데이트 없이 추가하지 않는다.
우선 fallback recommendation generation 또는 ML 학습 데이터 포맷 설계를 진행하고, 변경 후 `.\gradlew.bat --no-daemon test`를 실행하라.
```
