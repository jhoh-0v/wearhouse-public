# Frontend V1 Completion Report

## Document Purpose

This document records the frontend v1 completion decision and the current verified local demo/runtime state for the current repository state.

It is based on:

- the active frontend implementation under `frontend/`
- the authoritative documentation under `docs/`
- the current frontend alignment audit
- the current local build validation baseline

This document is a handoff and completion artifact only.

It does not redefine:

- canonical entities
- canonical APIs
- service ownership
- deployment readiness

Authoritative behavior remains defined by:

- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`
- `docs/06_mobile/screen_spec.md`
- `docs/07_features/*`

If conflicts occur, higher-precedence canonical and governance documents take precedence.

---

# Current Frontend V1 Completion Status

Frontend v1 is **complete** for the current repository state.

The frontend is buildable and the active runtime covers the documented canonical frontend feature slices, including the previously missing explicit save-recommended-outfit workflow on the recommendation result screen.

## Completion decision

- decision: `v1 complete`

## Completion evidence

- `docs/07_features/recommendation_feature.md` documents an explicit "Save Recommended Outfit" workflow
- that workflow requires the mobile client to send an outfit creation request after a user chooses to save a recommendation
- the current `frontend/src/components/recommendation/RecommendationScreen.tsx` implements:
  - recommendation generation
  - recommendation result rendering
  - recommendation save-to-outfit through canonical `POST /outfits`
  - recommendation feedback submission
- the save action sends only canonical outfit fields:
  - `name`
  - `description`
  - `clothing_item_ids`

Because the previously missing documented mobile flow is now present in the active runtime, repository evidence supports a `v1 complete` frontend claim for the current scope.

---

# Local Demo PASS Summary

Repository evidence now also supports a local end-to-end frontend/runtime PASS summary for the active major flows.

## Local demo result

- result: `PASS`
- validation method:
  - browser flow verification through the running frontend
  - direct API checks against the running local backend where useful for error-path and lifecycle confirmation
- verified major flows:
  - Auth
  - Closet
  - Community
  - Recommendation
  - Marketplace
  - Chat
  - Virtual Try-On
- final-state verification did not observe `INTERNAL_SERVER_ERROR` in those major flow paths

## Local runtime interpretation

- the frontend and backend are locally runnable end-to-end
- the frontend can be used as the active local demo client for the documented canonical scope
- this remains a local-development baseline only, not a staging or production readiness claim

---

# Implemented Scope

Repository evidence confirms active canonical frontend flows for the following areas.

## App Foundation

- consolidated runnable frontend project under `frontend/`
- active source of truth under `frontend/src`
- root navigation limited to:
  - `Home`
  - `Closet`
  - `Outfits`
  - `Community`
  - `Marketplace`
  - `Profile`
- canonical auth and session handling through:
  - `POST /auth/signup`
  - `POST /auth/login`
  - `POST /auth/refresh`
  - `GET /users/me`

## Closet

- clothing upload through `POST /closet/items/upload`
- clothing list through `GET /closet/items`
- clothing detail through `GET /closet/items/{clothing_item_id}`
- clothing edit through `PATCH /closet/items/{clothing_item_id}`
- clothing delete through `DELETE /closet/items/{clothing_item_id}`

## Outfits

- outfit list through `GET /outfits`
- outfit creation through `POST /outfits`
- outfit detail rendered from canonical list data plus closet item lookups

## Recommendation

- recommendation generation through `POST /recommendations/generate`
- recommendation result rendering from canonical `recommended_item_ids`
- recommendation save through `POST /outfits`
- recommendation feedback through `POST /recommendations/{recommendation_id}/feedback`

## Virtual Try-On

- preview generation through `POST /virtual-tryon/previews`
- preview rendering from the returned canonical `MediaAsset` only

## Community

- community feed through `GET /posts`
- post detail through `GET /posts/{post_id}`
- comment list/create through canonical comment APIs
- post creation through `POST /media/upload` plus `POST /posts`

## Marketplace And Chat

- marketplace browse through `GET /marketplace/items`
- marketplace detail through `GET /marketplace/items/{marketplace_item_id}`
- marketplace create through `POST /marketplace/items`
- marketplace update through `PATCH /marketplace/items/{marketplace_item_id}`
- marketplace logical remove through `DELETE /marketplace/items/{marketplace_item_id}`
- contact seller through `POST /chat/rooms`
- chat room list through `GET /chat/rooms`
- chat room detail and message history through canonical chat APIs
- message send through `POST /chat/messages`

## Profile

- authenticated profile display through `GET /users/me`
- profile editing through `PATCH /users/me`
- editable fields limited to canonical mutable `User` fields only

---

# Recent Mobile UI Handoff Addendum

This section records the current mobile/frontend handoff state for the latest
screen-level UI work. It is a handoff note only and does not redefine canonical
schemas, APIs, service ownership, or feature scope.

## Completed Work

### Home Tab

- Quick navigation cards are arranged in two columns for the iPhone 13 mini
  target width.
- Three style tip messages are randomly shown on each app launch.
- The guidance card with the Korean copy "원하는 스타일을 더 채워보세요" has
  been removed.

### Profile Tab

- Registered clothing count is connected to `GET /closet/items`
  `pagination.total_items`.
- Registered outfit count and activity outfit count are connected to
  `GET /outfits` `pagination.total_items`.
- Numeric dashboard values are displayed as bare numbers, without Korean unit
  suffixes such as 벌, 회, or 개.
- Style score, preferred brand, preferred color, likes, and today's outfit remain
  unconnected because the required APIs are not defined yet.

### Community Tab

- Feed image overlay copy such as "스타일 공유", "오늘의 룩", and post title
  overlays has been removed.
- Post detail shows the edit button only to the post author.
- The edit button is positioned at the top-right of the post card.
- Post editing uses the existing canonical `PATCH /posts/{post_id}` endpoint.
- Backend author-only update protection has been confirmed through
  `POST_UPDATE_FORBIDDEN` validation.
- Comment counts are displayable without an API addition by using
  `GET /posts/{post_id}/comments` `pagination.total_items`.
- Other authors' nickname and profile image are now connected through the
  documented `GET /users/{user_id}/public-profile` public profile API.
- Other users' public active post images are now renderable because
  `GET /media/{media_asset_id}` allows authenticated reads for media referenced
  by active public posts.
- Post authors can delete their own posts through the documented
  `DELETE /posts/{post_id}` logical deletion API.
- Comment authors can long-press their own comments for 3 seconds to edit or
  delete them through documented comment mutation APIs.

### Virtual Try-On

- The bottom "옷장 기반 피팅" card has been removed.
- Preview cards no longer expose internal metadata such as `active`, `id`,
  `mime_type`, file size, and `created_at`.

### Closet And Outfit

- Outfit creation closet item display has been revised away from raw
  placeholder-like values such as `gray/top` and toward available user-facing
  input/display values.
- Outfit creation item labels show category and season instead of IDs.
- Closet detail history card has been removed.
- Closet detail registered/updated date display has been adjusted.
- Closet upload supports multi-image selection and preview.
- Closet upload supports per-photo category and season selection flow.
- Camera capture button and capture guidance popup have been added.

## Items Requiring Additional Specification Or API Work

### Community Likes

- Community likes are now part of the canonical community contract.
- `PostLike` is a canonical Community Service entity.
- Post feed/detail responses may include documented transport-only
  `like_count` and `liked_by_me` fields derived from `PostLike`.
- Like and unlike are handled through:
  - `POST /posts/{post_id}/like`
  - `DELETE /posts/{post_id}/like`

### Comment Count Beside Comment Icon

- Post feed/detail responses now include documented transport-only
  `comment_count` derived from canonical `Comment` records.
- The UI should use `Post.comment_count` for feed/detail summary display and
  still fetch `GET /posts/{post_id}/comments` when it needs the actual comment
  list.

### Profile Dashboard

- `GET /users/me/dashboard` is now documented for authenticated profile
  dashboard summary values.
- Current documented values include closet count, outfit count, post count,
  marketplace item count, received like count, preferred brand/color, and latest
  outfit title.
- These values are calculated by backend aggregation and rendered by mobile, not
  computed as backend business logic inside the mobile client.
- The Profile tab cards "Style Score & Analysis" and "Smart Curation & Activity"
  need explicit specification before they can be treated as functional cards.
- Required specification decisions for "Style Score & Analysis" include:
  - score range, calculation owner, and refresh timing
  - analysis summary text, style keywords/tags, and nullable or empty states
  - whether the data is returned from `GET /users/me/dashboard` or a separate
    documented endpoint
- Required specification decisions for "Smart Curation & Activity" include:
  - which backend-owned metrics are shown, such as recommendation count,
    today's outfit, monthly outfit count, like count, or activity count
  - whether curation entries reference existing canonical entities such as
    `Recommendation`, `Outfit`, or `ClothingItem`
  - response DTO shape, pagination or item limit, and empty/loading/error states
- Mobile should only render these card values from documented backend aggregate
  data and must not compute scores, rankings, or curation business logic locally.

### Closet Item Title

- The current branch adds a nullable canonical `ClothingItem.title` field.
- Mobile closet cards, detail editing, outfit creation, recommendation result
  display, virtual try-on item selection, and marketplace closet-item selection
  should show `title` first and fall back to metadata-derived labels when absent.
- Blank-only title input is normalized to `null` by backend behavior.

## Recent Validation Notes

- Reported recent validation after related mobile changes:
  - `npx.cmd tsc --noEmit`
  - `npm.cmd run lint`
- Current repository-evidenced validation for this handoff update:
  - `backend`: `gradlew.bat compileJava compileTestJava`
  - `backend`: `gradlew.bat test --tests modules.media.service.MediaServiceTest`
  - `mobile`: `npx.cmd tsc --noEmit`
  - `mobile`: `npm.cmd run lint`
  - `frontend`: `npm.cmd run build`

## Recommended Next Work Priority

1. Community comment count beside the comment icon: possible without API
   addition through existing comments pagination.
2. Community heart/likes: implement only after canonical specification and API
   updates.
3. Profile dashboard enhancement: design and document a dashboard API before
   connecting the UI.
4. Closet item title field: verify merged backend/mobile branches are using the
   canonical `ClothingItem.title` field rather than local-only display names.

---

# Canonical Alignment Statement

The audited frontend is canonically aligned in these respects:

- active requests use documented endpoints only
- active request bodies are limited to documented canonical fields
- active responses are consumed through canonical transport envelopes and entity shapes
- root navigation does not introduce undocumented top-level sections
- session persistence is limited to browser `sessionStorage` token handling
- direct client-to-AI endpoints are not present in the active runtime path
- removed prototype screens are not reachable from the active runtime

This report does not authorize:

- undocumented endpoints
- undocumented fields
- hidden client-side schema extensions
- frontend-owned business logic beyond presentation and request assembly

---

# Validation Baseline

The current repository evidence for frontend validation includes local build verification plus local runtime flow verification.

Confirmed validation:

- `frontend`: `npm.cmd run build`
- browser validation of the major runtime flows against the running local backend
- direct API checks used to confirm auth lifecycle and selected integration behavior

Current repository-evidenced scripts:

- `npm run dev`
- `npm run build`

The current repository state now includes:

- a minimal frontend build CI workflow for dependency installation and build verification
- a lightweight backend API smoke workflow for backend startup plus `/api` routing and auth checks

No repository-evidenced frontend automated test suite or frontend lint script is present in the current repository state.

---

# Local Runtime Requirements

The verified local demo baseline assumes the following runtime configuration:

- backend started with `SPRING_PROFILES_ACTIVE=local`, or equivalent `--spring.profiles.active=local`
- PostgreSQL reachable locally for the backend runtime
- frontend environment variable `VITE_API_BASE_URL=http://localhost:8080/api`

## Local media behavior

Verified local runtime behavior uses a local-only Media Service storage implementation:

- active local media storage client: `LocalFileMediaStorageClient`
- active profile requirement: `local`
- local runtime does not require S3 or external object storage
- local uploaded media is exposed through backend-relative `/media/local/{file_name}` paths
- local `/media/local/{file_name}` image reads are unauthenticated so React Native image rendering can fetch them
- local-only media storage is used for:
  - closet upload
  - virtual try-on preview persistence

This local media behavior does not change:

- canonical request shapes
- canonical response envelopes
- canonical `MediaAsset` ownership rules
- canonical endpoint contracts

---

# Non-Blocking Limitations

The following limitations remain known, but they do not block the completion decision above.

## 1. Community Media Rendering Is Contract-Limited

- canonical community payloads expose `media_asset_ids`
- Media Core v1 keeps `GET /media/{media_asset_id}` owner-only
- non-owned post media may therefore fall back to placeholders rather than rendered images

## 2. Marketplace Listing Imagery Is Contract-Limited

- canonical `MarketplaceItem` payloads do not expose listing image fields
- marketplace screens therefore keep placeholder imagery instead of inventing media fields

## 3. Validation Evidence Is Narrower Than Backend V1

- frontend validation now includes minimal CI build verification, lightweight backend API smoke validation, plus local-build and local-runtime evidence
- repository-evidenced CI coverage is limited to dependency installation, build verification, build-output smoke checks, and lightweight backend API smoke checks
- no repository evidence supports automated frontend test coverage
- no repository evidence supports staging or production verification

## 4. Local Media Storage Is Runtime-Only

- the local profile uses `LocalFileMediaStorageClient`
- this keeps local closet upload, profile image upload, and virtual try-on preview flows runnable without external object storage while avoiding relational persistence of image binary data
- this is not production-equivalent storage behavior

---

# Handoff Note

The frontend should currently be treated as:

- buildable
- canonically aligned for the implemented slices
- eligible for a `v1 complete` claim for the documented frontend scope

No additional frontend feature implementation is required for the current v1 completion claim. Future work should remain limited to separately approved scopes or non-blocking validation hardening.
