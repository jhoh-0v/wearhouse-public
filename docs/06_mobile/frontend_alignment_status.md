# Frontend Alignment Status

## Purpose

This document preserves the current frontend audit state for WearHouse so future sessions can resume from a documented baseline instead of prior chat context.

This document is a mobile-layer alignment status artifact. It does not authorize new behavior and does not redefine canonical entities, APIs, or workflows.

Authoritative sources remain:

- `docs/MASTER_INDEX.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`
- `docs/06_mobile/app_architecture.md`
- `docs/06_mobile/navigation_structure.md`
- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/state_management.md`
- `docs/06_mobile/ui_component_guidelines.md`
- `docs/07_features/closet_system.md`
- `docs/07_features/outfit_feature.md`
- `docs/07_features/recommendation_feature.md`
- `docs/07_features/community_feature.md`
- `docs/07_features/marketplace_feature.md`
- `docs/07_features/chat_feature.md`
- `docs/07_features/virtual_tryon_feature.md`

If conflicts occur, governance and canonical specifications take precedence over this document.

---

## Audit Scope

### Audited frontend surface

- `frontend/` is the active consolidated frontend project.
- `frontend/src` is the effective implemented frontend audited in the current state.

### Owning layer

- Mobile / frontend layer

### Persistence impact

- This document records audit status only.
- No persistent schema or API behavior is changed by this document.

### AI validation relevance

- AI-related frontend flows were checked for compliance with backend-orchestrated AI requirements.
- Direct client-to-AI patterns remain non-compliant unless explicitly authorized by canonical API and feature specs.

---

## 1. Current Frontend Status Summary

### Overall alignment level

The current implemented frontend is **substantially aligned and now v1-complete** against the documented WearHouse specification baseline.

The active frontend now includes canonical auth, canonical profile editing, closet upload/list/detail, outfit list/detail/create, recommendation generation/result/save/feedback, virtual try-on preview, community feed/post flows, marketplace CRUD, and marketplace chat flows.

### Major status notes

- active production navigation is correctly limited to `Home`, `Closet`, `Outfits`, `Community`, `Marketplace`, and `Profile`
- the current recommendation runtime path now exposes the explicit save-recommended-outfit workflow described in `docs/07_features/recommendation_feature.md` through canonical `POST /outfits`
- unsupported account-management surfaces remain intentionally isolated because the current canonical profile API documents only `GET /users/me` and `PATCH /users/me`
- frontend build validation exists and the repository now includes minimal frontend build CI plus lightweight backend API smoke validation, but there is still no repository-evidenced automated frontend test suite

---

## 2. Screen Classification

Screen names below refer to the currently implemented frontend in `frontend/src`.

### Keep (visual only)

No screen is currently confirmed as spec-aligned enough to keep without rework.

Visual fragments may still be reusable during rebuild, but no current screen should be treated as ready for direct production wiring.

### Rewire (data/flow mismatch)

These screens broadly match a documented domain or screen intent, but require data, API, and flow correction.

Where a screen has already been advanced by later rebuild work, its current status is noted inline so this section remains usable as a live handoff artifact rather than a frozen pre-rebuild audit.

#### Login / auth entry

- `components/LoginPage.tsx`

Current status:

- active auth flow uses canonical `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh`, and `GET /users/me`
- root session handling is bearer-token based and no longer depends on a `localStorage` login flag
- auth entry remains implemented through `components/LoginPage.tsx` plus the authenticated root shell in `App.tsx`

#### Home screen

- `App.tsx` inline home content

Current status:

- the old local-summary `components/HomePage.tsx` prototype has been removed from the active source tree
- the active Home surface is limited to canonical authenticated-session display and documented root navigation
- undocumented aggregate counters and local profile-derived summaries are no longer used in the active runtime path

#### Closet item registration

- `components/closet/ItemRegistration.tsx`

Current status:

- rewired in Phase 2 to canonical `POST /closet/items/upload`
- optional inputs are limited to canonical `category` and `season`
- local-only persistent creation state was removed
- the upload flow now returns to a closet area that includes a separate Clothing Item Detail screen flow

#### Closet item list and detail

- `components/closet/ItemList.tsx`

Current status:

- rewired in Phase 2 to canonical `GET /closet/items`
- delete now uses canonical `DELETE /closet/items/{clothing_item_id}`
- local sample data and `localStorage` usage were removed from the list flow
- item detail is now a separate screen flow using:
  - `GET /closet/items/{clothing_item_id}`
  - `PATCH /closet/items/{clothing_item_id}`
  - `DELETE /closet/items/{clothing_item_id}`

#### Recommendation screen

- removed prototype: `components/recommendation/AIRecommendation.tsx`

Current note:

- this file has been removed from the active source tree during cleanup
- canonical recommendation generation and feedback are now implemented through:
  - `frontend/src/components/recommendation/RecommendationScreen.tsx`
  - `frontend/src/api/recommendations.ts`
- the active recommendation flow is entered from the Home screen and uses:
  - `POST /recommendations/generate`
  - `POST /outfits`
  - `POST /recommendations/{recommendation_id}/feedback`
  - existing closet item reads to resolve returned `recommended_item_ids`
- request inputs are limited to canonical `Recommendation.context` fields only:
  - `occasion`
  - `weather_condition`
  - `temperature_celsius`
  - `preferred_style`
  - `excluded_item_ids`
  - `source_outfit_id`
- result rendering now displays canonical `recommended_item_ids` and resolves item details through existing closet APIs instead of duplicating clothing item schema
- feedback UI is limited to canonical `feedback_type` values:
  - `like`
  - `neutral`
  - `dislike`
- the current runtime now exposes an explicit save-recommended-outfit action from the recommendation result screen and sends only canonical outfit fields:
  - `name`
  - `description`
  - `clothing_item_ids`
- no local recommendation storage, coord-book flow, custom collections, or direct AI client calls exist in the active runtime path
- the historical issue bullets below are retained only as audit context for why the prototype was removed

Issues:

- uses local mock recommendation generation
- does not call `POST /recommendations/generate`
- renders recommended item names instead of canonical `recommended_item_ids`-driven results
- feedback flow does not align to `POST /recommendations/{recommendation_id}/feedback`
- local “coord book” state is undocumented

#### Community feed

- `components/community/CommunityList.tsx`

Current status:

- rewired in Phase 2 to canonical `GET /posts`
- mock feed data and invented reaction behavior were removed
- media rendering remains constrained by the documented Media Core access contract, so unresolved assets fall back to placeholders instead of invented public image fields

#### Community post creation

- `components/community/PostCreate.tsx`

Current status:

- rewired in Phase 2 to canonical `POST /media/upload` plus `POST /posts`
- request payload now uses canonical post fields only
- local draft publishing behavior was removed

#### Community post detail

- `components/community/PostDetail.tsx`

Current status:

- rewired in Phase 2 to canonical `GET /posts/{post_id}`
- comments now use canonical `GET /posts/{post_id}/comments` and `POST /posts/{post_id}/comments`
- undocumented likes and comment-like mutations were removed

#### My page shell

- removed prototype: `components/mypage/MyPage.tsx`

Current status:

- the old localStorage-driven profile shell was removed from the active source tree during cleanup
- the active Profile root uses canonical authenticated user data rendered from `GET /users/me`
- the active profile form is limited to documented `PATCH /users/me` fields only

#### Account management

- removed prototype: `components/mypage/AccountManagement.tsx`

Current status:

- the non-canonical account-management prototype was removed from the active source tree during cleanup
- canonical profile editing is now implemented through `PATCH /users/me`
- immutable account fields remain read-only and unsupported account-management actions stay isolated from the active runtime path

### Redesign (invalid or out-of-scope)

These screens are not just unwired. Their current behavior is outside the documented scope, built on invalid contracts, or structurally mismatched to spec.

#### App root and navigation shell

- `App.tsx`

Current status:

- root navigation labels now match the documented main areas
- canonical auth/session handling is active in the root shell
- Community, Closet, Outfit, and Marketplace root areas are now functional rebuild slices
- remaining deferred areas still remain outside the current rebuild scope

#### Calendar closet

- removed prototype: `components/closet/CalendarCloset.tsx`

Current status:

- removed from the active source tree during cleanup because the feature is undocumented and local-state-only

#### Virtual fitting / try-on

- removed prototypes:
  - `components/recommendation/VirtualFitting.tsx`
  - `api/ai_api.ts`

Current status:

- removed from the active source tree during cleanup because the implementation used direct client-to-AI style calls and undocumented body-profile persistence
- canonical virtual try-on is now implemented through:
  - `frontend/src/components/virtual-tryon/VirtualTryOnScreen.tsx`
  - `frontend/src/api/virtualTryOn.ts`
- the active flow uses:
  - `POST /virtual-tryon/previews`
  - `GET /closet/items`
  - `GET /outfits`
- request payloads are limited to:
  - `clothing_item_ids`
  - `source_outfit_id`
- preview rendering uses the returned canonical `MediaAsset` fields only, including backend-managed signed `storage_url`
- body-photo uploads, `body_reference_media_asset_id`, direct AI calls, and prototype avatar/body-profile flows remain out of scope

#### Community search

- removed prototype: `components/community/PostSearch.tsx`

Current status:

- removed from the active source tree during cleanup because no canonical community search API is documented

#### Marketplace combined screen

- removed prototype: `components/secondhand/SecondHandList.tsx`

Current status:

- removed from the active source tree during cleanup because Marketplace and Chat now exist as separate canonical runtime flows
- undocumented favorites and merged local chat state are no longer present in the active runtime path

#### Marketplace product registration

- removed prototype: `components/secondhand/ProductRegistration.tsx`

Current status:

- removed from the active source tree during cleanup because it duplicated closet metadata and did not align with canonical marketplace listing rules
- canonical marketplace creation is now implemented through a dedicated create flow that references an existing `clothing_item_id`
- active marketplace create/update/delete flows remain limited to canonical `MarketplaceItem` fields only

#### Profile management

- removed prototype: `components/mypage/ProfileManagement.tsx`

Current status:

- removed from the active source tree during cleanup because it bundled multiple out-of-scope account and commerce areas

#### Customer service

- removed prototype: `components/mypage/CustomerService.tsx`

Current status:

- removed from the active source tree during cleanup because FAQ and support-chat flows are undocumented in the current spec

### Missing (required by spec but not implemented)

These screen flows are documented in the mobile and feature specs but are currently missing as proper implementations.

#### Outfit screens

Required by spec:

- Outfit List Screen
- Outfit Detail Screen
- Outfit Creation Screen

Current status:

- implemented in Phase 3A as canonical outfit screens
- Outfit List uses `GET /outfits`
- Outfit Creation uses `POST /outfits`
- Outfit Detail is rendered from canonical `Outfit` list data plus canonical closet item lookups because the current canonical API does not document `GET /outfits/{outfit_id}`
- outfit edit remains deferred because the current canonical API does not document an outfit update endpoint

#### Marketplace item detail

Required by spec:

- Marketplace Item Detail Screen

Current status:

- completion status: completed
- implemented in Phase 3B as a canonical detail flow
- detail uses `GET /marketplace/items/{marketplace_item_id}`
- Marketplace root browse now uses `GET /marketplace/items` to enter detail
- listing media remains a placeholder because canonical marketplace payloads do not expose listing image fields in the current documented API

#### Chat room list and chat room

Required by spec:

- Chat Room List Screen
- Chat Room Screen

Current status:

- Chat Room List completion status: completed
- Chat Room completion status: completed
- implemented in Phase 3B as proper chat API-driven screens
- chat room list uses `GET /chat/rooms`
- chat room uses:
  - `GET /chat/rooms/{chat_room_id}`
  - `GET /chat/rooms/{chat_room_id}/messages`
  - `POST /chat/messages`
- Marketplace Detail opens chat only through canonical `POST /chat/rooms`

#### Clothing item detail

Required by spec:

- Clothing Item Detail Screen

Current status:

- completion status: completed
- implemented as a separate closet screen flow in Phase 3C
- uses:
  - `GET /closet/items/{clothing_item_id}`
  - `PATCH /closet/items/{clothing_item_id}`
  - `DELETE /closet/items/{clothing_item_id}`
- edit form is limited to canonical `ClothingItem` fields only

#### Recommendation result flow

Required by spec:

- Recommendation Result Screen

Current status:

- completion status: completed
- implemented as a Home-linked canonical recommendation flow
- uses:
  - `POST /recommendations/generate`
  - `POST /recommendations/{recommendation_id}/feedback`
  - existing closet item reads to resolve `Recommendation.recommended_item_ids`
- request payload is limited to canonical `Recommendation.context` fields only
- feedback UI no longer uses prototype star-rating or invented scoring
- recommendation data remains session-only UI state and does not create outfits automatically

---

## 3. Major Systemic Issues

### localStorage misuse

The active frontend runtime path no longer uses `localStorage` as an authoritative store for domain data.

Historical prototype files previously used `localStorage` for:

- login state
- profile fields
- closet items
- calendar entries
- marketplace favorites
- marketplace chats
- recommendation-related temporary saves
- virtual fitting body-related values

Those prototype files were removed from `frontend/src` during cleanup. Active session persistence is now limited to session-token handling in `sessionStorage`, and active domain data flows are backend-driven for the implemented screens.

Active recommendation state now follows the same rule:

- recommendation generation results and feedback selection are kept only in in-memory screen state
- no local recommendation history, coord book, or custom collection persistence exists in the active runtime path

### Non-canonical fields and entity drift

Historical prototype surfaces invented fields and shapes not authorized by canonical schema, including patterns such as:

- closet item `colors[]`, `seasons[]`, `comment`, local `image`
- marketplace item `images`, `seller`, local status labels, favorites state
- community post `likes`, `comments`, `tags` as if canonical post fields
- account fields such as `phone`, `birth`, `bodyType`

Those prototype surfaces have been removed from the active source tree. Remaining frontend work must continue using only documented canonical fields and enums.

### Direct AI calls and non-canonical AI endpoints

Historical prototype code included direct calls to non-canonical endpoints:

- `/mannequin/generate`
- `/vton`

Those files have now been removed from the active source tree. The rule remains:

- mobile must not call AI systems directly
- AI workflows must remain backend-orchestrated
- client-visible try-on and recommendation flows must use canonical backend APIs only

### Undocumented features

The historical prototype frontend included feature areas not authorized by current spec, including:

- calendar closet diary
- favorites
- community likes and comment likes
- community search
- customer service module
- order history and shipping management
- address book
- purchase confirmation and refund flows
- local recommendation scrapbook / coord book
- body-profile-style persistent inputs for try-on

The corresponding prototype files have now been removed from the active source tree or isolated from the active runtime path. These areas must not be treated as valid application scope without prior specification updates.

---

## 4. Required Fixes (High Level)

### Auth and session handling

- replace mock auth and `localStorage` login gate with canonical auth flow
- implement `POST /auth/signup`, `POST /auth/login`, and `POST /auth/refresh`
- use bearer-token-backed authenticated requests for protected endpoints
- source profile data from `GET /users/me`

### API integration alignment

- rewire every persistent screen to canonical backend APIs
- use backend as source of truth for closet, recommendations, community, marketplace, chat, and profile
- remove local domain persistence patterns except temporary UI state

### Enum and value handling

- map all selectable values to canonical enums only
- use canonical clothing categories and seasons
- use canonical marketplace condition and status values
- stop using UI-defined Korean labels as storage values unless explicitly mapped from canonical enum values

### State management direction

- local state should be limited to presentation state, form state, loading state, and temporary client interaction state
- persistent domain state should come from API responses and mutations
- derived UI models are allowed only if canonical fields remain the underlying authority

---

## 5. Recommended Rebuild Phases

### Phase 1: app root and auth

Goals:

- rebuild app shell around documented root navigation
- implement canonical auth/session flow
- establish authenticated network layer and token refresh handling
- remove `localStorage`-based login truth

Expected result:

- canonical entry path
- correct tab structure
- protected requests can be made through backend APIs

### Phase 2: core screens

Goals:

- rewire Home, Closet, Recommendation, Community, Marketplace, and Profile to canonical APIs
- remove non-canonical field usage
- ensure error handling follows canonical API error structure

Priority order:

1. profile via `GET /users/me` and `PATCH /users/me`
2. closet list/create/detail/delete flows
3. recommendation generate and feedback flows
4. community feed/detail/comment/create flows
5. marketplace list/create/detail/manage flows

### Phase 3: missing screens

Goals:

- implement documented but missing screens and flows

Priority additions:

- Outfit List Screen
- Outfit Detail Screen
- Outfit Creation Screen
- Marketplace Item Detail Screen
- Chat Room List Screen
- Chat Room Screen
- proper Clothing Item Detail Screen

### Phase 4: cleanup

Goals:

- remove deprecated local-only flows
- remove undocumented screens
- normalize enum mapping and request/response adapters
- eliminate placeholder/mock data still present after API rewiring

---

## 6. Phase 1 Progress Update

### Update date

- 2026-03-20

### Phase 1 implementation status

Phase 1 has materially advanced in the current frontend rebuild.

The current implemented delta is:

- `frontend/src/App.tsx` was redesigned into a Phase-1-only root shell aligned to the documented root navigation:
  - Home
  - Closet
  - Outfits
  - Community
  - Marketplace
  - Profile
- `frontend/src/components/LoginPage.tsx` was rewired away from mock login behavior and now submits canonical auth payloads only
- new frontend-only auth/session helpers were added under:
  - `frontend/src/api/http.ts`
  - `frontend/src/api/auth.ts`
  - `frontend/src/session/tokenStorage.ts`
- the runnable `frontend/` package now contains the implemented source directly under `frontend/src`
- `frontend/src/main.tsx` is the active app entrypoint and no longer bridges into another project tree
- `frontend/vite.config.ts` continues to resolve the consolidated frontend source directly from `frontend/src`

### What is now aligned

- root navigation labels now match the documented main sections
- auth uses canonical endpoints only:
  - `POST /auth/signup`
  - `POST /auth/login`
  - `POST /auth/refresh`
  - `GET /users/me`
- root session truth no longer depends on a `localStorage` login flag
- bearer-token session handling exists in the root/session layer
- authenticated profile bootstrap now uses the canonical `User` payload shape from `GET /users/me`
- the root shell no longer routes users into the previous non-canonical secondhand naming or Phase-1-irrelevant prototype flows

### What remains intentionally out of scope after this update

- Phase 2 and later screens remain unreworked
- non-root prototype files still contain local-only state and non-canonical flows
- direct AI and other undocumented flows remain present in deferred files until later cleanup phases

### Validation recorded for this update

- `frontend`: `npm.cmd install`
- `frontend`: `npm.cmd run build`

---

## 6A. Phase 2 Progress Update

### Update date

- 2026-03-20

### Phase 2 implementation status

Phase 2 has materially advanced for the scoped Community and Closet screens listed in the current rebuild task.

The current implemented delta is:

- `frontend/src/components/community/CommunityList.tsx` now uses canonical Community APIs instead of mock feed state
- `frontend/src/components/community/PostDetail.tsx` now uses canonical post detail and comment APIs instead of local comment state and invented reaction fields
- `frontend/src/components/community/PostCreate.tsx` now creates posts through canonical media upload plus canonical post creation requests
- `frontend/src/components/closet/ItemList.tsx` now lists and deletes closet items through canonical closet APIs instead of local sample data and `localStorage`
- `frontend/src/components/closet/ItemRegistration.tsx` now uploads clothing images through the canonical closet upload endpoint with optional canonical category and season values only
- `frontend/src/App.tsx` now exposes the scoped Phase 2 Community and Closet flows from the root shell without restoring unrelated prototype screens
- new frontend-only API helpers were added under:
  - `frontend/src/api/authenticated.ts`
  - `frontend/src/api/community.ts`
  - `frontend/src/api/media.ts`
  - `frontend/src/api/closet.ts`

### What is now aligned

- Community feed uses `GET /posts`
- Community post detail uses `GET /posts/{post_id}`
- Community comments use:
  - `GET /posts/{post_id}/comments`
  - `POST /posts/{post_id}/comments`
- Community post creation uses:
  - `POST /media/upload`
  - `POST /posts`
- Closet list uses `GET /closet/items`
- Closet delete uses `DELETE /closet/items/{clothing_item_id}`
- Closet item registration uses `POST /closet/items/upload`
- scoped Community and Closet request bodies now use canonical fields only
- local-only persistent data usage was removed from these scoped screens

### Remaining scoped limitations and spec-sensitive notes

- Community UI still cannot reliably render post images as first-class feed media without a clarified public-read media contract:
  - canonical posts expose `media_asset_ids`
  - Media Core v1 documents `GET /media/{media_asset_id}` as owner access
  - the frontend therefore falls back to placeholder media tiles when asset resolution is unavailable instead of inventing public image fields
- Clothing Item Detail remains a Phase 3 screen and is still represented as a local modal, not a separate canonical screen flow
- Recommendation and broader Marketplace management rewiring remained out of scope for this Phase 2 slice

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6B. Phase 3A Progress Update

### Update date

- 2026-03-20

### Phase 3A implementation status

Phase 3A has materially advanced for the scoped Outfit screens listed in the rebuild plan.

The current implemented delta is:

- `frontend/src/components/outfits/OutfitList.tsx` was added for canonical outfit browsing
- `frontend/src/components/outfits/OutfitDetail.tsx` was added for canonical outfit composition display
- `frontend/src/components/outfits/OutfitCreate.tsx` was added for canonical outfit creation from existing closet items
- `frontend/src/api/outfits.ts` was added for canonical outfit list and creation requests
- `frontend/src/App.tsx` now exposes a functional Outfits root area with list, detail, and creation navigation

### What is now aligned

- Outfit List uses `GET /outfits`
- Outfit Creation uses `POST /outfits`
- outfit creation request bodies now use canonical fields only:
  - `name`
  - `description`
  - `clothing_item_ids`
- Outfit Detail displays canonical `Outfit` data and resolves associated clothing items through canonical closet APIs
- the Outfits root tab is now functional without reopening unrelated prototype screens

### Remaining scoped limitations and spec-sensitive notes

- mobile navigation and screen docs describe outfit detail and edit flows, but the current canonical API documents only:
  - `GET /outfits`
  - `POST /outfits`
- Phase 3A therefore does not invent:
  - `GET /outfits/{outfit_id}`
  - `PATCH /outfits/{outfit_id}`
  - any undocumented outfit filters or edit flows
- Outfit Detail uses the selected canonical list item plus closet item lookups as the safe detail implementation path until canonical outfit-detail or update APIs are documented
- Marketplace and Chat remain out of scope for Phase 3A

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6C. Phase 3B Progress Update

### Update date

- 2026-03-20

### Phase 3B implementation status

Phase 3B has materially advanced for the scoped Marketplace Detail and Chat screens listed in the rebuild plan.

The current implemented delta is:

- `frontend/src/components/marketplace/MarketplaceList.tsx` was added as the minimal canonical Marketplace root needed to enter detail and chat flows
- `frontend/src/components/marketplace/MarketplaceDetail.tsx` was added for canonical marketplace item detail
- `frontend/src/components/chat/ChatRoomList.tsx` was added for canonical chat room browsing
- `frontend/src/components/chat/ChatRoom.tsx` was added for canonical message history and send flows
- `frontend/src/api/marketplace.ts` was added for canonical marketplace list and detail requests
- `frontend/src/api/chat.ts` was added for canonical chat room and message requests
- `frontend/src/App.tsx` now exposes a functional Marketplace root area with detail, chat room list, and chat room navigation

### What is now aligned

- Marketplace root browse uses `GET /marketplace/items`
- Marketplace Detail uses `GET /marketplace/items/{marketplace_item_id}`
- Marketplace Detail opens buyer-to-seller chat only through `POST /chat/rooms`
- Chat Room List uses `GET /chat/rooms`
- Chat Room uses:
  - `GET /chat/rooms/{chat_room_id}`
  - `GET /chat/rooms/{chat_room_id}/messages`
  - `POST /chat/messages`
- merged local marketplace/chat state was removed from the active production navigation path

### Remaining scoped limitations and spec-sensitive notes

- the current canonical marketplace payload does not expose listing image fields, and Phase 3B was restricted to marketplace and chat APIs only:
  - `GET /marketplace/items`
  - `GET /marketplace/items/{marketplace_item_id}`
- the marketplace screens therefore preserve layout with placeholder media blocks instead of inventing `image_url`, `image_urls`, or undocumented public clothing-image fetches
- listing updates, deletion, favorites, search, and marketplace creation remain out of scope for Phase 3B
- chat participant presentation is limited to canonical participant IDs because the current Phase 3B scope does not add undocumented user profile convenience lookups
- Phase 3B assumes `POST /chat/rooms` may return an existing chat room for the same buyer, seller, and marketplace listing, as allowed by the canonical chat contract

### Next recommended frontend phase

- This recommendation was completed later in Phase 3C. See `6E. Phase 3C And Prototype Cleanup Progress Update` for the current state.

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6D. Frontend Project Structure Consolidation

### Update date

- 2026-03-20

### Consolidation status

The temporary split frontend structure has been consolidated into the active `frontend/` project without changing frontend behavior or UI.

The current implemented delta is:

- the implemented source tree was moved from `frontend-app/src` into `frontend/src`
- `frontend/src/main.tsx` now loads the app locally from `frontend/src/App.tsx` and `frontend/src/index.css`
- the runtime cross-project bridge from `frontend/src/main.tsx` into `frontend-app/src` was removed
- `frontend-app/src` was removed from the active runtime path
- `frontend/vite.config.ts` continues to work against the consolidated `frontend/src` source tree

### What is now aligned

- the active buildable frontend project is `frontend/`
- the frontend implementation source of truth is now `frontend/src`
- runtime imports no longer depend on `../../frontend-app`
- the consolidation did not change documented API usage, screen scope, or UI behavior

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6E. Phase 3C And Prototype Cleanup Progress Update

### Update date

- 2026-03-20

### Phase 3C implementation status

Phase 3C has now materially advanced for the final required Phase 3 screen and the scoped prototype cleanup work.

The current implemented delta is:

- `frontend/src/components/closet/ItemDetail.tsx` was added as the canonical Clothing Item Detail screen
- `frontend/src/components/closet/ItemList.tsx` now navigates into a dedicated detail screen instead of opening a local modal
- `frontend/src/api/closet.ts` now includes canonical `PATCH /closet/items/{clothing_item_id}` support
- `frontend/src/App.tsx` now exposes closet list, create, and detail as explicit screen flows
- non-canonical prototype files were removed from `frontend/src`, including:
  - `api/ai_api.ts`
  - `components/HomePage.tsx`
  - `components/closet/CalendarCloset.tsx`
  - `components/community/PostSearch.tsx`
  - `components/mypage/AccountManagement.tsx`
  - `components/mypage/CustomerService.tsx`
  - `components/mypage/MyPage.tsx`
  - `components/mypage/ProfileManagement.tsx`
  - `components/recommendation/AIRecommendation.tsx`
  - `components/recommendation/VirtualFitting.tsx`
  - `components/secondhand/ProductRegistration.tsx`
  - `components/secondhand/SecondHandList.tsx`
  - `screens/FittingScreen.js`
  - `screens/LoginScreen.js`

### What is now aligned

- Clothing Item Detail now exists as a proper screen flow in the Closet area
- Clothing Item Detail uses:
  - `GET /closet/items/{clothing_item_id}`
  - `PATCH /closet/items/{clothing_item_id}`
  - `DELETE /closet/items/{clothing_item_id}`
- active closet edit fields are limited to canonical `ClothingItem` fields only:
  - `category`
  - `color`
  - `material`
  - `pattern`
  - `season`
  - `style_tags`
  - `brand`
- active navigation remains limited to the documented root areas only:
  - `Home`
  - `Closet`
  - `Outfits`
  - `Community`
  - `Marketplace`
  - `Profile`
- active runtime code no longer depends on deleted prototype-only recommendation, virtual try-on, secondhand, community search, or unsupported mypage modules
- active runtime source no longer contains `localStorage`-based domain persistence

### Remaining scoped limitations and spec-sensitive notes

- at the time of this update, frontend was not yet v1-complete; later updates completed the remaining recommendation save flow
- canonical recommendation generation and feedback were completed later in the rebuild
- canonical virtual try-on was completed later in `6H. Virtual Try-On Completion Update`
- canonical marketplace CRUD now uses:
  - `POST /marketplace/items`
  - `PATCH /marketplace/items/{marketplace_item_id}`
  - `DELETE /marketplace/items/{marketplace_item_id}`
- active marketplace create flow starts from an existing canonical `clothing_item_id`
- active marketplace create/update flows do not duplicate clothing metadata into marketplace payloads
- chat flows remain separate and unchanged from the marketplace CRUD slice
- canonical profile editing now uses:
  - `GET /users/me`
  - `PATCH /users/me`
- active editable profile fields are limited to canonical mutable `User` fields only:
  - `display_name`
  - `profile_image_url`
  - `gender`
  - `age_group`
  - `height_cm`
  - `weight_kg`
- immutable account fields remain read-only and unsupported account-management UI is isolated from the active runtime path

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6G. Marketplace CRUD Completion Update

### Update date

- 2026-03-20

### Phase 2 / 3 implementation status

Marketplace has now materially advanced to a canonical CRUD flow while keeping chat flows separate.

The current implemented delta is:

- `frontend/src/api/marketplace.ts` now includes canonical create, update, and delete requests
- `frontend/src/components/marketplace/MarketplaceCreate.tsx` was added for canonical listing creation from an existing closet item
- `frontend/src/components/marketplace/MarketplaceList.tsx` now exposes canonical browse plus seller listing management entry points without reintroducing prototype marketplace features
- `frontend/src/components/marketplace/MarketplaceDetail.tsx` now supports owner-only canonical update and logical remove actions while preserving the existing chat path for non-sellers
- `frontend/src/App.tsx` now exposes marketplace list, create, and detail flows as explicit screen states

### What is now aligned

- marketplace creation uses `POST /marketplace/items`
- marketplace detail continues to use `GET /marketplace/items/{marketplace_item_id}`
- marketplace update uses `PATCH /marketplace/items/{marketplace_item_id}`
- marketplace delete uses `DELETE /marketplace/items/{marketplace_item_id}`
- create starts from an existing closet item and submits only canonical listing fields:
  - `clothing_item_id`
  - `title`
  - `description`
  - `price`
  - `currency`
  - `condition`
- update is limited to canonical mutable listing fields only:
  - `title`
  - `description`
  - `price`
  - `condition`
  - `status`
- seller lifecycle actions remain constrained to the documented Marketplace lifecycle v1 transitions
- chat screens remain separate and continue to use the existing canonical chat flow

### Remaining scoped limitations and spec-sensitive notes

- at the time of this update, frontend was not yet v1-complete; later updates completed the remaining recommendation save flow
- canonical recommendation generation and feedback were completed earlier in the rebuild
- canonical virtual try-on was completed later in `6H. Virtual Try-On Completion Update`
- marketplace imagery remains placeholder-only because the canonical marketplace payload does not expose listing image fields
- the active marketplace PATCH UI does not expose description null-clearing because the current backend PATCH implementation does not document or support field-presence-based null clearing
- undocumented marketplace features such as favorites, search, transactions, shipping, and order management remain out of scope

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6F. Phase 2 Profile Editing Completion Update

### Update date

- 2026-03-20

### Phase 2 implementation status

Phase 2 has now materially advanced for the scoped Profile screen and canonical profile-editing flow.

The current implemented delta is:

- `frontend/src/components/profile/ProfileScreen.tsx` was added as the active canonical Profile screen implementation
- `frontend/src/api/users.ts` was added for canonical `PATCH /users/me` requests
- `frontend/src/App.tsx` now updates authenticated user session state from the canonical profile update response
- unsupported account-management controls remain isolated instead of reintroducing removed prototype screens

### What is now aligned

- the active Profile screen continues to load authenticated user data from `GET /users/me`
- profile editing uses `PATCH /users/me`
- active editable profile fields are limited to canonical mutable `User` fields only:
  - `display_name`
  - `profile_image_url`
  - `gender`
  - `age_group`
  - `height_cm`
  - `weight_kg`
- immutable user fields remain read-only:
  - `email`
  - `username`
  - `created_at`
  - `updated_at`
- unsupported account-management behaviors such as password change are not exposed in the active runtime path because the current canonical profile API does not document them

### Remaining scoped limitations and spec-sensitive notes

- at the time of this update, frontend was not yet v1-complete; later updates completed the remaining recommendation save flow
- canonical recommendation generation and feedback were completed earlier in the rebuild
- canonical virtual try-on was completed later in `6H. Virtual Try-On Completion Update`
- marketplace CRUD was completed later in `6G. Marketplace CRUD Completion Update`
- broader account-management behavior must not be added unless new canonical API support is documented first
- the active Profile screen performs only basic client-side validation; backend validation remains authoritative

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6H. Virtual Try-On Completion Update

### Update date

- 2026-03-20

### Phase 2 / feature implementation status

Canonical virtual try-on has now been implemented in the active frontend without restoring any prototype-only AI UI.

The current implemented delta is:

- `frontend/src/components/virtual-tryon/VirtualTryOnScreen.tsx` was added as the active canonical virtual try-on flow
- `frontend/src/api/virtualTryOn.ts` was added for canonical `POST /virtual-tryon/previews` requests
- `frontend/src/App.tsx` now exposes the virtual try-on flow from the Home screen alongside the existing recommendation entry point

### What is now aligned

- virtual try-on preview generation uses `POST /virtual-tryon/previews`
- source selection reuses existing canonical frontend data flows only:
  - `GET /closet/items`
  - `GET /outfits`
- the try-on request body is limited to documented fields only:
  - `clothing_item_ids`
  - `source_outfit_id`
- the active frontend does not send:
  - `body_reference_media_asset_id`
  - body-photo uploads
  - body-type forms
  - direct AI requests
- returned preview rendering uses the canonical `MediaAsset` response only:
  - `id`
  - `media_type`
  - `storage_url`
  - `mime_type`
  - `width`
  - `height`
  - `created_at`
  - `status`
- the preview image is rendered directly from backend-managed signed `storage_url` semantics instead of invented alternate image fields

### Remaining scoped limitations and spec-sensitive notes

- frontend now satisfies the documented frontend v1 feature scope in the active repository state
- community media for non-owned posts may still fall back to placeholders because `GET /media/{media_asset_id}` is owner-only in Media Core v1
- marketplace imagery remains placeholder-only because the canonical marketplace payload does not expose listing media fields
- local runtime verification remains the stronger frontend integration baseline because repository-evidenced CI now covers build verification plus lightweight backend API smoke checks only, and there is still no automated frontend test suite evidence
- unsupported prototype areas such as favorites, community search, body-profile persistence, direct AI endpoints, shipping/order flows, and customer-service modules remain out of scope

### Validation recorded for this update

- `frontend`: `npm.cmd run build`

---

## 6I. Frontend V1 Finalization Decision

### Update date

- 2026-03-20

### Audited implemented scope

Repository evidence confirms implemented frontend flows for:

- auth and session bootstrap
- closet upload, list, detail, edit, and delete
- outfit list, detail, and creation
- community feed, post detail, post creation, and comments
- marketplace browse, create, detail, update, and logical remove
- marketplace chat room list, chat room detail, and message send
- profile editing through canonical mutable `User` fields only
- recommendation generation, result rendering, save-to-outfit, and feedback
- virtual try-on preview request and preview rendering

### Completion decision

Frontend can now be considered **`v1 complete`** for the documented frontend scope in the current repository state.

### Repository-evidenced justification

- the active runtime uses documented root navigation only:
  - `Home`
  - `Closet`
  - `Outfits`
  - `Community`
  - `Marketplace`
  - `Profile`
- active API usage is limited to documented canonical endpoints and canonical request fields
- prototype-only recommendation, try-on, marketplace, search, and account-management screens are no longer reachable in the active runtime
- `docs/07_features/recommendation_feature.md` documents an explicit "Save Recommended Outfit" workflow:
  - user chooses to save a recommended outfit
  - mobile client sends an outfit creation request
- the current `frontend/src/components/recommendation/RecommendationScreen.tsx` implements:
  - recommendation generation
  - canonical result rendering
  - explicit save-to-outfit through `POST /outfits`
  - canonical feedback submission

### Non-blocking known limitations

- community media rendering may fall back to placeholders for non-owned post media because Media Core v1 keeps `GET /media/{media_asset_id}` owner-only
- marketplace listing imagery remains placeholder-based because canonical marketplace payloads do not expose listing image fields
- the repository evidence for frontend validation now includes:
  - `frontend`: `npm.cmd run build`
  - `.github/workflows/backend-api-smoke.yml`: backend startup plus lightweight `/api` routing and auth smoke checks

---

## 7. Deferred / Removed Features List

The following implemented features should be deferred or removed unless and until they are added to the spec:

- calendar closet diary
- local closet ratings
- community likes
- community comment likes
- community search
- favorites in marketplace
- customer-service live chat
- customer-service inquiry flow
- FAQ module as application feature
- order history
- shipping lookup
- refund / exchange request flow
- address management
- purchase confirmation flow
- direct mannequin generation flow
- direct VTON endpoint flow
- body-type persistence for try-on
- local recommendation scrapbook / coord book

---

## 8. Handoff Note

Future sessions should resume from this document before making frontend changes.

Recommended resume workflow:

1. Read `docs/MASTER_INDEX.md`.
2. Read the relevant governance documents.
3. Read canonical docs:
   - `docs/canonical/canonical_data_schema.md`
   - `docs/canonical/api_contract.md`
   - `docs/canonical/service_spec.md`
4. Read mobile docs under `docs/06_mobile/`.
5. Read the relevant feature doc for the target screen.
6. Use this document to identify whether the target screen is:
   - rewire
   - redesign
   - missing
7. Confirm the owning service, canonical entities, API endpoints, persistence impact, and AI-validation implications before implementation.

This document should be updated whenever frontend alignment materially changes, especially when:

- a screen moves from redesign to rewire
- a screen becomes API-aligned
- a missing screen is implemented
- an undocumented feature is removed

---

## Summary

The current frontend implementation is backend-driven and aligned to the documented mobile/frontend scope, and it can now be treated as **`v1 complete`** for frontend v1.

Current repository evidence supports the following conclusion:

- canonical feature flows are implemented across auth, closet, outfits, community, marketplace, chat, profile editing, recommendation generation/save/feedback, and virtual try-on
- prototype-only flows are removed from the active runtime path
- the previous blocking gap for a full frontend v1 claim, explicit save of a recommended outfit through the canonical Outfit API, is now implemented in the active recommendation result screen
