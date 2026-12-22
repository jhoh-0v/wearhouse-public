# Project State Lock

## Purpose

This document locks the current repository baseline after backend v1 completion, frontend v1 completion, and the latest verified local end-to-end runtime validation.

It exists to:

- record which leftover artifacts are generated, ignored, or intentionally retained
- confirm the current completion documents that should be treated as the active handoff baseline
- explicitly separate remaining work into the next approved workstreams

This document is a development-layer status lock artifact. It does not authorize new product behavior, schema changes, API changes, or infrastructure claims.

Authoritative behavior still comes from:

- `AGENTS.md`
- `docs/MASTER_INDEX.md`
- `docs/governance/*`
- `docs/canonical/*`
- `docs/03_backend/*`
- `docs/04_ai/*`
- `docs/05_data/*`
- `docs/06_mobile/*`
- `docs/07_features/*`
- `docs/08_operations/*`

If conflicts occur, higher-precedence governance and canonical documents take precedence over this file.

---

## Locked Repository Baseline

### Verified implementation baseline

- Backend v1 is the completed and documented executable baseline.
- Frontend is consolidated under `frontend/`, remains buildable, and covers the documented canonical feature slices in code.
- Frontend remains v1-complete for the documented mobile/frontend scope.
- The repository is now locally runnable end-to-end for the currently implemented major user flows when started with the documented local runtime requirements.
- AI implementation, database-operations hardening, and infrastructure preparation remain separate workstreams.

### Verified local runtime baseline

Repository evidence supports the following local runtime claim:

- result: `PASS`
- validation method: browser flow checks plus direct API checks against the running local backend
- observed final-state major flows:
  - Auth
  - Closet
  - Community
  - Recommendation
  - Marketplace
  - Chat
  - Virtual Try-On
- final-state integration verification did not observe `INTERNAL_SERVER_ERROR` in those major flow paths

Current locked interpretation:

- the backend and frontend can be started locally and exercised end-to-end
- the active implementation is suitable as the local demo baseline
- the local demo baseline is not a production-readiness claim

### Repository evidence checked

- `backend/` contains the executable backend implementation.
- `frontend/` contains the consolidated runnable frontend implementation.
- `ai/` currently contains only `.gitkeep`; no committed AI service implementation baseline exists yet under that directory.
- `database/migrations/` contains the committed relational migration baseline through:
  - `V1__phase1_community_post_core.sql`
  - `V2__phase2_community_comments.sql`
  - `V3__chat_core.sql`
  - `V4__recommendation_core.sql`
  - `V5__media_core_v1.sql`
  - `V6__auth_v1_password_hash.sql`
- `infrastructure/` currently contains only `.gitkeep`; no committed deployment or infrastructure implementation baseline exists yet under that directory.

---

## Handoff Document Consistency

### Backend handoff status

The current backend handoff documents are internally consistent:

- `docs/03_backend/backend_v1_completion_report.md`
- `docs/08_operations/backend_v1_operations_checklist.md`

Current locked interpretation:

- backend v1 is complete
- backend CI evidence is documented
- backend operations guidance exists for the current repository baseline

### Frontend handoff status

The current frontend handoff documents are usable together, with one interpretation rule:

- `docs/06_mobile/frontend_v1_completion_report.md`
- `docs/08_operations/frontend_v1_operations_checklist.md`
- `docs/06_mobile/frontend_alignment_status.md`
- `docs/06_mobile/frontend_rebuild_plan.md`

Current locked interpretation:

- `frontend_v1_completion_report.md` is the current completion baseline
- `frontend_v1_operations_checklist.md` is the current run / verification baseline
- `frontend_alignment_status.md` remains the authoritative inventory of deferred prototype and out-of-scope frontend areas
- `frontend_rebuild_plan.md` remains the implementation sequencing reference

Repository evidence now supports treating the frontend as v1-complete for the documented frontend scope, but not as production-ready.

### Local demo reference documents

The current local demo / handoff interpretation should use these documents together:

- `docs/06_mobile/frontend_v1_completion_report.md`
- `docs/08_operations/frontend_v1_operations_checklist.md`
- `docs/09_development/project_state_lock.md`

Current locked interpretation:

- the frontend completion report records the current evidence-based frontend completion decision
- the frontend operations checklist records the current local runtime requirements and verified flow checklist
- this state lock records the stable repository-wide local demo baseline

---

## Local Runtime Requirements

The current local end-to-end runtime baseline depends on the following verified assumptions:

- backend startup uses the `local` profile
- PostgreSQL is running locally and reachable by the backend
- the frontend Vite environment sets the canonical backend API base URL

### Backend local profile

Verified local runtime commands and behavior require:

- `SPRING_PROFILES_ACTIVE=local`, or equivalent backend startup using `--spring.profiles.active=local`

Current repository evidence for the local runtime path:

- local backend context path is `/api`
- local backend CORS and local-only runtime behavior are exercised through the `local` profile

### Local database requirement

Verified local runtime assumes a reachable PostgreSQL instance with the current local backend defaults:

- database: `wearhouse_dev`
- user: `dev_user`
- password: `password`

### Frontend environment requirement

Verified local runtime assumes:

- `frontend/.env` contains `VITE_API_BASE_URL=http://localhost:8080/api`

### Local media service behavior

Verified local runtime uses a local-only media storage implementation:

- backend local profile activates `LocalDataUrlMediaStorageClient`
- local runtime does not require S3 or external object storage for media persistence
- this local-only storage path is used for:
  - closet upload
  - virtual try-on preview generation
- this local-only behavior does not change canonical API shapes, canonical `MediaAsset` ownership, or canonical endpoint contracts

This repository state should therefore be interpreted as:

- canonically aligned at the API surface
- locally runnable without production-equivalent object storage
- not evidence of production media configuration

---

## Artifact Classification

### Deleted generated artifacts

The following generated artifacts are cleanup-only outputs and should not remain in the repository working baseline:

- root-level `backend-test-reports-run*/`
- root-level `backend-test-reports-run*.zip`
- `frontend/build/`

### Ignored generated artifacts

The following paths are now part of the ignore baseline to prevent accidental recommit of generated outputs:

- `frontend/build/`
- `backend-test-reports-run*/`
- `backend-test-reports-run*.zip`

### Transitional artifacts cleanup status

The following previously retained transitional frontend artifacts have now been cleaned up from the local working baseline because they are not part of the active runtime, are not tracked implementation files, and are not referenced by the active frontend build path:

- `frontend/App.js`
- `frontend/README.md`
- `frontend/merge_frontend-app_code.txt`

---

## Explicit Deferred And Out-Of-Scope Areas

### Mobile / frontend

No further frontend feature work is required for the current frontend v1 completion claim.

Ongoing frontend maintenance notes include:

- keeping frontend completion and operations documents internally consistent
- continued de-scope enforcement for unsupported prototype areas
- preserving the verified local demo baseline unless a separately approved workstream changes it

Historical prototype areas that have already been removed from the active frontend and must remain out of scope include:

- `frontend/src/api/ai_api.ts`
- `frontend/src/components/recommendation/AIRecommendation.tsx`
- `frontend/src/components/recommendation/VirtualFitting.tsx`
- `frontend/src/components/secondhand/SecondHandList.tsx`
- `frontend/src/components/secondhand/ProductRegistration.tsx`
- `frontend/src/components/community/PostSearch.tsx`
- `frontend/src/components/closet/CalendarCloset.tsx`
- `frontend/src/components/mypage/CustomerService.tsx`
- `frontend/src/components/mypage/ProfileManagement.tsx`
- `frontend/src/components/mypage/AccountManagement.tsx`

### AI

AI specifications are present under `docs/04_ai/`, but the repository does not yet contain a committed AI service implementation baseline under `ai/` beyond `.gitkeep`.

Current locked interpretation:

- AI implementation remains a separate workstream
- AI quality hardening remains a separate workstream
- no direct client-to-AI behavior may be introduced during frontend cleanup

### Database operations

The repository contains a committed migration baseline under `database/migrations/`, but no broader database-operations implementation surface beyond that baseline.

Current locked interpretation:

- schema evolution must continue through canonical docs first, then migrations
- database operational hardening remains separate from the current cleanup pass
- no additional database-operations completion claim is supported by current repository evidence

### Infrastructure

Operations and deployment documents exist, but the repository does not yet contain a committed infrastructure implementation baseline under `infrastructure/` beyond `.gitkeep`.

Current locked interpretation:

- infrastructure / deployment preparation remains a later workstream
- cleanup / state-locking must not be treated as deployment readiness
- no production deployment readiness claim is supported by the current repository evidence

---

## Known Non-Blocking Limitations

The following limitations remain verified but do not block the current local demo baseline:

- marketplace listing imagery remains limited by the canonical marketplace payload, so the frontend continues to use placeholder-style presentation instead of inventing listing image fields
- community media rendering remains constrained by canonical Media Core ownership rules, so non-owned post media may still fall back to placeholders
- frontend validation evidence remains narrower than backend validation evidence because the repository currently includes only minimal frontend CI build verification, lightweight backend API smoke validation, and no automated frontend test layer
- local media storage is not production-equivalent because the `local` profile uses `LocalDataUrlMediaStorageClient` instead of external object storage

---

## Recommended Next Task

After this state update, the next safe priority is outside frontend v1 feature completion.

Recommended next task:

- keep the frontend in maintenance mode for the locked v1 scope unless a separately approved follow-up workstream is opened
