# Frontend V1 Operations Checklist

## Document Purpose

This document records the current operations and validation checklist for the active frontend repository state.

It is derived from:

- the current frontend implementation under `frontend/`
- the current frontend alignment audit
- the current local build validation baseline
- the current mobile and canonical documentation

This checklist does not redefine:

- canonical APIs
- canonical schemas
- service ownership
- deployment readiness

Authoritative behavior remains defined by:

- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/frontend_alignment_status.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`
- `docs/08_operations/*`

---

# Current Frontend Baseline

Use the following frontend baseline for the current handoff state:

- active runnable project: `frontend/`
- active implementation source of truth: `frontend/src`
- package scripts:
  - `npm run dev`
  - `npm run build`
- current validated build check:
  - `frontend`: `npm.cmd run build`

Current repository evidence also supports a local demo/runtime baseline where all major frontend flows pass against the local backend.

The repository now includes:

- a minimal frontend build CI workflow in `.github/workflows/frontend-build.yml`
- a lightweight backend API smoke workflow in `.github/workflows/backend-api-smoke.yml`

---

# How To Run

## Install Dependencies

```bash
cd frontend
npm install
```

## Start Development Server

```bash
cd frontend
npm run dev
```

Current Vite server configuration uses port `3000`.

## Build Verification

```bash
cd frontend
npm run build
```

Operationally acceptable local startup means:

- Vite starts without dependency or config errors
- the app renders from `frontend/src`
- authenticated requests can reach the backend API
- build output is produced successfully by `vite build`
- the verified major frontend flows can be exercised against the local backend without `INTERNAL_SERVER_ERROR`

---

# Required Environment Assumptions

Before running or validating the frontend, confirm:

- Node.js and npm are installed
- dependencies under `frontend/node_modules` are installed
- the backend API is reachable from the browser
- browser `sessionStorage` is available for token persistence within a session
- the backend is started with the `local` profile
- PostgreSQL is running locally for the backend runtime

## API Base URL Assumption

The current frontend reads:

- `VITE_API_BASE_URL`

from Vite environment configuration.

Therefore one of the following must be true:

- `VITE_API_BASE_URL` points to the backend API origin, or
- the frontend is served where relative canonical API paths resolve correctly

The verified local demo baseline uses:

- `VITE_API_BASE_URL=http://localhost:8080/api`

The current frontend expects canonical paths under:

- `/auth`
- `/users`
- `/closet`
- `/outfits`
- `/recommendations`
- `/posts`
- `/marketplace`
- `/chat`
- `/media`
- `/virtual-tryon`

## Backend Local Profile Assumption

The verified local runtime path assumes backend startup with:

- `SPRING_PROFILES_ACTIVE=local`

This local profile is required for the currently verified local runtime baseline because it enables the current local-only media storage behavior used during frontend flow validation.

## Local Database Assumption

The verified local runtime path assumes a locally reachable PostgreSQL instance for the backend defaults:

- database: `wearhouse_dev`
- user: `dev_user`
- password: `password`

## Local Media Service Assumption

The verified local runtime path uses a local-only backend media storage implementation:

- `LocalDataUrlMediaStorageClient`

Current verified interpretation:

- local runtime does not require S3 or external object storage
- closet upload uses the local-only media storage path
- virtual try-on preview persistence uses the local-only media storage path
- canonical Media API responses remain unchanged at the contract level
- this behavior is local-only and must not be interpreted as production-equivalent object storage behavior

---

# Build Verification Checklist

Before handoff or release-candidate use, confirm:

- the active project root is `frontend/`
- the active app source is `frontend/src`
- `npm install` completes successfully in `frontend/`
- `npm run build` completes successfully in `frontend/`
- no runtime import path still depends on `frontend-app`
- no undocumented API base URL override is required

The current authoritative build signal is:

- `frontend`: `npm.cmd run build`

The current repository-evidenced automated validation signals relevant to frontend safety are:

- `.github/workflows/frontend-build.yml`: `npm ci`, `npm run build`, and a build-output smoke check
- `.github/workflows/backend-api-smoke.yml`: backend startup in CI plus lightweight HTTP smoke checks for `/api` routing and auth assumptions

No repository-evidenced frontend test suite or lint script is currently available to extend this checklist.

---

# Frontend-Backend Integration Checklist

Before treating the frontend as operationally usable against a backend environment, confirm:

- bearer-token authentication works for protected routes
- error responses follow the canonical API error envelope
- IDs and timestamps remain canonical
- no undocumented convenience endpoints are required by the frontend

## Auth And Session

Confirm:

- signup works through `POST /auth/signup`
- login works through `POST /auth/login`
- token refresh works through `POST /auth/refresh`
- session bootstrap works through `GET /users/me`
- profile update works through `PATCH /users/me`

## Closet

Confirm:

- closet list works through `GET /closet/items`
- closet upload works through `POST /closet/items/upload`
- closet detail works through `GET /closet/items/{clothing_item_id}`
- closet update works through `PATCH /closet/items/{clothing_item_id}`
- closet delete works through `DELETE /closet/items/{clothing_item_id}`

## Outfits

Confirm:

- outfit list works through `GET /outfits`
- outfit creation works through `POST /outfits`

## Recommendation

Confirm:

- recommendation generation works through `POST /recommendations/generate`
- recommendation save works through `POST /outfits`
- recommendation feedback works through `POST /recommendations/{recommendation_id}/feedback`

## Virtual Try-On

Confirm:

- preview generation works through `POST /virtual-tryon/previews`
- the returned preview renders from canonical `MediaAsset` fields only

---

# Local Demo PASS Summary

Repository evidence now supports the following local demo summary.

## Result

- result: `PASS`
- validation method:
  - browser flow checks through the running frontend
  - direct API checks where useful for lifecycle and error verification
- verified major flows:
  - Auth
  - Closet
  - Community
  - Recommendation
  - Marketplace
  - Chat
  - Virtual Try-On
- final-state local flow verification did not observe `INTERNAL_SERVER_ERROR` in those major flow paths

## Community

Confirm:

- feed works through `GET /posts`
- post detail works through `GET /posts/{post_id}`
- comment list/create work through canonical comment APIs
- media upload works through `POST /media/upload`

## Marketplace And Chat

Confirm:

- marketplace browse works through `GET /marketplace/items`
- marketplace detail works through `GET /marketplace/items/{marketplace_item_id}`
- marketplace create works through `POST /marketplace/items`
- marketplace update works through `PATCH /marketplace/items/{marketplace_item_id}`
- marketplace delete works through `DELETE /marketplace/items/{marketplace_item_id}`
- contact seller opens chat through `POST /chat/rooms`
- chat room list works through `GET /chat/rooms`
- chat room detail and history work through canonical chat endpoints
- message send works through `POST /chat/messages`

If any one of these checks fails, the frontend must not be treated as safely integrated for that slice.

---

# Known Operational Constraints

## 1. Frontend V1 Scope Is Complete

The current repository state is buildable, broadly aligned, and eligible for a frontend v1 completion claim for the documented scope.

## 2. Minimal Frontend CI Baseline Is Present

The repository now contains backend CI plus a minimal frontend build workflow.

Therefore:

- local build plus local runtime verification remains the stronger frontend integration baseline
- the current automated CI scope is limited to frontend build verification plus lightweight backend API smoke checks
- this checklist must not be used to claim automated frontend test coverage
- this checklist must not be used to claim staged or production release verification

## 3. Community And Marketplace Media Remain Contract-Limited

- non-owned community post media may fall back to placeholders because Media Core v1 keeps `GET /media/{media_asset_id}` owner-only
- marketplace listing imagery remains placeholder-only because canonical marketplace payloads do not expose listing image fields

## 4. Local Media Storage Is Not Production-Equivalent

- the verified local runtime baseline uses `LocalDataUrlMediaStorageClient`
- local closet upload and virtual try-on preview generation therefore do not require external object storage
- this must not be treated as evidence of production object storage readiness

## 5. Prototype-Only Areas Remain Out Of Scope

The following areas remain intentionally out of scope unless documentation changes first:

- favorites
- community search
- customer-service modules
- shipping or order-management flows
- body-profile persistence
- direct AI endpoints

---

# Monitoring, Logging, And Incident Handling

If the frontend is operated in a shared environment with backend services, confirm:

- frontend availability is observable through environment-specific delivery checks
- backend API latency and error metrics are monitored per `docs/08_operations/monitoring.md`
- backend logs remain structured per `docs/08_operations/logging_strategy.md`
- incidents are triaged per `docs/08_operations/incident_response.md`

For frontend-originated issue triage, record:

1. detection time
2. affected screen or workflow
3. whether the issue is frontend-only, backend-only, or integration-related
4. whether auth, media, recommendation, marketplace, chat, or try-on workflows are impacted
5. current mitigation or rollback option
