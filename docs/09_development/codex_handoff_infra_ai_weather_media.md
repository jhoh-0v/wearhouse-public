# Codex Handoff: Infrastructure for AI, Weather, and Media

## Purpose

이 문서는 인프라 담당자가 본인 Codex 세션에 첨부해서 WearHouse 추천/가상피팅/날씨/미디어 배포 환경을 준비하기 위한 인수 문서다.

인프라 작업은 secret 값을 문서나 git에 기록하지 않는다.

## Required Runtime Areas

배포에서 필요한 영역:

- OpenAI API runtime
- Weather API runtime
- generated media storage
- mannequin preset asset availability
- backend environment variable injection
- cost and failure observability

## Required Secrets and Environment Variables

OpenAI:

- `OPENAI_API_KEY`
- `RECOMMENDATION_AI_PROVIDER=openai`
- `VIRTUAL_TRY_ON_GENERATION_PROVIDER=openai`
- `OPENAI_MODEL` 또는 backend config의 기본값
- `OPENAI_BASE_URL` 또는 backend config의 기본값

Weather:

- `WEATHER_KMA_SERVICE_KEY`
- `WEATHER_OPENWEATHER_API_KEY`

Virtual try-on mannequin:

- `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT`

Local development currently uses a local mannequin directory.
Production should not depend on a developer desktop path.

## Media Storage

Virtual try-on output is persisted as canonical `MediaAsset`.

Production requirement:

- generated preview images must be stored in deployable object storage
- response `storage_url` must follow Media Core signed URL semantics
- signed URL expiry should match operations policy
- local `backend/build/local-media` is development-only

Do not add non-canonical image fields to `MarketplaceItem`, `Recommendation`, or virtual try-on responses.

## Weather Provider Behavior

Weather Context API:

- `GET /weather/current?latitude=&longitude=&location_label=`
- `GET /weather/locations?query=`

Expected behavior:

- Korean coordinates prefer KMA when configured
- non-Korean coordinates require global provider configuration
- missing global provider means overseas location lookup/current weather may fail with `SERVICE_UNAVAILABLE`

## OpenAI Provider Behavior

Recommendation:

- Provider: OpenAI when `RECOMMENDATION_AI_PROVIDER=openai`
- Recommendation results are validated by backend before persistence
- AI must only return existing candidate item IDs

Virtual try-on:

- Provider: OpenAI image generation when `VIRTUAL_TRY_ON_GENERATION_PROVIDER=openai`
- Generated image is validated and stored through Media Service
- Failed generation must not persist `MediaAsset`

## Cost Guardrails

Recommended production guardrails:

- per-user request rate limit for recommendation generation
- stricter rate limit for virtual try-on image generation
- request logging with provider, latency, status code, and error code
- alerting on high `SERVICE_UNAVAILABLE`, `MEDIA_PROCESSING_FAILED`, and provider rate-limit responses
- daily or monthly OpenAI usage budget alert outside the app

Do not log API keys, full provider responses containing credentials, or raw binary image payloads.

## Deployment Notes

Backend must receive env vars through the deployment secret manager.

Do not rely on:

- Windows User environment variables
- `.env.local` committed or copied into runtime
- local mannequin paths under `C:\Users\...`
- local file media storage for production

If mannequin images are used in production, package them as read-only runtime assets or place them in private object storage and mount/download them during deployment.

## Validation Already Run

The current codebase passed:

```powershell
cd C:\WearHouse-Project\backend
.\gradlew.bat --no-daemon test

cd C:\WearHouse-Project\mobile
npm run lint
```

## Infra Handoff Checklist

- Configure OpenAI secret in staging/prod.
- Configure KMA secret in staging/prod.
- Configure OpenWeather secret in staging/prod if global weather is required.
- Decide mannequin asset delivery method.
- Replace or configure production media object storage.
- Confirm signed URL expiry policy.
- Add usage/cost monitoring for OpenAI calls.
- Add backend logs/alerts for weather and AI provider failures.

## Codex Start Prompt

인프라 담당 Codex에 다음처럼 시작시키면 된다.

```text
WearHouse 인프라 작업을 이어간다. 첨부한 handoff 문서를 기준으로 OpenAI, weather, media storage, mannequin runtime asset 환경을 배포 가능하게 정리한다.
secret 값은 절대 출력하거나 문서화하지 않는다.
우선 staging/prod env inventory와 object storage runtime gap을 확인하고, 필요한 infrastructure/env 예시와 운영 문서를 업데이트하라.
```
