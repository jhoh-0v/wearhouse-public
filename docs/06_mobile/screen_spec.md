# Screen Specification

## Purpose

This document describes the major screens of the WearHouse mobile application and their responsibilities.

It defines how users interact with the application through screens and how those screens relate to backend-driven workflows.

This document is **explanatory** and does not define authoritative schemas, APIs, or domain entities.

Authoritative definitions are located in:

- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md

If conflicts occur, canonical specifications always take precedence.

---

# Screen Design Principles

Screens represent user interactions with backend-driven features.

Each screen must follow these principles:

- screens must align with canonical service domains
- screens must not introduce non-canonical entities
- screens must interact with backend APIs
- screens must not implement backend business logic
- screens must not directly access AI services

Screens present and collect data, while backend services perform validation and persistence.

For primary browsing and account screens, navigation should preserve continuity.
If a screen already has usable backend response state, refocusing or pulling to refresh should keep that content visible while the mobile client refreshes in the background.
Full-screen or full-list skeleton states should be used for the first load only, or when no cached or in-memory response is available.
This is a client presentation rule and does not make cached data authoritative.

Fashion-commerce browsing surfaces should prioritize scan speed and purchase confidence within the existing canonical API scope. Home and Marketplace screens may combine existing recommendation, closet, outfit, community, marketplace, chat, and WH Pay entry points into presentation-only discovery modules, but must not imply undocumented ranking, inventory, shipping, review, coupon, authentication, dispute, or fulfillment behavior.
Marketplace previews should make image, price, listing status, condition, and primary action context visible without requiring users to open every listing. Marketplace detail screens should present available canonical listing data, WH Pay readiness, seller-contact entry points, and documented AI styling entry points in a clear purchase-decision hierarchy. Any trust, payment, or safety copy must describe only documented WH Pay, chat, and listing lifecycle behavior.

Screens must use the shared WearHouse confirmation dialog pattern for destructive actions, irreversible moderation or account actions, permission preflight choices, and discarding unsaved edits.
Screens must not use confirmation dialogs for reversible lightweight actions such as like, unlike, save, unsave, filtering, or sorting.
Successful completion feedback should use inline messages or transient feedback rather than a blocking confirmation dialog.
When a user backs out of an edit flow with unsaved changes, the confirmation must offer a safe cancel outcome, a discard outcome, and a save outcome; the screen may navigate away only after the selected outcome completes safely.

---

# Home Screen

## Purpose

The Home screen acts as the primary entry point for users.

It provides quick access to core application features and may display recommendation results.

## Key Responsibilities

- display personalized recommendations
- provide quick navigation to main sections
- display summary user activity
- on Android, intercept the hardware back button on the focused Home screen so the first press shows a short exit notice and only a second press within a brief window exits the app

## Backend Interaction

Typical data requests include:

- recommendation results
- user summary information

Recommendation generation is handled by backend services.

---

# Closet Screen

## Purpose

The Closet screen allows users to manage their clothing collection.

## Key Responsibilities

- display user-owned clothing items
- allow adding new clothing items
- allow editing clothing metadata
- allow removing clothing items
- display derived marketplace availability states such as selling, reserved, and sold when a clothing item is linked to a non-removed MarketplaceItem
- collect and display clothing color through the controlled v1 swatch palette while sending one or more normalized English values to backend APIs as a comma-separated `color` string
- collect and display the nullable user-entered clothing item title when provided, falling back to metadata-derived labels when absent
- display canonical `boots` clothing items as user-facing `shoes`; category filters must group `boots` together with `shoes` under the shoes filter and must not expose a separate boots filter
- provide presentation-only filtering and search on the closet list using existing ClothingItem display metadata such as title, brand, category, season, color, material, pattern, and style tags
- provide a presentation-only multi-select mode on the closet list entered by long-pressing an item; bulk deletion in this mode must call the documented single-item `DELETE /closet/items/{clothing_item_id}` API for each selected item and must display per-item deletion failures without inventing a bulk API
- display color filter choices with the same controlled v1 swatches used by clothing color editing
- display clothing images in item browsing surfaces without avoidable crop so users can inspect the actual item shape
- collect user-editable `material`, `pattern`, and `style_tags` through guided button or chip controls rather than freeform text inputs

## Related Entities

ClothingItem  
MediaAsset

## Backend Interaction

Operations include:

- retrieving clothing items
- creating clothing items
- updating clothing metadata

Media uploads are handled through backend APIs.

---

# Clothing Item Detail Screen

## Purpose

Displays detailed information about a specific clothing item.

## Key Responsibilities

- display clothing item attributes
- display associated media
- allow editing or deletion of the item
- allow color correction through the controlled v1 swatch palette instead of freeform color text
- allow selecting multiple color swatches when one clothing item has multiple significant colors
- allow editing the nullable clothing item title
- display canonical `boots` as shoes and omit a separate boots manual category option; if an existing item remains `boots`, the screen may preserve that canonical value until the user explicitly changes the category
- allow editing `material`, `pattern`, and `style_tags` with button or chip controls while preserving canonical field types: nullable strings for `material` and `pattern`, and string array values for `style_tags`
- style tag editing must allow an explicit user-facing `미입력` choice that clears the presentation selection and submits the canonical empty `style_tags` array
- if existing clothing metadata contains a non-button value returned by backend APIs, the screen may display it as a selected removable chip so saving does not silently discard existing data
- display a presentation-only `connected locations` section near destructive actions using currently documented APIs where available, such as outfits, the authenticated user's posts, and marketplace listings that reference the clothing item; this section must not invent a reference-summary API and may omit references that are not queryable by the current mobile API surface

## Related Entities

ClothingItem  
MediaAsset

---

# Outfit List Screen

## Purpose

Displays outfits created by the user.

## Key Responsibilities

- list user outfits
- allow navigation to outfit details
- allow outfit creation
- provide a presentation-only multi-select mode on the outfit list entered by long-pressing an outfit; bulk deletion in this mode must call the documented single-outfit `DELETE /outfits/{outfit_id}` API for each selected outfit and must display per-outfit deletion failures without inventing a bulk API

## Related Entities

Outfit

---

# Outfit Detail Screen

## Purpose

Displays detailed information about a specific outfit.

## Key Responsibilities

- display outfit composition
- display associated clothing items
- allow editing of outfit configuration

## Related Entities

Outfit  
ClothingItem

---

# Outfit Creation Screen

## Purpose

Allows users to create new outfits from clothing items in their closet.

## Key Responsibilities

- select clothing items
- preview outfit composition with closet-item images and display titles
- submit outfit creation request
- open virtual try-on for the currently selected clothing items without automatically creating an Outfit

## Backend Interaction

Outfit creation requests are validated by backend services.

---

# Recommendation Result Screen

## Purpose

Displays outfit recommendations generated by the recommendation system.

## Key Responsibilities

- display recommended outfit combinations
- allow browsing through recommendations
- allow saving outfits

## Related Entities

Recommendation  
ClothingItem  
Outfit

## Backend Interaction

Recommendations are requested from backend APIs.

Recommendation generation follows:

docs/04_ai/recommendation_contract.md

The active recommendation request UI should keep direct user input small:

- user-selected occasion
- controlled preferred-style selection
- weather context resolved from current location or a searched region
- clothing items excluded from the current recommendation only
- optional active marketplace listing context received from Marketplace Item Detail

When an active marketplace listing context is present, the screen should display the fixed marketplace item and explain
that generated recommendations will add matching items from the user's closet. Mobile must submit the listing only
through canonical `source_marketplace_item_id` and must still render recommendation results from
`recommended_item_ids` as authenticated-user closet items.

After a recommendation is generated, the mobile client may prefetch a virtual try-on preview for the first displayed
recommendation result by calling the existing `POST /virtual-tryon/previews` API in the background. This prefetch is a
presentation optimization only. It must use the same authenticated-user closet item IDs, optional active
`marketplace_item_id`, and optional `source_outfit_id` that would be submitted by the explicit virtual try-on action.
The mobile client may keep the returned `MediaAsset` in an in-memory runtime cache keyed by the selected item
combination, marketplace listing, source outfit, authenticated user, and client cache version. This cache must not
create new persistent domain state and must not change the canonical recommendation response.

The excluded-clothing selection area may provide client-side filtering by existing ClothingItem display metadata such as category, season, color, and style tags.
It may also provide client-side search by clothing item display title or visible metadata labels such as color, season, category, material, pattern, and style tags.
These filters are presentation state only.
Color filter choices should display the controlled v1 color swatch alongside the color label when the color belongs to the documented palette.
Mobile must still submit only canonical `excluded_item_ids` values to recommendation APIs.
When displaying style tags, mobile may localize the stored English vocabulary into Korean user-facing labels while preserving the original canonical values in API payloads.
Client-side filter buttons should follow the product ordering used by closet controls rather than alphabetical ordering.
Season buttons may include a user-facing all-season option after spring, summer, fall, and winter.
Selecting the all-season option should select all four individual seasons, and selecting all four individual seasons should activate the all-season state automatically.

Mobile must resolve weather through `GET /weather/current` and `GET /weather/locations`, then send weather to the recommendation API only through canonical `weather_condition` and `temperature_celsius` fields.
Mobile must not send raw coordinates, place search terms, or non-canonical location fields to `POST /recommendations/generate`.
The active flow must avoid freeform preferred-style entry.
Preferred-style controls must use documented style selections and send the selected value through canonical `preferred_style`.
Mobile does not need to manually exclude selling, reserved, or sold clothing items from recommendation requests.
The backend excludes clothing items linked to non-removed MarketplaceItems before AI generation.

Closet and outfit list screens may expose a presentation-only sale-status filter derived from existing
`MarketplaceItem.status` values for the authenticated user's listings. The filter must not add request fields,
persisted fields, or new lifecycle states. User-facing filter buckets are:

- `없음`: no linked non-removed marketplace listing
- `판매 중`: linked `draft`, `active`, or `reserved` marketplace listing
- `판매 완료`: linked `sold` marketplace listing

The active mobile default should show `없음` and `판매 중`, while leaving `판매 완료` off by default. Users may turn
`판매 완료` on from the list filter to review sold-linked clothing items or outfits that contain sold-linked clothing
items. This behavior hides items from the default view only; it must not delete or mutate `ClothingItem`,
`Outfit`, or `MarketplaceItem` records.

Signup or onboarding screens may ask for an initial preferred style.
For v1, this selection is client-side recommendation request state only.
Mobile must not submit it through signup or profile APIs because canonical `User` has no preferred-style field.

If a user is in a different region, the screen may allow region search or current-location refresh before generation.
Any location lookup state must remain transient and must not redefine canonical recommendation context.

---

# Community Feed Screen

## Purpose

Displays posts created by users.

## Key Responsibilities

- list community posts
- navigate to post details
- allow creation of new posts
- allow latest and popular feed sorting
- display hashtags, comment count, like count, and post like state from backend responses

## Related Entities

Post  
MediaAsset

---

# Post Detail Screen

## Purpose

Displays a single community post.

## Key Responsibilities

- display post content
- display associated media
- display interaction options
- allow liking and unliking visible posts

When a user opens a post from the community feed, the detail screen should preserve the reading context of the selected post. The first visible content should identify the author, created date, post media, and post body without requiring the user to pass through unrelated page chrome.

The post detail screen may keep the latest loaded post and comments visible while refreshing, and should reserve full skeleton or blocking loading states for the first load when no post is available. This is presentation state only and must not make cached post data authoritative.

Post detail actions may include like, unlike, bookmark, unbookmark, comment entry, author profile navigation, post management for the author, and existing documented safety actions such as report, hide, block, edit, and delete. These actions must call only the documented Community API endpoints and must not introduce new request fields.

The primary reaction and comment-entry controls should remain easy to reach while reading the post. Mobile may use a sticky bottom composer for comments and lightweight optimistic UI for like or bookmark counts, but backend responses remain authoritative and failed mutations must restore the previous visible state with an error message.

Comment creation, comment editing, and comment deletion must remain tied to canonical `Comment` APIs. Mobile may show presentation-only author labels and avatars resolved through documented public profile reads, but comments must not be enriched with undocumented persisted fields.

## Related Entities

Post  
MediaAsset

---

# Marketplace List Screen

## Purpose

Displays items available in the marketplace.

## Key Responsibilities

- list marketplace items
- allow browsing item details
- allow creating new listings
- allow listing creation from an existing closet item

The active marketplace listing creation screen should use existing closet items as the sale source. The mobile screen should not expose camera capture or gallery upload controls inside this marketplace registration flow. This is a mobile presentation choice only and does not remove canonical marketplace upload APIs.

Marketplace listing price input may assume Korean won presentation for the active mobile UI. Mobile must still submit the documented `currency` field to creation APIs, using `KRW`, and must not expose a separate user-editable currency field when only won-denominated marketplace listings are supported by the active app experience.

The active marketplace listing creation screen may use a single primary upload action that creates a draft listing with `POST /marketplace/items` and then publishes it through the documented seller lifecycle transition to `active` using `PATCH /marketplace/items/{marketplace_item_id}`. The mobile client must not invent a combined upload endpoint or submit undocumented fields. Form validation and API failure feedback may use viewport-anchored transient feedback near the primary action so the message remains visible regardless of the user's current scroll position.
The marketplace listing creation screen should display the selected closet item's user-facing clothing category so sellers can confirm which item type is being listed.

## Related Entities

MarketplaceItem
ClothingItem
MediaAsset

---

# Marketplace Item Detail Screen

## Purpose

Displays detailed information about a marketplace listing.

## Key Responsibilities

- display item details
- display associated media
- allow listing updates by the owner
- allow non-owner users to request a recommendation that includes the active listing as fixed context
- allow non-owner users to open virtual try-on with the active listing and optional additional closet items

## Related Entities

MarketplaceItem  
MediaAsset

Marketplace detail must route active listing try-on through `POST /virtual-tryon/previews` with
`marketplace_item_id`. It must route active listing recommendations through `POST /recommendations/generate` with
`source_marketplace_item_id`; returned recommendation item IDs remain user-owned closet item IDs only.
Marketplace detail should display the listing category returned from the marketplace API. Marketplace-origin virtual
try-on should treat that category as an already occupied try-on slot, so closet items in the same slot are unavailable
or replaced before submitting `POST /virtual-tryon/previews`. Marketplace-origin recommendations are backend-directed
through `source_marketplace_item_id`; mobile should not add category request fields.

---

# Chat Room List Screen

Purpose

Displays chat conversations related to marketplace listings.

The chat room list may support a presentation-only multi-select mode for leaving multiple rooms. Bulk leave must call
the documented `DELETE /chat/rooms/{chat_room_id}` endpoint once per selected room, must not introduce a batch API,
and must not modify referenced `MarketplaceItem` records. The UI should confirm the destructive action with `나가기`
copy and clear selection when the screen loses focus.

Related Entities

ChatRoom
MarketplaceItem
User

---

# Chat Room Screen

Purpose

Displays messages between buyer and seller.

The screen should display the latest available page of canonical message history
and merge accepted realtime message events into the visible conversation.

The screen may display a presentation-only pending bubble immediately after the
authenticated user submits a message. This pending bubble is transient UI state,
must not be treated as a canonical `Message`, and must be replaced by the
backend response or realtime `chat_message_created` event once the message is
accepted by Chat Service. If sending fails, the pending bubble may show a local
failure state without creating or modifying canonical chat data.

The screen may show a presentation-only connection state derived from WebSocket
lifecycle and fallback message polling. Fallback polling must not be presented as
confirmed WebSocket realtime delivery.

The screen may periodically synchronize the latest canonical message page while
the chat room is open so missed transport events do not leave the visible thread
stale. This synchronization is a client display recovery mechanism only and must
not create, edit, or delete messages.

Related Entities

ChatRoom
Message
User

---

# Profile Screen

## Purpose

Displays user profile information and account settings.

## Key Responsibilities

- display user profile information
- allow profile updates
- allow profile image change through a backend-defined upload flow
- provide access to account settings

## Related Entities

User
MediaAsset

Profile fields must remain aligned with canonical User schema definitions.
The active profile screen may display dashboard summary metrics returned by `GET /users/me/dashboard`.
It must not display unsupported style-score, style-analysis, smart-curation, or activity metric cards unless those fields are added to canonical APIs.

## Backend Interaction

Profile interactions include:

- retrieving the authenticated user profile
- retrieving authenticated dashboard metrics through `GET /users/me/dashboard`
- updating canonical profile fields
- changing the profile image through `POST /users/me/profile-image`
- clearing the profile image by sending `profile_image_url: null` to `PATCH /users/me`
- checking whether a WH Pay payment PIN is configured through `GET /users/me/payment-pin/status`
- setting or changing the WH Pay payment PIN through `POST /users/me/payment-pin`

The standard user-facing profile image flow must use image selection and backend-managed upload handling rather than raw URL entry. Mobile must not submit non-null raw profile image URLs, signed URLs, data URLs, or storage paths through `PATCH /users/me`.

When profile responses contain a backend-relative `profile_image_url`, mobile must resolve it against the configured API base URL before passing it to image rendering components.

The mobile client may present preview, loading, success, and failure states for profile image change, but must not generate permanent image URLs or bypass backend validation.

For WH Pay PIN management, the mobile client must use `GET /users/me/payment-pin/status` to choose the entry point. The PIN configured status must not be treated as long-lived cached truth when opening the PIN management flow. If `configured` is `false`, the profile screen may show a PIN setup action and collect a first-time 6-digit PIN plus confirmation before calling `POST /users/me/payment-pin`. If `configured` is `true`, the profile screen must show a PIN change action, must not show a first-time setup action, and must collect the current PIN before the new PIN and confirmation. Backend validation remains authoritative, and mobile must not infer PIN validity locally.

The WH Pay PIN setup and change UI may display presentation-only step progress, security guidance, and status labels derived from the current client flow state and `configured` response. These labels must not expose or persist PIN material. If the user attempts to close the PIN setup or change flow after entering any digits or after progressing past the first step, mobile should ask for confirmation before discarding the in-progress input. Closing or cancelling the PIN flow must not call `POST /users/me/payment-pin`.

When backend returns canonical `PAYMENT_PIN_INVALID` during PIN change, mobile should clear the entered current PIN and return to the current-PIN verification step with a focused error message. When the new PIN confirmation does not match the first new PIN entry, mobile may clear the new PIN draft and return to the new-PIN entry step without making an API request. Mobile must not implement undocumented PIN complexity rejection rules beyond the documented six-digit numeric input constraint.

WH Pay balance presentation on the profile screen may use `User.virtual_balance` returned by `GET /users/me`. The recharge entry point must submit only the documented `amount` field to `POST /payment/recharge`. Mobile may provide preset amount buttons that either select or add to the current draft amount, direct amount input, current balance, and projected post-recharge balance as presentation-only derived values. Mobile must not persist recharge state, apply fees, or create additional payment records locally.

When another screen routes to profile for WH Pay setup or recharge, the profile screen may open the existing PIN or recharge UI directly through client-side navigation state. This routing state must not change backend API semantics or create new persistent workflow state.

The active profile editing UX must use guided selection controls instead of freeform text entry for:

- `gender`
- `age_group`
- `height_cm`
- `weight_kg`

The profile editing entry point must be a clearly labeled settings control, not an unlabeled profile-photo tap target.
Profile image selection must be presented as an explicit image-change action inside the profile editing flow.

For the current active profile editing UX, the `gender` selector must expose only:

- `male`
- `female`

Canonical `User.gender` may still contain other documented enum values returned by the backend, but the active mobile edit control must normalize unsupported returned values to one of the two exposed choices before submitting profile updates.

For the current active profile screen direction, these guided controls should use wheel-picker style selection that stays aligned with documented backend validation rules.

Virtual try-on screens may use the authenticated profile's `gender`, `height_cm`, and `weight_kg` values to explain the transient mannequin preset selected by backend rendering.
Mobile must not create or persist a body-profile object and must not send extra mannequin fields through the virtual try-on API.

---

# WH Pay Purchase UX

Marketplace detail may present a WH Pay purchase flow for active listings that the authenticated user does not own.

Before creating a payment order, mobile may fetch the authenticated user profile and WH Pay PIN status through existing documented APIs to identify obvious client-side blockers:

- insufficient `User.virtual_balance`
- missing WH Pay payment PIN

If a blocker is detected, mobile may route the user to the existing profile WH Pay recharge or PIN management entry point. The backend remains authoritative, and mobile must still handle canonical payment API errors returned by `POST /payment/orders` and `POST /payment/verify`.

When no client-visible blocker is present, mobile may show a WH Pay confirmation dialog using listing title and price already available on the detail screen. After confirmation, mobile requests `POST /payment/orders`, displays the backend-provided payment session, and collects a 6-digit WH Pay PIN for `POST /payment/verify`.

The PIN entry UI may display presentation-only context such as item name, amount, and projected balance based on the latest fetched profile balance and payment session amount. These values must not be submitted as additional API fields and must not replace backend validation.

# WH Pay History Screen

The WH Pay history screen displays payment orders from `GET /payment/orders` and wallet ledger entries from `GET /payment/wallet-ledger`.

Mobile may derive summary values from the loaded page of orders or ledger entries for presentation, including paid total, pending count, credit total, debit total, latest displayed balance, and latest displayed activity date. These summaries are local display aids only and must not be treated as authoritative account statements beyond the loaded API data.

---

# Media Interaction

Some screens allow users to upload or display images.

Examples include:

- clothing item creation
- community posts
- marketplace listings

Media files are handled through backend APIs.

Media storage and ownership follow canonical MediaAsset rules.

---

# Error Handling

Screens must handle API errors gracefully.

Examples include:

- failed data loading
- failed media upload
- failed recommendation request

Error responses must follow:

docs/canonical/api_contract.md

---

# Scope Boundaries

Screens must not introduce:

- non-canonical domain entities
- new backend services
- undocumented API endpoints
- direct AI system interactions

All domain interactions must remain aligned with canonical system specifications.

---

# Relationship to Other Documents

Related mobile documents include:

- app_architecture.md
- navigation_structure.md
- state_management.md
- ui_component_guidelines.md

These documents describe other aspects of the mobile application.

---

# Summary

The WearHouse screen specification defines how users interact with mobile features through structured screens.

Screens represent frontend interaction points for backend-driven workflows.

All domain behavior must remain aligned with canonical specifications.
