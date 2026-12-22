# Phase 0 Specification Conflict Register

## Purpose

This document records the Phase 0 specification-conflict resolution work completed before backend implementation.

This document is a development artifact.

It does not override governance, canonical, system, backend, AI, mobile, or feature specifications.

Authoritative behavior remains defined by the repository's specification hierarchy.

---

# Resolution Summary

Phase 0 resolved the documentation conflicts that blocked safe implementation planning for the Community feature slice.

The following source areas were updated:

- docs/MASTER_INDEX.md
- docs/governance/ai_development_contract.md
- docs/system/system_spec.md
- docs/03_backend/authentication.md
- docs/03_backend/backend_architecture.md
- docs/03_backend/service_modules.md
- docs/canonical/api_contract.md
- docs/04_ai/clothing_metadata_schema.md
- docs/04_ai/clothing_analysis.md
- docs/07_features/closet_system.md
- docs/07_features/marketplace_feature.md
- docs/07_features/community_feature.md
- docs/07_features/recommendation_feature.md
- docs/07_features/virtual_tryon_feature.md
- docs/07_features/outfit_feature.md

---

# Conflict Register

## 1. Documentation precedence conflict

Sources:

- docs/MASTER_INDEX.md
- AGENTS.md
- docs/governance/ai_development_contract.md
- docs/governance/ai_code_generation_rules.md
- docs/governance/ai_spec_validation_rules.md

Conflict:

- `docs/MASTER_INDEX.md` used `canonical -> governance`
- AGENTS and governance docs used `governance -> canonical`

Resolution:

- `docs/MASTER_INDEX.md` was aligned to `governance -> canonical -> system -> architecture -> backend -> ai -> mobile -> features -> operations -> development -> ai_safety`

Status:

- resolved

---

## 2. Auth service ownership mismatch

Sources:

- docs/system/system_spec.md
- docs/canonical/service_spec.md
- docs/03_backend/authentication.md
- docs/03_backend/backend_architecture.md
- docs/03_backend/service_modules.md

Conflict:

- system-level docs implied a standalone `Auth Service`
- canonical service ownership defines only `User Service`

Resolution:

- system and backend docs now state that authentication is implemented through internal backend auth modules within the canonical `User Service` boundary

Status:

- resolved

---

## 3. Broken governance reference

Sources:

- docs/governance/ai_development_contract.md

Conflict:

- the document referenced `docs/02_architecture/service_spec.md`, which does not exist

Resolution:

- references were updated to `docs/canonical/service_spec.md`

Status:

- resolved

---

## 4. Recommendation response field mismatch

Sources:

- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/04_ai/recommendation_contract.md

Conflict:

- API response example included `recommended_outfit_ids`, which is not part of the canonical `Recommendation` schema

Resolution:

- the non-canonical response field was removed from the API example

Status:

- resolved

---

## 5. Clothing metadata schema mismatch

Sources:

- docs/04_ai/clothing_metadata_schema.md
- docs/04_ai/clothing_analysis.md
- docs/canonical/canonical_data_schema.md

Conflict:

- AI metadata docs implied persistence of non-canonical or mismatched fields such as `subcategory`
- season naming and category values diverged from canonical values
- `pattern` was described as an enum even though canonical persistence uses `string`

Resolution:

- AI metadata docs now distinguish between canonical persisted fields and transient internal AI attributes
- category and season naming were aligned to canonical values
- `pattern` was redefined as normalized text compatible with canonical `ClothingItem.pattern`

Status:

- resolved

---

## 6. Closet media linkage mismatch

Sources:

- docs/07_features/closet_system.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/api_contract.md

Conflict:

- closet feature docs implied canonical `ClothingItem` to `MediaAsset` identifier linkage
- canonical schema stores clothing imagery through `image_url`

Resolution:

- closet feature docs now describe `image_url` as the canonical persisted image field
- media-processing workflows are treated as backend implementation details unless canonicalized later

Status:

- resolved

---

## 7. Marketplace media modeling ambiguity

Sources:

- docs/07_features/marketplace_feature.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/api_contract.md

Conflict:

- marketplace feature docs implied `MarketplaceItem` image linkage that is not defined in canonical schema

Resolution:

- marketplace docs now state that listing imagery must be resolved through existing canonical references and that `MarketplaceItem` does not define its own media linkage fields

Status:

- resolved

---

## 8. Community lifecycle mismatch

Sources:

- docs/07_features/community_feature.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/api_contract.md

Conflict:

- community feature docs used `removed`
- canonical `Post.status` uses `active | archived | deleted`

Resolution:

- community lifecycle documentation now uses canonical lifecycle values and explicitly states that archival and deletion behavior must follow canonical API definitions

Status:

- resolved

---

## 9. Missing Outfit feature specification

Sources:

- docs/07_features/

Conflict:

- Outfit API and schema existed, but there was no feature-level workflow document

Resolution:

- added `docs/07_features/outfit_feature.md`
- linked recommendation, closet, and virtual try-on docs to the new outfit feature spec

Status:

- resolved

---

## 10. Missing virtual try-on API contract

Sources:

- docs/canonical/api_contract.md
- docs/07_features/virtual_tryon_feature.md

Conflict:

- virtual try-on workflows existed without canonical endpoint, request, response, or retrieval behavior

Resolution:

- added `POST /virtual-tryon/previews`
- defined canonical request rules
- defined canonical `MediaAsset` response behavior
- defined asynchronous retrieval through the existing Media API
- constrained errors to existing canonical error domains

Status:

- resolved

---

# Documentation Update Sequence

The Phase 0 documentation changes were applied in the following order:

1. Align repository-wide authority and broken references.
2. Normalize canonical and system ownership language for authentication.
3. Remove non-canonical API example fields.
4. Align AI metadata contracts with canonical entity persistence rules.
5. Align feature docs to canonical media and lifecycle behavior.
6. Add the missing outfit feature specification.
7. Add the missing virtual try-on API contract.
8. Revalidate Community/Auth implementation prerequisites.

---

# Authenticated User Context Viability

Conclusion:

- authenticated user context is specification-safe for Community APIs

Basis:

- `docs/canonical/api_contract.md` defines bearer-token authentication for protected endpoints
- `docs/03_backend/authentication.md` now explicitly states that protected endpoints derive authenticated user context from validated bearer tokens
- `author_user_id` for posts and `user_id` for comments are documented as backend-derived values, not client-controlled fields

Implication:

- Community Phase 1 and Phase 2 do not require new auth behavior if implementation occurs in a repository that actually contains the backend codebase

---

# Revalidation Outcome

The following Community/Auth prerequisites are now aligned:

- canonical ownership for Community remains `Community Service`
- canonical ownership for authentication-related backend behavior remains within `User Service`
- Community endpoints are canonically defined
- post and comment schemas are canonically defined
- authenticated user derivation is explicit for protected Community operations
- pagination authority remains the `Pagination` section in `docs/canonical/api_contract.md`

No remaining documentation contradiction was found that would block the planned Community Post Core and Community Comments slices.

After that initial revalidation, an additional Community visibility blocker was identified and resolved.

---

## 11. Community visibility scope blocker

Sources:

- docs/canonical/canonical_data_schema.md
- docs/canonical/api_contract.md
- docs/07_features/community_feature.md

Conflict:

- `Post.visibility` included `followers_only`
- Community read APIs required visibility enforcement
- no canonical follower or following entity, ownership model, access rule, or API existed anywhere in the specification

Resolution:

- removed `followers_only` from the canonical `Post Visibility` enum
- restricted Community visibility handling to `public` and `private`
- made read visibility behavior explicit in the API contract:
  - public posts are visible to authenticated users
  - private posts are visible only to the post author
- aligned the Community feature doc to the reduced canonical visibility scope

Status:

- resolved

---

# Implementation Blocker Outside Phase 0

The current repository workspace contains only documentation artifacts and does not contain the implementation directories expected by repository structure rules.

Observed workspace state:

- docs/
- AGENTS.md
- .gitignore
- .vscode/

Missing implementation roots expected by specification:

- backend/
- mobile/
- ai/

Implication:

- Phase 0 is complete in this workspace
- Phase 1 and Phase 2 cannot be implemented here because there is no backend codebase to modify

Next safe step:

- run the Community implementation phases in the actual application repository or add the documented implementation directories and source files before requesting code changes
