# Recommendation Quality, Robustness, and Cost Operations Plan

## Purpose

이 문서는 현재 개발 브랜치에서 외부 사용자 트래픽 없이 검증할 수 있는 추천 품질, 태그 오류 민감도, AI 비용, 실패 대응 정책을 정리한다.

이 문서는 development-layer 운영 준비 문서다.
새 API, 새 canonical field, 새 persistence behavior, 새 rate-limit behavior를 승인하지 않는다.
실제 enforcement를 구현하려면 관련 canonical/API/operations 문서를 먼저 업데이트한다.

## What Can Be Tested Now

현재 바로 검증 가능한 항목:

- closet item만 추천하는지
- occasion, weather, preferred style이 추천 품질에 반영되는지
- excluded item이 결과에 섞이지 않는지
- support-only outfit과 duplicate core category가 차단되는지
- style tag, season, color, category 오류가 품질에 얼마나 영향을 주는지
- 추천/가상피팅 예상 AI 비용이 어느 정도인지
- provider 실패 시 사용자가 이해할 수 있는 실패 정책이 있는지

현재 완전 검증이 어려운 항목:

- 실제 사용자 동시 접속 수용량
- 실제 사용자 행동 기반 장기 품질 개선
- 운영 알림의 실효성
- production traffic 기반 비용 예측

## Offline Quality Scorecard

Scorecard fixture:

```text
ai/tests/fixtures/recommendation_scorecard_cases.json
```

Run:

```powershell
cd C:\WearHouse-Project
python -m ai.pipelines.evaluate_recommendation_scenarios ai/tests/fixtures/recommendation_scorecard_cases.json
```

The scorecard checks:

- recommended item IDs exist in the fixture closet
- recommended item IDs belong to the test user
- recommended item IDs contain one or more items
- excluded item IDs do not appear in recommendations
- outfit skeleton is valid
- occasion style tags are represented
- weather and temperature context are reasonably reflected
- preferred style is represented when provided
- color coordination does not become obviously noisy

The scorecard does not call OpenAI or any external API.

## Tag Robustness Evaluation

Run:

```powershell
cd C:\WearHouse-Project
python -m ai.pipelines.evaluate_recommendation_robustness ai/tests/fixtures/recommendation_scorecard_cases.json
```

Mutations:

- `drop_style_tags`: simulates missing style tags
- `wrong_summer_season`: simulates season misclassification
- `core_category_to_accessory`: simulates severe category misclassification
- `accent_color_noise`: simulates noisy color extraction

Interpretation:

- style tag drops should reduce quality but should not create fictional IDs
- severe category errors may break outfit skeletons
- season errors should be most visible in hot/cold weather scenarios
- color noise should reduce quality or create warnings but should not bypass validation

If robustness degradation is large, prioritize improving the clothing recognition/tagging pipeline before tuning the recommendation model.

## AI Cost Estimation

Example profile:

```text
ai/tests/fixtures/ai_cost_profile.example.json
```

Run:

```powershell
cd C:\WearHouse-Project
python -m ai.pipelines.estimate_ai_costs ai/tests/fixtures/ai_cost_profile.example.json
```

The estimator is token-rate based.
It intentionally keeps price inputs in JSON so current provider pricing can be updated without code changes.

Cost inputs:

- active users
- days
- calls per user per day
- input tokens per call
- output tokens per call
- input USD per 1M tokens
- output USD per 1M tokens
- retry rate

Recommended planning scenarios:

- capstone demo: 1 to 3 users, 1 day
- internal beta: 10 users, 30 days
- small closed beta: 50 users, 30 days
- stress estimate: 100 users, 30 days

## Candidate Usage Guardrails

These are planning guardrails only.
They are not implemented behavior.

Suggested MVP limits for review:

- recommendation generation: 20 requests per user per day
- virtual try-on generation: 3 requests per user per day
- retry limit: 1 retry after provider timeout or transient failure
- image generation model default: gpt-image-1.5 for the current capstone demo and controlled validation
- image generation quality default: high for the current capstone demo and controlled validation
- image edit input fidelity default: high for the current capstone demo and controlled validation
- high quality image generation must remain behind the documented retry and usage guardrails

Reasoning:

- recommendation text calls are comparatively cheap and useful for iteration
- virtual try-on image calls are more expensive and slower
- image generation failure should not silently loop

## Failure Handling Policy

Recommendation failure:

- show a retryable Korean error message
- do not create a partial recommendation
- log provider, model, latency, status, and canonical error code
- do not log API keys, full prompt payloads containing private user data, or raw provider responses

Virtual try-on failure:

- show that preview generation failed and suggest trying again later
- do not persist `MediaAsset` when generation or validation fails
- return canonical `MEDIA_PROCESSING_FAILED`, `SERVICE_UNAVAILABLE`, or `INTERNAL_SERVER_ERROR` according to backend rules
- do not retry more than once automatically

Weather failure:

- if weather cannot be resolved, recommendation can still run without weather only if the UI clearly treats weather as unavailable
- overseas weather requires a configured global weather provider
- raw location search data must not be persisted in recommendation context

## Measurement Events

Recommended backend log dimensions:

- feature area: recommendation, virtual_tryon, weather
- provider
- model
- success or failure
- canonical error code
- latency milliseconds
- input token count when available
- output token count when available
- generated media size and MIME type after validation

Do not log:

- API keys
- bearer tokens
- raw user photos
- generated image binary
- full prompt text containing private user data
- signed media URLs beyond operationally necessary short traces

## Quality Metrics

Track these during demo/beta:

- recommendation validation pass rate
- invalid AI output rejection count
- excluded item leakage count
- support-only outfit rejection count
- duplicate core category rejection count
- feedback like/dislike/neutral ratio
- virtual try-on success rate
- virtual try-on failure reason distribution
- average recommendation latency
- average virtual try-on latency
- estimated AI cost per active user

## Exit Criteria Before Demo

- scorecard fixture passes
- robustness report reviewed
- AI cost profile generated for demo assumptions
- provider failure messages are confirmed in Korean UI
- generated media storage path is confirmed for the active environment
- API keys are not present in mobile code or committed files
