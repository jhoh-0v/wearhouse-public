# Codex Cross-Team Remaining Work Handoff

## Purpose

이 문서는 WearHouse 추천, 가상피팅, 날씨, 선호 스타일, 옷 인식/태깅, 배포 준비를 통합하기 전에 각 파트 개발자가 추가로 끝내야 할 작업을 정리한다.

이 문서는 development-layer handoff 문서다.
새로운 product behavior, canonical entity, API field, error code, infrastructure behavior를 승인하지 않는다.
구현 권한은 항상 더 높은 우선순위 문서가 가진다.

## Authority and Scope

우선 기준:

- `docs/MASTER_INDEX.md`
- `docs/governance/ai_development_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/api_error_codes.md`
- `docs/04_ai/recommendation_system.md`
- `docs/04_ai/recommendation_pipeline.md`
- `docs/04_ai/recommendation_contract.md`
- `docs/04_ai/preference_learning.md`
- `docs/04_ai/virtual_tryon_system.md`
- `docs/04_ai/clothing_analysis.md`
- `docs/04_ai/clothing_metadata_schema.md`
- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/state_management.md`
- `docs/07_features/recommendation_feature.md`
- `docs/07_features/virtual_tryon_feature.md`
- `docs/07_features/closet_system.md`
- `docs/08_operations/environment_setup.md`
- `docs/08_operations/backend_required_secret_inventory.md`
- `docs/09_development/codex_handoff_frontend_recommendation_virtual_tryon.md`
- `docs/09_development/codex_handoff_infra_ai_weather_media.md`
- `docs/09_development/codex_handoff_clothing_recognition_tagging.md`

## Branches Reviewed

원격 브랜치 기준으로 확인한 상태:

- `origin/codex/recommendation-virtual-tryon`: 추천, 가상피팅, 날씨, OpenAI provider, preference learning, compatibility learning, 선호 스타일 prior 작업 기준 브랜치
- `origin/mobile`: 최신 UI/UX 브랜치로 보임
- `origin/sinyeonuk`: `origin/mobile`보다 이전 UI 계열 브랜치로 보임
- `origin/infra`: staging-equivalent 인프라 검증 브랜치
- `origin/main`: 현재 통합 기준 브랜치

GitHub PR/issue metadata는 로컬 인증 도구 부재와 저장소 API 접근 제한 때문에 확인하지 못했다.
따라서 이 문서는 git remote ref와 repository 문서/파일 기준의 분석이다.

## Shared Non-Negotiable Constraints

- Mobile은 backend API만 호출한다.
- Mobile은 OpenAI, FashionCLIP, weather provider 같은 외부 provider를 직접 호출하지 않는다.
- AI는 `User`, `ClothingItem`, `Outfit`, `Recommendation`, `RecommendationFeedback`, `MarketplaceItem`, `MediaAsset`을 직접 생성하거나 저장하지 않는다.
- AI output은 backend service validation을 통과한 뒤에만 persistence로 이어질 수 있다.
- 추천 결과는 사용자의 실제 옷장 item 또는 documented marketplace-derived item만 참조해야 한다.
- signup API request에는 canonical contract에 없는 field를 추가하지 않는다.
- 회원가입 시 선호 스타일 선택값은 mobile local preference로 보관하고, 추천 생성 시 기존 `preferred_style` context field로만 전달한다.
- 옷 인식/태깅 output은 최종 v1 vocabulary 밖으로 나가면 안 된다.
- 운영 secret 값은 문서, git, 로그에 기록하지 않는다.

## Current Baseline

현재 추천/가상피팅 담당 브랜치에는 다음이 들어가 있다.

- `GET /weather/current`
- `GET /weather/locations`
- `POST /recommendations/generate`의 `preferred_style`, `excluded_item_ids`, weather context 처리
- `POST /recommendations/{recommendation_id}/feedback`
- `POST /virtual-tryon/previews`의 closet item 기반 요청
- `POST /virtual-tryon/previews`의 `marketplace_item_id` 기반 요청
- OpenAI recommendation provider
- OpenAI virtual try-on image provider
- KMA weather provider
- OpenWeather global weather provider
- local mannequin preset selection
- recommendation feedback preference model
- outfit compatibility scoring model
- controlled preferred-style prior

통합 전에는 UI/UX, 인프라, 옷 인식/태깅 담당 브랜치가 위 계약을 따라오도록 맞춰야 한다.

## UI/UX Developer Handoff

### Current Observation

`origin/mobile`은 최신 UI/UX 브랜치로 보인다.
다만 단순 UI 브랜치가 아니라 WH Pay, payment backend, payment migration, canonical 문서 변경도 포함한다.
이 변경은 추천/가상피팅 범위를 넘어가므로 병합 전 별도 spec approval이 필요하다.

`origin/mobile` 기준으로 확인된 차이:

- signup 화면에 선호 스타일 선택 UI가 없다.
- recommendation 화면은 `preferred_style`을 자유 텍스트 입력으로 받는다.
- recommendation 화면에 현재 브랜치의 weather location flow가 완전히 반영되어 있지 않다.
- recommendation 화면에 제외할 옷 선택 UI가 완전히 반영되어 있지 않다.
- `VirtualTryOnPreviewRequest`가 `marketplace_item_id` optional field를 아직 반영하지 않는다.
- marketplace detail에서 active listing을 바로 가상피팅으로 보내는 흐름이 완전히 반영되어 있지 않다.

### Required UI Work

1. Signup / onboarding preferred style selection
   - 회원가입 완료 전후에 선호 스타일 선택 UI를 제공한다.
   - 자유 텍스트가 아니라 controlled chip selection을 사용한다.
   - signup API body에는 새 field를 넣지 않는다.
   - 선택값은 local preference로 저장한다.
   - 추천 생성 시 기존 `preferred_style` field로만 전달한다.

2. Recommendation screen update
   - `preferred_style` 자유 텍스트 입력을 제거하거나 보조 UI로 낮추고, 기본 UX는 style chip selection으로 바꾼다.
   - 현재 위치 날씨와 다른 지역 검색을 지원한다.
   - weather provider raw query, latitude, longitude는 recommendation request body에 넣지 않는다.
   - Weather API로 resolve한 `weather_condition`, `temperature_celsius`만 recommendation request에 넣는다.
   - 사용자가 이번 추천에서 제외할 closet item을 선택할 수 있게 한다.
   - 제외 목록은 `excluded_item_ids`로만 보낸다.
   - like, dislike, neutral feedback flow는 유지한다.

3. Virtual try-on screen update
   - `VirtualTryOnPreviewRequest` type을 아래 계약에 맞춘다.

```ts
export type VirtualTryOnPreviewRequest = {
  clothing_item_ids?: string[] | null;
  marketplace_item_id?: string | null;
  source_outfit_id?: string | null;
};
```

   - closet item 직접 선택은 1개 이상이어야 하며 중복 선택은 막는다.
   - marketplace item과 closet item을 섞는 UI를 만들 경우 최종 clothing item ID 목록은 1개 이상, 중복 없음만 유지한다.

4. Marketplace detail update
   - active listing에서 `이 상품으로 가상 피팅` 진입을 제공한다.
   - route state 또는 query로 `marketplaceItemId`를 virtual fitting screen에 전달한다.
   - backend request body는 `{ "marketplace_item_id": "<UUID>" }` 형태를 사용한다.
   - inactive listing에서는 가상피팅 진입을 막고 한국어 안내 문구를 표시한다.

5. UI concept preservation
   - `origin/mobile`의 새 UI component system이 최종 UI 기준이라면, 기능은 해당 component system에 맞춰 port한다.
   - 추천/가상피팅 기능을 위해 기존 화면 컨셉을 깨는 별도 landing page나 설명형 화면을 만들지 않는다.
   - 모든 visible copy는 한국어를 사용한다.

### UI Validation

UI/UX 담당자가 실행할 최소 검증:

```powershell
cd C:\WearHouse-Project\mobile
npm run lint
npx tsc --noEmit
```

수동 smoke:

- signup 후 선호 스타일 선택값이 local preference에 유지된다.
- 추천 화면에서 선호 스타일 chip이 `preferred_style`로 전송된다.
- 현재 위치 날씨 추천이 동작한다.
- 다른 지역 검색 후 날씨 추천이 동작한다.
- 제외한 옷이 추천 결과에 포함되지 않는다.
- 추천 결과에서 가상피팅으로 이동한다.
- marketplace active listing에서 가상피팅으로 이동한다.
- inactive listing에서는 가상피팅 진입이 막힌다.

## Infrastructure Developer Handoff

### Current Observation

`origin/infra`는 staging-equivalent runtime과 smoke 검증을 진행한 상태다.
하지만 문서상 actual external AWS 자산은 아직 미구축이다.

완료된 것으로 보이는 영역:

- backend container image build asset
- staging-equivalent runtime asset
- `wearhouse_staging` boot / migration in staging-equivalent
- non-local media upload/list/signed URL smoke in staging-equivalent
- signed URL 15 minute policy alignment

아직 남은 영역:

- actual external RDS
- actual ECR repository
- actual App Runner service
- actual S3 staging bucket
- actual Secrets Manager connection
- AWS external deploy rehearsal
- AWS external smoke

### Required Infra Work

1. AWS actual staging resources
   - RDS PostgreSQL 16 staging instance
   - `wearhouse_staging` logical database
   - ECR private repository
   - App Runner service
   - S3 staging bucket
   - Secrets Manager secret set

2. Runtime environment inventory
   - 기존 DB, JWT, storage, media secret에 더해 아래 key를 staging/prod inventory에 반영한다.

```text
OPENAI_API_KEY
RECOMMENDATION_AI_PROVIDER
RECOMMENDATION_COMPATIBILITY_LEARNING_ENABLED
RECOMMENDATION_COMPATIBILITY_WEIGHTS_PATH
RECOMMENDATION_COMPATIBILITY_SCORE_MULTIPLIER
RECOMMENDATION_PREFERENCE_LEARNING_ENABLED
RECOMMENDATION_PREFERENCE_WEIGHTS_PATH
RECOMMENDATION_PREFERENCE_SCORE_MULTIPLIER
VIRTUAL_TRY_ON_GENERATION_PROVIDER
VIRTUAL_TRY_ON_OPENAI_API_KEY
VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL
VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE
VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY
VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY
VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT
VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT
WEATHER_KMA_SERVICE_KEY
WEATHER_KMA_BASE_URL
WEATHER_OPENWEATHER_API_KEY
WEATHER_OPENWEATHER_BASE_URL
WEATHER_OPENWEATHER_GEO_BASE_URL
```

3. Mannequin asset delivery
   - developer desktop path를 운영 runtime에서 사용하지 않는다.
   - `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT`를 deployable read-only asset path 또는 private object storage path로 확정한다.
   - App Runner runtime에서 해당 asset을 읽을 수 있어야 한다.

4. ML artifact delivery
   - preference weight artifact와 compatibility weight artifact를 runtime에서 읽을 수 있게 한다.
   - production에서 활성화하지 않을 경우 learning env를 `false`로 명시한다.
   - 활성화할 경우 weights path와 file mount/package 경로를 같이 검증한다.

5. External provider guardrails
   - OpenAI image generation rate/cost guardrail을 둔다.
   - weather provider failure와 rate limit을 monitoring한다.
   - `SERVICE_UNAVAILABLE`, `MEDIA_PROCESSING_FAILED` 증가에 대한 alerting을 준비한다.
   - secret, provider raw response, binary image payload를 로그로 남기지 않는다.

6. CORS / mobile runtime
   - Expo/mobile smoke에 필요한 origin을 보존한다.
   - 가능하면 CORS origin은 env-configurable하게 운영한다.

### Infra Validation

인프라 담당자가 실행할 최소 검증:

```powershell
cd C:\WearHouse-Project
.\scripts\run_staging_equivalent_rehearsal.ps1
.\scripts\smoke_staging_equivalent_runtime.ps1
```

AWS actual validation:

- ECR image push 성공
- App Runner image pull 성공
- App Runner backend boot 성공
- RDS connection 성공
- Flyway migration 성공
- auth endpoint smoke 성공
- media upload/list/signed URL smoke 성공
- weather current/location smoke 성공
- recommendation generate smoke 성공
- virtual try-on preview smoke 성공

## Clothing Recognition / Tagging AI Developer Handoff

### Current Observation

원격 브랜치 목록에서 옷 인식/크롭/태깅 담당 브랜치는 명확히 확인되지 않았다.
따라서 이 파트는 `docs/09_development/codex_handoff_clothing_recognition_tagging.md`를 기준으로 작업을 맞춰야 한다.

### Required AI Work

1. Recognition pipeline
   - uploaded photo에서 clothing item detection 또는 segmentation을 수행한다.
   - item 단위 crop을 만든다.
   - crop 또는 mask 기반으로 metadata를 추출한다.
   - backend validation이 받을 수 있는 값만 output한다.

2. FashionCLIP usage
   - FashionCLIP은 closed candidate scorer로 사용한다.
   - 모델 output label을 그대로 저장하지 않는다.
   - WearHouse v1 vocabulary로 normalize한 뒤 backend에 넘긴다.

3. Final v1 tag vocabulary
   - category:
     - `top`
     - `bottom`
     - `outerwear`
     - `dress`
     - `shoes`
     - `bag`
     - `accessory`
   - color:
     - `black`
     - `white`
     - `ivory`
     - `gray`
     - `charcoal`
     - `light_pink`
     - `pink`
     - `rose`
     - `mauve`
     - `peach`
     - `coral`
     - `light_blue`
     - `navy`
     - `blue`
     - `brown`
     - `beige`
     - `mint`
     - `green`
     - `khaki`
     - `red`
     - `burgundy`
     - `purple`
     - `yellow`
     - `orange`
     - `silver`
     - `gold`
     - multiple significant colors are stored as comma-separated palette values in the single `color` field
   - season:
     - `spring`
     - `summer`
     - `fall`
     - `winter`
     - `all_season`
   - style_tags:
     - `casual`
     - `minimal`
     - `formal`
     - `business`
     - `classic`
     - `street`
     - `sporty`
     - `outdoor`
     - `vintage`
     - `date`

4. Disabled v1 automatic fields
   - `material` 자동 인식 저장은 v1에서 제외한다.
   - `pattern` 자동 인식 저장은 v1에서 제외한다.
   - confidence, bbox, mask, review flag는 canonical schema가 바뀌기 전까지 persistent field로 만들지 않는다.

5. Color quality improvement
   - color는 FashionCLIP text score만으로 결정하지 않는다.
   - segmentation mask가 있으면 mask pixel dominant color를 우선 사용한다.
   - bbox crop만 있으면 background, skin, shadow, highlight 영향을 줄이는 preprocessing을 둔다.
   - 최종 output은 v1 color palette 값 하나 또는 쉼표로 이어진 여러 v1 color palette 값이어야 한다.

6. Dataset-based quality work
   - Fashionpedia, DeepFashion 등 외부 dataset은 license를 먼저 확인한다.
   - raw image, raw annotation, 대용량 dataset은 repository에 commit하지 않는다.
   - external labels는 WearHouse v1 vocabulary로 mapping해서만 사용한다.
   - uncertain sample은 억지로 학습/평가에 넣지 않는다.

### AI Validation

옷 인식/태깅 담당자가 제출해야 할 최소 report:

- dataset/source/license 확인 결과
- category mapping coverage
- style tag mapping coverage
- crop/mask success rate
- color extraction manual review 또는 accuracy 결과
- invalid output rate
- backend validation reject 가능 output 사례

최소 automated check:

- category output이 v1 category 밖으로 나가지 않는다.
- color output이 v1 palette 밖으로 나가지 않는다.
- season output이 v1 season 밖으로 나가지 않는다.
- style tag output이 v1 style vocabulary 밖으로 나가지 않는다.
- AI pipeline이 직접 persistence를 수행하지 않는다.

## Merge Risk Register

### UI branch risk

`origin/mobile`에는 payment/WH Pay 관련 backend, DB, canonical document 변경이 포함되어 있다.
이 변경은 추천/가상피팅 범위를 벗어난다.
병합 전 WH Pay spec proposal 승인 여부를 별도로 확인해야 한다.

예상 conflict 영역:

- `mobile/app/signup.tsx`
- `mobile/app/recommend.tsx`
- `mobile/app/virtual-fitting.tsx`
- `mobile/app/marketplace/[id].tsx`
- `mobile/src/services/api.ts`
- `mobile/src/services/types.ts`
- canonical docs touched by payment work

### Infra branch risk

`origin/infra`는 media/user/profile, WebConfig, operations docs를 많이 변경한다.
현재 추천/가상피팅 브랜치의 weather, OpenAI, ML env와 충돌하거나 누락될 수 있다.

예상 conflict 영역:

- `backend/src/config/application.yml`
- `backend/src/com/wearhouse/backend/config/WebConfig.java`
- media storage classes
- `docs/08_operations/environment_setup.md`
- `docs/08_operations/backend_required_secret_inventory.md`
- infrastructure env examples

### Clothing recognition risk

태그 vocabulary가 추천 ML의 feature와 다르면 추천 품질이 무너진다.
다른 AI 개발자는 최종 v1 vocabulary를 그대로 사용해야 한다.

예상 conflict 영역:

- clothing metadata schema interpretation
- closet upload flow
- AI output validation
- color/style normalization logic

## Recommended Integration Order

1. Keep `origin/codex/recommendation-virtual-tryon` as recommendation/try-on/weather/ML contract baseline.
2. Ask UI/UX developer to port recommendation, weather, excluded items, signup style chips, marketplace try-on into `origin/mobile`.
3. Ask infra developer to update actual AWS resources and env/secret inventory against current AI/weather/ML requirements.
4. Ask clothing recognition developer to align final v1 vocabulary and color extraction quality.
5. After each branch updates, create a dedicated integration branch.
6. Resolve UI conflicts first.
7. Resolve backend/infra env and media storage conflicts second.
8. Resolve recognition/tagging integration last.
9. Run full validation.

## Final Integration Validation

Backend:

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat --no-daemon test
```

Mobile:

```powershell
cd C:\WearHouse-Project\mobile
npm run lint
npx tsc --noEmit
```

AI:

```powershell
cd C:\WearHouse-Project
python -m unittest discover -s ai/tests
```

Manual E2E smoke:

- signup
- login
- closet upload
- clothing recognition/tagging
- recommendation with preferred style
- recommendation with current weather
- recommendation with other-region weather
- recommendation with excluded item
- feedback like/dislike/neutral
- virtual try-on from recommendation
- virtual try-on from direct closet selection
- virtual try-on from marketplace active listing
- generated media signed URL access

## Codex Start Prompts

### UI/UX Codex

```text
WearHouse UI/UX 통합 작업을 이어간다. 첨부한 cross-team handoff와 frontend handoff 문서를 기준으로 origin/mobile의 UI component system을 유지하면서 추천/날씨/제외 옷/선호 스타일 chip/가상피팅 marketplace flow를 반영하라.
signup API에는 새 field를 추가하지 말고, 선호 스타일은 local preference로 저장한 뒤 recommendation generate 요청의 existing preferred_style field로만 보낸다.
작업 후 mobile lint와 typecheck를 실행하라.
```

### Infra Codex

```text
WearHouse 인프라 통합 작업을 이어간다. 첨부한 cross-team handoff와 infra handoff 문서를 기준으로 actual AWS staging 자산, secret inventory, OpenAI/weather/mannequin/ML artifact runtime path를 정리하라.
secret 값은 절대 출력하거나 문서에 기록하지 않는다.
staging-equivalent 검증과 actual AWS external rehearsal을 구분해서 완료 상태를 보고하라.
```

### Clothing Recognition AI Codex

```text
WearHouse 옷 인식/크롭/태깅 작업을 이어간다. 첨부한 cross-team handoff와 clothing recognition handoff 문서를 기준으로 FashionCLIP closed candidate scoring, crop/mask 기반 color extraction, final v1 tag vocabulary normalization을 구현하라.
AI는 직접 ClothingItem이나 MediaAsset을 저장하지 말고 backend validation을 통과할 output만 생성한다.
raw dataset과 대용량 annotation은 repository에 commit하지 말고, evaluation report를 작성하라.
```
