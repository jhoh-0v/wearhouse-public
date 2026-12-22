# Frontend Rebuild Plan

## Purpose

This document defines the high-level rebuild plan for bringing the current WearHouse frontend into alignment with the documented specification baseline.

This plan is derived from:

- `docs/06_mobile/frontend_alignment_status.md`
- `docs/MASTER_INDEX.md`
- `docs/06_mobile/app_architecture.md`
- `docs/06_mobile/navigation_structure.md`
- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/state_management.md`
- `docs/06_mobile/ui_component_guidelines.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/07_features/closet_system.md`
- `docs/07_features/outfit_feature.md`
- `docs/07_features/recommendation_feature.md`
- `docs/07_features/community_feature.md`
- `docs/07_features/marketplace_feature.md`
- `docs/07_features/chat_feature.md`
- `docs/07_features/virtual_tryon_feature.md`

This document does not change application behavior. It records the recommended implementation sequence only.

If any conflict occurs, governance and canonical documents take precedence over this plan.

---

## Current Planning Baseline

### Effective frontend surface

- `frontend/` is the runnable consolidated frontend project
- `frontend/src` is the effective current implementation source of truth

### Owning layer

- mobile / frontend layer

### Canonical entities involved

- `User`
- `ClothingItem`
- `Outfit`
- `Recommendation`
- `RecommendationFeedback`
- `Post`
- `Comment`
- `MarketplaceItem`
- `MediaAsset`
- `ChatRoom`
- `Message`

### Planning constraints

- do not invent endpoints
- do not invent fields
- do not invent screen flows beyond documented mobile and feature specs
- do not call AI systems directly from the client
- backend remains the authoritative source of persistent data

---

## 1. Phase-Based Rebuild Plan

### Phase 1: App Root and Auth Foundation

Objective:

- replace the current non-canonical root shell with a spec-aligned app foundation
- establish canonical auth and authenticated API access
- remove `localStorage` as the source of truth for login state

Scope:

- root navigation shell
- login / signup entry flow
- session handling
- authenticated request infrastructure
- minimal profile bootstrap through canonical user APIs

Why first:

- every protected domain flow depends on canonical auth and session state
- current root navigation is structurally misaligned with mobile navigation spec

### Phase 2: Core Screen Rewire

Objective:

- rewire documented core screens that already roughly match canonical domains
- replace mock data, local persistence, and non-canonical request/response shapes

Scope:

- Home
- Closet
- Recommendation
- Community
- Marketplace
- Profile / Account Settings

Why second:

- these screens represent the main user journeys defined in the mobile docs
- they benefit from the Phase 1 network/session foundation

### Phase 3: Missing Screen Implementation

Objective:

- add spec-required screens and flows that are currently absent

Scope:

- Outfit List
- Outfit Detail
- Outfit Creation
- Marketplace Item Detail
- Chat Room List
- Chat Room
- Clothing Item Detail as a proper screen flow

Why third:

- these screens depend on the foundational navigation and data-access layers
- some are tightly coupled to Phase 2 domains such as Closet, Marketplace, and Profile

### Phase 4: Cleanup and De-scope Enforcement

Objective:

- remove or quarantine undocumented features
- eliminate leftover local-only persistence and mock logic
- normalize enum handling and response adaptation

Scope:

- removal of deprecated screens and flows
- cleanup of non-canonical UI models
- validation of remaining navigation against mobile specs

Why last:

- cleanup is safest after the canonical replacement flows exist

---

## 2. Implementation Order

Implementation should proceed in the following order.

1. Rebuild the app shell so the root areas match:
   - Home
   - Closet
   - Outfits
   - Community
   - Marketplace
   - Profile
2. Implement canonical auth and session handling:
   - login
   - signup
   - token refresh
   - authenticated request attachment
3. Implement canonical profile bootstrap:
   - fetch authenticated user
   - patch canonical user fields only
4. Rewire Closet flows:
   - item list
   - add item
   - item detail
   - edit metadata
   - delete with canonical error handling
5. Rewire Recommendation flows:
   - generate recommendation
   - show canonical recommendation result
   - submit recommendation feedback
   - save outfit only through explicit outfit creation
6. Rewire Community flows:
   - feed
   - post detail
   - create post
   - create and list comments
7. Rewire Marketplace flows:
   - list
   - create listing from existing closet item
   - detail
   - update / remove listing through canonical lifecycle rules
8. Implement missing Outfit flows:
   - outfit list
   - outfit detail
   - outfit creation
9. Implement missing Chat flows:
   - chat room list
   - chat room
   - contact seller flow from marketplace detail
10. Remove or isolate non-canonical features and dead screens.

---

## 3. Screen Grouping Per Phase

### Phase 1 screen group

- App root shell
- Login / signup entry
- minimal authenticated profile bootstrap

Target screens / modules:

- root app container
- auth entry screen
- session-aware navigation shell

### Phase 2 screen group

- Home Screen
- Closet Screen
- Recommendation Result Screen
- Community Feed Screen
- Post Detail Screen
- Marketplace List Screen
- Profile Screen
- Account Settings / Edit Profile flow

Target implemented files likely to be replaced or reworked:

- `App.tsx`
- `components/LoginPage.tsx`
- `components/HomePage.tsx`
- `components/closet/ItemRegistration.tsx`
- `components/closet/ItemList.tsx`
- `components/recommendation/AIRecommendation.tsx`
- `components/community/CommunityList.tsx`
- `components/community/PostCreate.tsx`
- `components/community/PostDetail.tsx`
- `components/secondhand/SecondHandList.tsx`
- `components/secondhand/ProductRegistration.tsx`
- `components/mypage/MyPage.tsx`
- `components/mypage/AccountManagement.tsx`

### Phase 3 screen group

- Outfit List Screen
- Outfit Detail Screen
- Outfit Creation Screen
- Clothing Item Detail Screen
- Marketplace Item Detail Screen
- Chat Room List Screen
- Chat Room Screen

These are required by mobile / feature docs but are currently missing as proper canonical screen flows.

### Phase 4 screen group

- Calendar closet
- Community search
- Customer service
- Profile management order/address module
- Direct try-on / mannequin flow
- any leftover prototype-only helper screen

---

## 4. Keep / Rewire / Redesign Mapping Per Phase

### Phase 1 mapping

#### Rewire

- `components/LoginPage.tsx`

#### Redesign

- `App.tsx`

#### Keep

- none

### Phase 2 mapping

#### Rewire

- `components/HomePage.tsx`
- `components/closet/ItemRegistration.tsx`
- `components/closet/ItemList.tsx`
- `components/recommendation/AIRecommendation.tsx`
- `components/community/CommunityList.tsx`
- `components/community/PostCreate.tsx`
- `components/community/PostDetail.tsx`
- `components/mypage/MyPage.tsx`
- `components/mypage/AccountManagement.tsx`

#### Redesign

- `components/secondhand/SecondHandList.tsx`
- `components/secondhand/ProductRegistration.tsx`

Reason:

- marketplace flows exist visually, but the current combined screen design conflicts with canonical marketplace and chat separation

#### Keep

- none

### Phase 3 mapping

#### Missing and implement

- Outfit List Screen
- Outfit Detail Screen
- Outfit Creation Screen
- Clothing Item Detail Screen
- Marketplace Item Detail Screen
- Chat Room List Screen
- Chat Room Screen

#### Rewire if reused visually

- local item detail modal patterns may be reused visually only
- current marketplace chat fragments may be reused visually only

#### Keep

- none

### Phase 4 mapping

#### Redesign into removal or de-scope

- `components/closet/CalendarCloset.tsx`
- `components/recommendation/VirtualFitting.tsx`
- `api/ai_api.ts`
- `components/community/PostSearch.tsx`
- `components/mypage/ProfileManagement.tsx`
- `components/mypage/CustomerService.tsx`

#### Keep

- none, unless future documentation explicitly authorizes those feature areas

---

## 5. Required Backend APIs Per Phase

Only documented APIs may be used.

### Phase 1 required backend APIs

- `GET /users/me`
- `PATCH /users/me`
- `POST /auth/signup`
- `POST /auth/login`
- `POST /auth/refresh`

Notes:

- Auth/Profile v1 safe implementation order in the canonical API starts from `GET /users/me` and `PATCH /users/me`
- session state must be built around bearer-token authenticated requests

### Phase 2 required backend APIs

#### Closet

- `POST /closet/items`
- `POST /closet/items/upload`
- `GET /closet/items`
- `GET /closet/items/{clothing_item_id}`
- `PATCH /closet/items/{clothing_item_id}`
- `DELETE /closet/items/{clothing_item_id}`

#### Recommendation

- `POST /recommendations/generate`
- `POST /recommendations/{recommendation_id}/feedback`

#### Community

- `POST /posts`
- `GET /posts`
- `GET /posts/{post_id}`
- `PATCH /posts/{post_id}`
- `POST /posts/{post_id}/comments`
- `GET /posts/{post_id}/comments`

#### Marketplace

- `POST /marketplace/items`
- `GET /marketplace/items`
- `GET /marketplace/items/{marketplace_item_id}`
- `PATCH /marketplace/items/{marketplace_item_id}`
- `DELETE /marketplace/items/{marketplace_item_id}`

#### Media as needed

- `POST /media/upload`
- `GET /media`
- `GET /media/{media_asset_id}`

Home screen note:

- Home must not depend on undocumented summary endpoints
- if canonical aggregate data is not available, Home should remain limited to documented navigation and data derived from existing canonical APIs only

### Phase 3 required backend APIs

#### Outfit

- `POST /outfits`
- `GET /outfits`

#### Marketplace detail and seller contact

- `GET /marketplace/items/{marketplace_item_id}`

#### Chat

- `POST /chat/rooms`
- `GET /chat/rooms`
- `GET /chat/rooms/{chat_room_id}`
- `GET /chat/rooms/{chat_room_id}/messages`
- `POST /chat/messages`

#### Virtual try-on if reintroduced in canonical scope during rebuild

- `POST /virtual-tryon/previews`
- `GET /media/{media_asset_id}`

Important:

- direct calls to `/mannequin/generate` and `/vton` are not allowed
- body-reference or body-profile request fields must not be introduced because Virtual Try-On Core v1 excludes them

### Phase 4 required backend APIs

- no new APIs should be introduced in cleanup
- cleanup should remove dependence on non-canonical endpoints and undocumented flows

---

## 6. Completion Criteria Per Phase

### Phase 1 completion criteria

- root navigation matches documented main sections
- auth flows use canonical endpoints only
- authenticated requests send bearer tokens correctly
- session truth no longer depends on `localStorage` login flags
- profile bootstrap uses canonical `User` payloads only
- no direct AI calls remain in the root/session layer

### Phase 2 completion criteria

- core reworked screens use backend APIs as the source of truth
- no persistent domain state is authored in local client storage
- request and response handling matches canonical schemas
- non-canonical fields are removed from screen data models
- enum handling maps to canonical enum values only
- community screens no longer implement out-of-scope likes or reactions
- marketplace create flow starts from existing closet items instead of duplicated listing-local clothing data
- Home does not imply undocumented backend aggregates

### Phase 3 completion criteria

- Outfit, Clothing Item Detail, Marketplace Detail, and Chat screens exist as explicit screen flows
- outfit creation uses only existing authenticated-user clothing item IDs
- chat rooms are created and used only in marketplace context
- message history and message send flows are API-driven
- missing screens are navigable through the documented structure

### Phase 4 completion criteria

- undocumented screens are removed, hidden, or clearly isolated from canonical navigation
- no direct AI endpoints remain in client code
- no undocumented local domain persistence remains
- leftover mock data and sample records are removed from production flows
- frontend surface reflects only documented scope

---

## 7. Deferred / Removed Features List

The following features should remain deferred or removed unless the documentation is updated first.

- calendar closet diary
- local closet ratings
- community likes
- community comment likes
- community search
- favorites in marketplace
- customer-service live chat
- customer-service inquiry flow
- FAQ application module
- order history
- shipping lookup
- refund / exchange request flow
- address management
- purchase confirmation flow
- direct mannequin generation flow
- direct VTON endpoint flow
- body-type persistence for try-on
- local recommendation scrapbook / coord book

These items are outside the currently documented canonical or feature scope and must not be rebuilt into the aligned client without prior documentation updates.

---

## Recommended Execution Notes

### State management direction

- UI state may remain local:
  - form values
  - loading flags
  - modal state
  - selected item IDs before submission
- network response state should be sourced from canonical APIs
- session state should represent canonical authentication only
- cached data must remain subordinate to backend truth

### Enum and transport handling

- always map canonical enum values explicitly
- do not store presentation labels as canonical values
- do not widen request payloads with UI-only fields

### Media direction

- use backend media flows only
- treat `storage_url` as backend-managed output
- do not invent entity-local image arrays where canonical schemas use IDs or canonical image fields

---

## Summary

The rebuild should proceed as a controlled replacement of the current prototype-style frontend with a canonical, backend-driven client.

The safest order is:

1. root shell and auth foundation
2. documented core screen rewiring
3. missing screen implementation
4. cleanup and scope enforcement

No phase should introduce undocumented APIs, fields, or feature behavior.
