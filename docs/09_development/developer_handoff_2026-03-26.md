# Developer Handoff 2026-03-26

## Purpose

This document records the current handoff baseline after adding Gemini-backed AI providers, fixing the Replicate virtual try-on bean wiring issue, and cleaning the repository for developer handoff.

This is a development-layer handoff artifact.

Authoritative behavior still comes from:

- `AGENTS.md`
- `docs/MASTER_INDEX.md`
- `docs/governance/*`
- `docs/canonical/*`
- `docs/03_backend/*`
- `docs/04_ai/*`
- `docs/06_mobile/*`
- `docs/07_features/*`
- `docs/08_operations/*`

If conflicts occur, higher-precedence documents take priority over this file.

---

## Scope Of This Handoff

The committed change set includes:

- Gemini recommendation provider integration
- Gemini virtual try-on provider integration
- Replicate virtual try-on constructor wiring fix for Spring bean creation
- local backend startup helper script using `backend/.env.local`
- committed example environment file at `backend/.env.example`
- repository cleanup / ignore updates for generated local artifacts

The change set does **not**:

- change canonical schemas
- change API contracts
- change validation logic
- remove or replace the Replicate provider

---

## Files In Scope

Primary backend/config files:

- `backend/src/com/wearhouse/backend/config/RecommendationAiProperties.java`
- `backend/src/com/wearhouse/backend/config/VirtualTryOnGenerationProperties.java`
- `backend/src/config/application.yml`
- `backend/src/modules/recommendation/service/GeminiRecommendationAiClient.java`
- `backend/src/modules/virtualtryon/service/GeminiVirtualTryOnGenerationClient.java`
- `backend/src/modules/virtualtryon/service/ReplicateVirtualTryOnGenerationClient.java`

Tests:

- `backend/test/modules/recommendation/service/GeminiRecommendationAiClientTest.java`
- `backend/test/modules/virtualtryon/service/GeminiVirtualTryOnGenerationClientTest.java`

Runtime / operations:

- `backend/.env.example`
- `scripts/start_backend_with_env.ps1`
- `docs/08_operations/environment_setup.md`
- `.gitignore`

---

## Current Runtime Baseline

Current executable local runtime baseline remains:

- backend: `backend/`
- frontend: `frontend/`

Current official runnable client baseline is the web frontend under `frontend/`, not `mobile/`.

Relevant repository-state documents:

- `docs/09_development/project_state_lock.md`
- `docs/06_mobile/frontend_v1_completion_report.md`
- `docs/06_mobile/frontend_alignment_status.md`

---

## AI Provider Status

### Recommendation

Available providers:

- `local`
- `openai`
- `gemini`

Current status:

- Gemini recommendation provider code exists
- unit coverage exists
- targeted provider tests pass
- recommendation runtime success path was already the verified AI success baseline before this handoff workstream

### Virtual Try-On

Available providers:

- `local`
- `replicate`
- `gemini`

Current status:

- Replicate provider remains intact
- Replicate bean creation issue is fixed
- Gemini provider code exists
- unit coverage exists
- targeted provider tests pass

Practical runtime status at handoff time:

- Replicate provider request path was blocked by external provider billing / quota (`402`)
- Gemini provider request path was blocked by external image-generation quota (`429`)
- backend failure safety was verified: failed provider calls did not persist `MediaAsset`

This means:

- provider wiring is implemented
- backend startup is clean
- request path reaches provider handling
- failure safety is verified
- one real successful virtual try-on generation is still **not yet closed** in practice

---

## Validation Performed

Targeted backend provider tests were run successfully with:

```powershell
$env:GRADLE_USER_HOME='C:\wearhouse-project\.gradle-user-home'
./gradlew.bat test --tests modules.recommendation.service.GeminiRecommendationAiClientTest --tests modules.virtualtryon.service.GeminiVirtualTryOnGenerationClientTest --tests modules.virtualtryon.service.ReplicateVirtualTryOnGenerationClientTest
```

Validation coverage of this handoff:

- Gemini recommendation mapping and malformed-response handling
- Gemini virtual try-on mapping and malformed-response handling
- Replicate virtual try-on client test coverage remains passing

---

## Local Setup For The Next Developer

1. Copy `backend/.env.example` to `backend/.env.local`
2. Fill in real local values
3. Start PostgreSQL locally using the documented local defaults or equivalent connection values
4. Start backend:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start_backend_with_env.ps1
```

5. Start frontend:

```powershell
cd frontend
npm install
npm run dev
```

6. Open `http://localhost:3000`

---

## Environment Variables To Check First

Recommendation:

- `RECOMMENDATION_AI_PROVIDER`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `OPENAI_BASE_URL`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `GEMINI_BASE_URL`

Virtual try-on:

- `VIRTUAL_TRY_ON_GENERATION_PROVIDER`
- `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL`
- `REPLICATE_API_TOKEN`
- `VIRTUAL_TRY_ON_REPLICATE_MODEL`
- `REPLICATE_BASE_URL`
- `VIRTUAL_TRY_ON_GEMINI_API_KEY`
- `VIRTUAL_TRY_ON_GEMINI_MODEL`
- `VIRTUAL_TRY_ON_GEMINI_BASE_URL`

Backend / auth / database:

- `DATABASE_URL`
- `DB_USER`
- `DB_PASSWORD`
- `JWT_SECRET`
- `JWT_ISSUER`

---

## Most Important Remaining Blocker

The main unresolved blocker is practical virtual try-on success-path verification against a provider account that can actually generate images.

Most direct closeout path:

1. use a Gemini API key / project with active image-generation quota
2. set `VIRTUAL_TRY_ON_GENERATION_PROVIDER=gemini`
3. keep a reachable `VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL`
4. run:
   - signup
   - login
   - create owned clothing items
   - `POST /api/virtual-tryon/previews`
5. verify:
   - `HTTP 200`
   - preview response exists
   - generated image is retrievable
   - `MediaAsset` persisted
   - `GET /api/media/{id}` works

Until that succeeds, virtual try-on should be considered:

- implemented
- test-covered
- failure-safe
- but not yet practically success-verified end-to-end

---

## Repository Hygiene Notes

This handoff cleaned generated local artifacts from the working tree and added ignore rules for:

- backend log files
- backend pid files
- local Gradle cache directories inside the repo
- generated diagrams
- temporary root-level scratch artifacts

Do not commit:

- `backend/.env.local`
- any real API keys or tokens
- generated runtime logs
- temporary test artifacts

---

## Next Safe Steps

1. close the Gemini virtual try-on real success path with funded quota
2. record the successful runtime verification result in a follow-up runtime report
3. if handing off for review, open a PR against the appropriate integration branch instead of continuing to accumulate work directly on `main`

