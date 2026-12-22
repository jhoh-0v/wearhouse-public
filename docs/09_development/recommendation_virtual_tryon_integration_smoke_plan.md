# Recommendation and Virtual Try-On Integration Smoke Plan

## Purpose

이 문서는 추천, 날씨, 선호 스타일, 피드백, 가상피팅, 생성 미디어 흐름을 통합 브랜치에서 검증하기 위한 smoke plan이다.

이 문서는 development-layer 검증 문서다.
새 API, 새 request field, 새 response field, 새 canonical entity, 새 error code를 승인하지 않는다.

## Required Reading

작업 또는 검증 전 확인할 문서:

- `docs/MASTER_INDEX.md`
- `docs/governance/ai_development_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/api_error_codes.md`
- `docs/04_ai/recommendation_pipeline.md`
- `docs/04_ai/recommendation_contract.md`
- `docs/04_ai/preference_learning.md`
- `docs/04_ai/virtual_tryon_system.md`
- `docs/07_features/recommendation_feature.md`
- `docs/07_features/virtual_tryon_feature.md`
- `docs/09_development/testing_strategy.md`

## Ownership

Owning services and layers:

- Recommendation Service owns `Recommendation` and `RecommendationFeedback`.
- Media Service owns generated `MediaAsset`.
- Closet Service owns `ClothingItem`.
- Marketplace Service owns `MarketplaceItem`.
- User Service owns `User`.
- Virtual try-on is backend orchestration and must not become a new canonical owning service.
- AI components are stateless computation components and must not persist canonical entities directly.
- Mobile is a client only and must not call AI providers directly.

## Canonical Entities

The smoke plan may reference only:

- `User`
- `ClothingItem`
- `Outfit`
- `Recommendation`
- `RecommendationFeedback`
- `MarketplaceItem`
- `MediaAsset`

## API Surface

The integration smoke plan covers only documented APIs:

- `POST /auth/signup`
- `POST /auth/login`
- `PATCH /users/me`
- `POST /closet/items`
- `POST /closet/items/upload`
- `GET /closet/items`
- `GET /weather/current`
- `GET /weather/locations`
- `POST /recommendations/generate`
- `POST /recommendations/{recommendation_id}/feedback`
- `POST /marketplace/items`
- `GET /marketplace/items/{marketplace_item_id}`
- `POST /virtual-tryon/previews`
- `GET /media/{media_asset_id}`

## Preflight Checks

Before manual smoke:

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat --no-daemon test

cd C:\WearHouse-Project\mobile
npm run lint
npx tsc --noEmit

cd C:\WearHouse-Project
python -m unittest discover -s ai/tests
```

Runtime preflight:

- Backend starts with the expected profile.
- Mobile points to the active backend base URL.
- `OPENAI_API_KEY` or provider-specific secret is available only in runtime secret storage.
- Weather keys are configured for the scenario being tested.
- Generated media storage is not local-only in staging.
- Mannequin asset root is available to backend runtime.
- ML weight artifacts are either available and explicitly enabled or disabled.

## Seed Data

Create or upload a deterministic test closet with at least these clothing roles:

| Role | Category | Season | Style tags | Purpose |
| --- | --- | --- | --- | --- |
| Minimal top | `top` | `all_season` | `minimal`, `classic` | baseline top |
| Business bottom | `bottom` | `all_season` | `business`, `minimal` | work outfit |
| Casual top | `top` | `summer` | `casual` | warm casual outfit |
| Sporty top | `top` | `summer` | `sporty` | exercise scenario |
| Winter outerwear | `outerwear` | `winter` | `outdoor`, `casual` | cold/rain scenario |
| Neutral shoes | `shoes` | `all_season` | `classic` | complete outfits |
| Date dress | `dress` | `spring` | `date`, `classic` | date scenario |
| Street item | `top` or `accessory` | `all_season` | `street` | negative/control case |

The exact item IDs must come from the created `ClothingItem` records.
Do not use fabricated IDs in recommendation or try-on requests.

## Smoke Scenarios

### Scenario 1: Signup, Profile, and Local Style Prior

Goal:

- Verify signup does not submit undocumented preferred-style fields.
- Verify profile body shape remains canonical.
- Verify mobile can keep controlled style selection as local preference only.

Steps:

1. Create a new user through `POST /auth/signup`.
2. Log in through `POST /auth/login`.
3. Update `gender`, `height_cm`, and `weight_kg` through `PATCH /users/me`.
4. Select a preferred style in mobile onboarding.
5. Confirm the signup request did not include preferred-style data.
6. Confirm the style selection is later sent only as `preferred_style` in recommendation generation.

Expected:

- Signup response contains canonical `User` fields only.
- Profile update persists only canonical profile fields.
- Preferred style is not stored as a canonical `User` field.

### Scenario 2: Current-Location Weather Recommendation

Goal:

- Verify current weather is resolved before recommendation generation.
- Verify recommendation request contains only canonical weather context fields.

Steps:

1. Call `GET /weather/current?latitude=&longitude=&location_label=`.
2. Use the returned `weather_condition` and `temperature_celsius`.
3. Call `POST /recommendations/generate`.

Request body shape:

```json
{
  "occasion": "work",
  "weather_condition": "rain",
  "temperature_celsius": 9.0,
  "preferred_style": "minimal",
  "excluded_item_ids": [],
  "source_outfit_id": null
}
```

Expected:

- Recommendation response is canonical.
- `recommended_item_ids` contains one or more existing authenticated-user closet item IDs.
- Response does not include raw latitude, longitude, location labels, or provider payloads.

### Scenario 3: Other-Region Weather Recommendation

Goal:

- Verify domestic and international region changes are resolved through Weather Context API.

Steps:

1. Call `GET /weather/locations?query=`.
2. Pick one returned location.
3. Call `GET /weather/current` with the selected coordinates.
4. Call `POST /recommendations/generate` using only resolved weather context.

Expected:

- Location search data remains transient.
- Recommendation context includes only `weather_condition` and `temperature_celsius`.
- Global weather failure returns a canonical error and does not create a recommendation.

### Scenario 4: Excluded Item Recommendation

Goal:

- Verify excluded closet items are validated and not recommended.

Steps:

1. Pick one authenticated-user closet item.
2. Call `POST /recommendations/generate` with that ID in `excluded_item_ids`.
3. Inspect `recommended_item_ids`.

Expected:

- The excluded ID does not appear in `recommended_item_ids`.
- Duplicate excluded IDs are rejected.
- IDs not owned by the authenticated user are rejected.

### Scenario 5: Preferred Style Prior

Goal:

- Verify controlled preferred-style selections influence ranking without adding schema.

Steps:

1. Generate one recommendation with `preferred_style = "minimal"`.
2. Generate another recommendation with `preferred_style = "sporty"`.
3. Use the same closet and comparable weather context.

Expected:

- The request uses only existing `preferred_style`.
- Results remain valid even if the style prior cannot be strongly satisfied.
- Explicit feedback can still be submitted after either result.

### Scenario 6: Recommendation Feedback

Goal:

- Verify feedback storage and idempotent update.

Steps:

1. Generate a recommendation.
2. Submit `like`.
3. Submit `dislike` for the same recommendation.
4. Submit `neutral` for the same recommendation.

Expected:

- Feedback uses only `like`, `dislike`, or `neutral`.
- Repeated submission updates the existing feedback for that user and recommendation.
- Feedback does not create new feedback dimensions.

### Scenario 7: Virtual Try-On From Recommendation

Goal:

- Verify recommendation item IDs can be used for try-on.

Steps:

1. Generate a recommendation.
2. Send the recommendation's `recommended_item_ids` to `POST /virtual-tryon/previews`.
3. Fetch the returned `MediaAsset` with `GET /media/{media_asset_id}`.

Expected:

- Request contains one or more unique direct `clothing_item_ids`.
- Generated preview returns canonical `MediaAsset`.
- `owner_user_id` is the requesting user.
- Generated `storage_url` follows signed URL semantics.

### Scenario 8: Direct Closet Virtual Try-On

Goal:

- Verify users can manually choose closet items for try-on.

Steps:

1. Select one or more authenticated-user closet item IDs.
2. Call `POST /virtual-tryon/previews`.

Expected:

- Unknown, duplicate, or other-user item IDs are rejected.
- No `Outfit`, `ClothingItem`, or `MarketplaceItem` is modified.
- Successful output is a canonical `MediaAsset`.

### Scenario 9: Marketplace Listing Virtual Try-On

Goal:

- Verify active marketplace listing item can be previewed.

Steps:

1. Create or locate an active marketplace listing.
2. Call `POST /virtual-tryon/previews` with `marketplace_item_id`.
3. Repeat with an inactive or removed listing.

Request body:

```json
{
  "marketplace_item_id": "UUID"
}
```

Expected:

- Active listing succeeds if provider and media storage are available.
- Inactive listing returns canonical marketplace error.
- The listing, seller clothing item, and marketplace status are not modified.

### Scenario 10: Offline Recommendation Evaluator

Goal:

- Verify recommendation examples without calling paid AI APIs.

Command:

```powershell
cd C:\WearHouse-Project
python -m unittest discover -s ai/tests
```

Expected:

- Offline evaluator rejects fictional item IDs.
- Offline evaluator rejects support-only outfits.
- Offline evaluator rejects duplicate core categories.
- Offline evaluator rejects excluded items appearing in results.
- Offline evaluator gives passing quality scores to documented scenario-fit outfits.

## Integration Exit Criteria

The branch is ready for final demo rehearsal when:

- backend tests pass
- mobile lint and typecheck pass
- AI tests pass
- all manual smoke scenarios above are either passed or have documented external-provider blockers
- no smoke result depends on undocumented API fields
- no generated media or AI output persists outside the documented service boundaries
