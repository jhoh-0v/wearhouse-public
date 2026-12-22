# Commercial Fashion UX Improvement Plan

## Purpose

This document defines the mobile UX improvement sequence for raising WearHouse toward commercial fashion app standards while staying inside the current canonical API and service boundaries.

Authoritative schemas, APIs, and service ownership remain defined in:

- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`

This document does not introduce new entities, endpoints, fields, payment behavior, shipping behavior, review behavior, coupons, disputes, fulfillment, or marketplace ranking semantics.

## Sequence

### Phase 1: Discovery and Purchase Confidence

Goal: make the existing Home and Marketplace flows feel like fashion-commerce browsing surfaces.

Allowed mobile work:

- add marketplace discovery modules using documented `GET /marketplace/items`
- improve marketplace card hierarchy using existing image, title, price, condition, and status fields
- make Marketplace Detail prioritize image, price, status, condition, WH Pay, seller chat, and documented AI styling entry points
- keep stale loaded content visible while refreshing
- use first-load skeletons only when no usable content exists

Out of scope without canonical updates:

- personalized marketplace ranking
- reviews
- shipping guarantees
- dispute flows
- coupons
- seller ratings
- price history

### Phase 2: Search, Filters, and Continuity

Goal: make browsing faster without adding undocumented backend behavior.

Allowed mobile work:

- improve presentation-only search against fields already returned by APIs
- improve active filter visibility
- preserve loaded list state and scroll context where screen architecture allows
- add clearer empty, error, and retry states
- prefetch safe first-page data through existing GET cache behavior
- show applied search, filter, and sort summaries near the affected list so users can return to the full feed or closet without navigating away
- make empty states actionable by routing to the documented creation flow or clearing presentation-only refinements

Out of scope without canonical updates:

- server-side brand, size, fit, delivery, or review filters not documented in the API contract
- saved searches
- push notifications for search results

### Phase 3: Closet, AI Styling, and Commerce Bridge

Goal: make WearHouse's closet and AI advantages visible during shopping.

Allowed mobile work:

- expose existing recommendation and virtual try-on entry points more prominently from marketplace detail
- explain that AI styling uses the user's closet and documented marketplace context
- improve closet/outfit cards so users can inspect actual items faster
- show marketplace price, condition, and fixed-item context inside recommendation and virtual try-on entry flows using fields already returned by documented marketplace APIs
- provide direct navigation between marketplace detail, recommendation, and virtual try-on only through existing route parameters that map to canonical `source_marketplace_item_id` or `marketplace_item_id` request fields

Out of scope without canonical updates:

- persistent taste profiles beyond documented user fields
- AI-generated marketplace listings
- AI-created outfits without backend validation

### Phase 4: Transaction, Chat, and WH Pay UX Polish

Goal: make the documented transaction flow clearer and less error-prone.

Allowed mobile work:

- strengthen WH Pay confirmation and PIN presentation
- show documented order and wallet history entry points
- improve chat list and room presentation using existing ChatRoom and Message fields
- keep pending local message presentation subordinate to backend confirmation
- show documented marketplace listing status and price context inside chat list and chat room product headers
- allow chat rooms to route buyers back to the existing marketplace detail purchase flow for active listings; chat must not verify payment or mutate listing status directly

Out of scope without canonical updates:

- read receipts
- typing indicators
- attachments
- offers
- refunds beyond WH Pay Core v1 cancellation
- shipping or dispute timelines

### Phase 5: Brand and Component System

Goal: make WearHouse feel visually coherent as a fashion app.

Allowed mobile work:

- normalize cards, badges, buttons, empty states, loading states, and bottom-sheet presentation
- improve typography hierarchy and image-first layouts
- reduce unnecessary explanatory copy on repeated-use screens
- keep controls compact and scan-friendly
- make reusable empty states action-oriented with a clearly visible primary CTA when the current screen has a documented next action
- keep search fields self-contained by providing local clear affordances without introducing saved search or server-side search behavior

Out of scope without canonical updates:

- new branded loyalty systems
- promotions
- editorial CMS or campaign systems
