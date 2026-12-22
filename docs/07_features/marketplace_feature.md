# Marketplace Feature

## Document Purpose

This document describes the marketplace functionality of the WearHouse platform.

The marketplace feature allows users to publish clothing listings and browse listings created by other users.

This document explains feature behavior, user workflows, and system responsibilities.

This document **does not define authoritative schemas, APIs, or entity structures**.

Authoritative specifications are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md

If conflicts occur, canonical specifications always take precedence.

---

# Feature Overview

The marketplace feature enables users to sell clothing items from their personal closet.

Users may publish listings, browse listings from other users, and communicate with sellers through the chat system.

Key capabilities include:

- creating marketplace listings
- browsing listings
- viewing listing details
- managing seller listings
- contacting sellers through chat
- purchasing active listings through WH Pay

The marketplace system supports listing discovery and WH Pay purchase completion through the canonical Payment Service.

---

# Feature Scope

The marketplace feature includes the following capabilities:

- creating listings from closet clothing items
- creating listings from a new uploaded clothing photo by first registering the photo as a closet ClothingItem
- browsing marketplace listings
- viewing listing details
- updating seller listings
- removing listings
- initiating communication with sellers
- creating WH Pay orders for active listings
- completing marketplace purchases after backend-verified payment

The following capabilities are **outside the scope** of this feature:

- shipping management
- dispute resolution
- provider refund workflows beyond WH Pay Core v1 cancellation

If these capabilities are introduced in the future, they must first be defined in the canonical layer.

---

# Canonical Entities

The marketplace feature uses the following canonical entities:

MarketplaceItem
Order
PaymentTransaction
ClothingItem
MediaAsset
User

Entity definitions are located in:

docs/canonical/canonical_data_schema.md

This document must not redefine entity schemas.

---

# Marketplace Listing Constraint

Marketplace listings must reference clothing items that exist in the seller's closet before the listing is persisted.

The relationship structure is:

```text
User Closet
     ->
ClothingItem
     ->
MarketplaceItem
```

A marketplace listing must reference exactly one ClothingItem.

Marketplace listings **must not duplicate clothing metadata** from ClothingItem entities.

When a seller starts from the marketplace registration screen with a direct photo or gallery image, the backend must run the same Closet Upload Core v1 workflow used by `POST /closet/items/upload`, create a canonical `ClothingItem` owned by the seller, and then create the `MarketplaceItem` referencing that clothing item.
The closet item itself does not store a selling status field. Any selling, reserved, or sold indicator in the closet UI must be derived from the linked `MarketplaceItem.status`.
Clothing items linked to non-removed MarketplaceItems are unavailable for outfit recommendation. This includes
`draft`, `active`, `reserved`, and `sold`; only `removed` releases the clothing item back to recommendation candidate
selection.

---

# Listing Lifecycle

Marketplace listings follow a lifecycle controlled by backend services.

Canonical lifecycle states include:

```text
draft
active
reserved
sold
removed
```

### Draft

The listing is created but not yet publicly visible.

### Active

The listing is visible to other users and may receive buyer inquiries.

### Reserved

The listing is temporarily unavailable for general purchase flow changes and may be linked to in-progress seller or buyer interactions defined elsewhere.

### Sold

The listing has been completed and is no longer available.
In WH Pay Core v1, a listing may become `sold` only after Payment Service verifies a successful payment and coordinates completion with Marketplace Service.

### Removed

The listing is no longer available.

Seller-driven lifecycle transitions are controlled by backend validation.

For Marketplace lifecycle v1, seller-driven transitions are limited to:

- `draft -> active`
- `draft -> removed`
- `active -> removed`
- `reserved -> removed`
- `removed -> removed`
- `sold -> sold`

Seller-driven transitions to `reserved` or `sold` are out of scope for Marketplace lifecycle v1.
Payment-driven transition to `sold` is in scope only through the documented WH Pay completion workflow.

Marketplace removal is logical removal only.

MarketplaceItem rows must not be physically deleted in Marketplace lifecycle v1.

Persisted references such as `ChatRoom.marketplace_item_id` must remain valid after listing removal.

---

# User Workflows

## Create Marketplace Listing

Typical workflow:

1. The seller selects a clothing item from their closet.
2. The seller enters listing information such as title and price.
3. The mobile client sends a listing creation request.
4. Backend services validate the request.
5. A MarketplaceItem entity is created.
6. The listing is stored in draft state.

Listings may later transition to active state.

## Create Marketplace Listing From Uploaded Photo

Typical workflow:

1. The seller selects or captures a clothing image in the marketplace registration flow.
2. The mobile client submits the image and listing fields to the documented marketplace upload endpoint.
3. Backend services validate listing input before creating persistent data.
4. Backend services invoke the Closet Service upload workflow to create a canonical `ClothingItem`.
5. Marketplace Service creates a draft `MarketplaceItem` referencing the created `ClothingItem`.
6. The listing appears in marketplace management and the clothing item appears in the seller's closet with a derived selling indicator.

---

## Browse Marketplace Listings

Users may browse marketplace listings.

Typical workflow:

1. The mobile client requests marketplace listings.
2. Backend services retrieve active listings.
3. Listings are returned to the mobile client.
4. The mobile client displays listing previews.

Filtering and sorting logic are handled by backend services.

---

## View Listing Details

Users may open individual listings.

Listing detail screens may display:

- listing title
- listing description
- listing price
- clothing imagery derived through canonical references
- seller information

All listing data originates from backend APIs.

Users may request a virtual try-on preview for an active listing through the Virtual Try-On API.
The marketplace listing remains unchanged, and the generated preview is owned by the requesting user through the Media Service.

## Purchase with WH Pay

Typical workflow:

1. A buyer opens an active marketplace listing or a chat room related to the listing.
2. The buyer chooses WH Pay.
3. The mobile client requests `POST /payment/orders`.
4. Payment Service creates a pending canonical `Order` and returns SDK session data.
5. The mobile client displays an internal WH Pay confirmation modal and prompts the user for a 6-digit WH Pay PIN.
6. After entering the PIN, the mobile client sends `POST /payment/verify`.
7. Payment Service verifies the buyer's internal `User.virtual_balance` and deducts the order amount if sufficient.
8. If verification succeeds, Payment Service stores a `PaymentTransaction`, marks the `Order` as `paid`, and coordinates Marketplace Service to mark the listing as `sold`.
9. If payment fails or the buyer cancels before verification, the mobile client routes to a safe failure state and may call `POST /payment/cancel` for a pending order.

The mobile client must not treat provider success alone as purchase completion.
Backend verification is required before any order is marked paid.

## View Trade and WH Pay History

Users may view marketplace order history where they are the buyer or seller.

Users may also view WH Pay wallet ledger history for recharge and verified payment events.

History reads must come from Payment Service-owned canonical `Order` and `WalletLedgerEntry` records.

---

## Manage Seller Listings

Sellers may manage their own listings.

Typical operations include:

- updating listing information
- changing listing status
- removing listings

Backend services validate ownership before applying modifications.

In Marketplace lifecycle v1:

- sellers may update `title`, `description`, `price`, and `condition`
- sellers may update `status` only through the canonical allowed lifecycle transitions
- sellers may not directly set `reserved` or `sold`
- removing a listing means changing its status to `removed`
- removing a listing must not modify the referenced `ClothingItem`

---

# Media Handling

Marketplace listing experiences may display imagery related to the referenced clothing item.

The canonical `MarketplaceItem` entity does not define its own media reference fields.

Typical workflow:

User opens listing detail
-> backend resolves the referenced ClothingItem
-> client renders canonical listing data with canonical clothing imagery when available

Media storage and ownership rules follow canonical specifications.

Marketplace APIs may expose a documented transport-only `image_url` field derived from the referenced `ClothingItem.image_url`.
This field must not be persisted on `MarketplaceItem` and must not duplicate clothing metadata.
If the referenced `ClothingItem.image_url` is an S3-compatible stable storage path, this transport-only field may be returned as a Media Service-generated client-renderable presentation URL.
Marketplace APIs may also expose a documented transport-only `category` field derived from the referenced
`ClothingItem.category`. This field exists so clients can show the listing category and guide marketplace-origin
recommendation and virtual try-on flows without persisting duplicate clothing metadata on `MarketplaceItem`.

---

# Backend Responsibilities

Backend services are responsible for:

- validating listing creation requests
- verifying clothing item ownership
- storing marketplace listings
- managing listing state transitions
- retrieving listing data
- enforcing seller permissions
- coordinating verified payment completion when invoked by Payment Service

Backend services remain the authoritative source of marketplace data.

---

# API Interaction

All marketplace operations must follow:

docs/canonical/api_contract.md

Important API endpoints include:

POST /marketplace/items
POST /marketplace/items/upload
GET /marketplace/items
GET /marketplace/items/{marketplace_item_id}
PATCH /marketplace/items/{marketplace_item_id}
DELETE /marketplace/items/{marketplace_item_id}

WH Pay uses the canonical Payment API:

POST /payment/orders
POST /payment/verify
POST /payment/cancel

API request and response payloads must conform to canonical entity schemas.

---

# Relationship with Other Features

The marketplace feature interacts with several platform features.

## Closet System

Marketplace listings originate from clothing items stored in the user's closet.

Closet management is defined in:

docs/07_features/closet_system.md

---

## Chat Feature

Buyers may contact sellers through the chat system.

Chat interactions occur within the context of marketplace listings.

Chat functionality is defined in:

docs/07_features/chat_feature.md

---

## Media Handling

Listing imagery may be rendered only through canonical media-capable entities or canonical clothing image fields.

Media management rules are defined in canonical specifications.

---

# Data Ownership Rules

Marketplace listings belong to the seller who created them.

Ownership rules include:

- sellers may modify their own listings
- sellers may remove their listings
- other users may only view listings

ClothingItem ownership remains separate from marketplace listing ownership.

---

# Scope Constraints

The marketplace feature must not introduce new domain entities outside canonical specifications.

The feature must remain aligned with:

docs/canonical/service_spec.md

Entities such as the following must not be introduced unless defined in canonical specifications:

Transaction
Shipment

WH Pay introduces canonical `Order` and `PaymentTransaction` entities owned by Payment Service.
Marketplace feature code must not persist payment gateway transaction details directly.

---

# Summary

The marketplace feature allows users to publish and browse clothing listings derived from closet items.

Key principles include:

- listings reference canonical ClothingItem entities
- listing imagery must be resolved through canonical media-capable entities or canonical clothing image fields
- backend services validate listing operations
- chat communication occurs within marketplace listing contexts
- canonical schemas define entity structures
- WH Pay transaction and payment completion are in scope through Payment Service
