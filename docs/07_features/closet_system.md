# Closet System

## Document Purpose

This document describes the clothing management functionality of the WearHouse platform.

The closet system allows users to manage their personal clothing collections and provides the foundational data used by several other platform features.

This document explains feature behavior, user workflows, and system responsibilities.

This document **does not define authoritative schemas or entity structures**.

Authoritative specifications are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md

If conflicts occur, canonical specifications always take precedence.

---

# Feature Overview

The closet system enables users to store and manage clothing items they own.

Each clothing item represents a physical piece of clothing belonging to a user.

Closet data supports several core platform capabilities, including:

- outfit creation
- recommendation generation
- virtual try-on rendering
- marketplace listings

The closet system serves as the **primary data source for clothing information** in the platform.

---

# Feature Scope

The closet system includes the following capabilities:

- creating clothing items
- uploading clothing images
- editing clothing metadata
- viewing clothing collections
- deleting clothing items

The following capabilities are **outside the scope** of this feature:

- clothing purchase tracking
- clothing inventory from external stores
- clothing resale transactions
- clothing ownership transfers

If these capabilities are introduced in the future, they must first be defined in the canonical layer.

---

# Canonical Entities

The closet system uses the following canonical entities:

ClothingItem  
MediaAsset  
User

Entity definitions are located in:

docs/canonical/canonical_data_schema.md

This document must not redefine entity schemas.

---

# Closet Structure

Each user owns a personal closet containing clothing items.

The canonical persistent relationship structure is:

```text
User
  ->
ClothingItem
```

Canonical `ClothingItem` records store image location through the `image_url` field defined in the canonical schema.

For Closet Upload Core v1, `ClothingItem.image_url` must store a stable, reusable, non-expiring URL or storage path for the clothing image.

`ClothingItem.image_url` must not store a signed or time-limited URL.

When the persisted `ClothingItem.image_url` is an S3-compatible stable storage
path, backend API responses may return a Media Service-generated
client-renderable presentation URL for display without changing the persisted
canonical value.

Backend upload workflows may coordinate with media-processing infrastructure, but ClothingItem persistence must follow the canonical schema and API contract.

For Closet Upload Core v1, backend upload workflows create a canonical `MediaAsset` through Media Service-managed storage.

The created `MediaAsset` is the source of truth for the stored object, and `ClothingItem.image_url` is derived from that same stored object.

No persistent `MediaAsset` reference is stored on `ClothingItem` unless the canonical schema is updated first.

For S3-compatible storage, closet images should be stored under the
`media/closet/{yyyy}/{MM}/{dd}/` operational prefix. This prefix is not a
canonical field and must not be exposed as a new API contract.

Each clothing item belongs to exactly one user.
Each clothing item may have a nullable user-entered `title` for display in closet, outfit, recommendation, virtual try-on, and marketplace selection UI.
Each clothing item stores color in the canonical `color` string field. Active clients and backend validation must use the controlled v1 color palette, and may represent multiple significant colors as distinct comma-separated palette values in that single field.

---

# Clothing Item Lifecycle

Clothing items follow a lifecycle controlled by backend services.

Typical lifecycle stages include:

```text
created
updated
deleted
```

### Created

A clothing item is created after a user submits clothing information or uploads a clothing image.

### Updated

Users may update clothing metadata such as:

- category
- color
- material
- style attributes

### Deleted

Users may remove clothing items from their closet.

Deletion must be validated by backend services.

---

# User Workflows

## Add Clothing Item

Typical workflow:

1. The user selects a clothing image.
2. The mobile client uploads the image to backend APIs.
3. Backend services validate the upload using the Media Core v1 image rules.
4. Backend services store the image and create a canonical `MediaAsset`.
5. Backend services resolve a stable canonical image URL or storage path for `ClothingItem.image_url`.
6. AI analysis may extract clothing attributes.
7. Backend services validate extracted attributes and apply required fallbacks for canonical persistence.
8. A ClothingItem entity is created only if canonical metadata validation succeeds.

The clothing item becomes part of the user's closet.

---

## Edit Clothing Metadata

Users may update clothing attributes.

Typical workflow:

1. The user opens a clothing item.
2. The user edits metadata fields.
3. The mobile client sends an update request.
4. Backend services validate the request.
5. The ClothingItem entity is updated.

Only canonical schema fields may be modified.
The nullable `title` field is user-editable metadata owned by Closet Service. Blank-only title input must be normalized to `null`.

For active v1 mobile UX, `color` editing should use a controlled fashion-commerce color palette with visible swatches
instead of freeform text input. The client may display Korean labels such as `아이보리`, `차콜`, or `라이트 블루`, but
the value sent to backend APIs must be the normalized lowercase English palette value defined in
`docs/04_ai/clothing_metadata_schema.md`.

---

## Delete Clothing Item

Users may remove clothing items from their closet.

Typical workflow:

1. The user selects a clothing item.
2. The user requests deletion.
3. Backend services validate ownership.
4. Backend services validate whether the clothing item is referenced by any blocking canonical entity.
5. The clothing item is deleted only if no blocking canonical reference exists.

Deletion is rejected when any blocking canonical reference exists.

Blocking canonical references are limited to:

- `Outfit.clothing_item_ids`
- `Post.clothing_item_ids`
- `MarketplaceItem.clothing_item_id`

`Post.clothing_item_ids` is blocking only while `Post.status` is not `deleted`.
Persisted `Recommendation.recommended_item_ids` are historical recommendation outputs and must not block clothing item deletion.

Blocked deletion must return canonical `CLOTHING_ITEM_IN_USE`.

Closet item deletion is owner-only.

Closet item deletion must not use a soft-delete lifecycle unless the canonical schema is updated first.

Closet item deletion must not automatically clean up, modify, or mutate referencing entities.

Mobile closet views may hide clothing items linked to `sold` marketplace listings by default through a
presentation-only sale-status filter. The filter must be derived from existing `MarketplaceItem.status` values and
must not change deletion rules, introduce a `ClothingItem` selling field, or mutate marketplace records.

---

# Media Handling

Clothing image upload may use backend media-processing workflows.

Typical workflow:

User uploads image  
-> backend processing  
-> MediaAsset created in Media Service-managed storage  
-> stable canonical image URL resolved for ClothingItem.image_url  
-> association with ClothingItem.image_url

Media storage and access rules follow canonical specifications.

Clothing items reference their persisted image through the canonical `image_url` field.

For Closet Upload Core v1:

- uploads inherit the Media Core v1 validation rules for `image/jpeg`, `image/png`, and `image/webp` up to `10 MB`
- unsupported file types use canonical `MEDIA_INVALID_TYPE`
- storage failures use canonical `MEDIA_UPLOAD_FAILED`
- invalid AI output or invalid canonical metadata use canonical `CLOTHING_ITEM_INVALID_METADATA`
- if media upload succeeds but metadata validation fails, the `MediaAsset` remains stored and the `ClothingItem` is not created

---

# Backend Responsibilities

Backend services are responsible for:

- validating clothing item ownership
- storing clothing items
- coordinating image upload and storage workflows
- coordinating AI clothing analysis
- validating clothing metadata
- retrieving clothing collections

Backend services remain the authoritative source of closet data.

---

# API Interaction

All closet operations must follow:

docs/canonical/api_contract.md

Important API endpoints include:

POST /closet/items  
POST /closet/items/upload  
GET /closet/items  
GET /closet/items/{clothing_item_id}  
PATCH /closet/items/{clothing_item_id}  
DELETE /closet/items/{clothing_item_id}

API request and response payloads must conform to canonical entity schemas.

---

# Relationship with Other Features

The closet system supports several platform features.

## Outfit System

Users may combine clothing items to create outfits.

Outfits reference clothing items stored in the closet.

Outfit workflows are defined in:

docs/07_features/outfit_feature.md

---

## Recommendation Feature

Recommendation generation uses clothing items stored in the user's closet.

Recommendation workflows are defined in:

docs/07_features/recommendation_feature.md

---

## Marketplace Feature

Users may create marketplace listings using clothing items from their closet.

Marketplace listings reference clothing items without modifying the original clothing data.
Closet screens may display a derived selling or sold indicator when a clothing item is referenced by a non-removed MarketplaceItem, but this indicator must come from MarketplaceItem data and must not be stored as a ClothingItem field.
For recommendation generation, clothing items referenced by non-removed MarketplaceItems are treated as temporarily
unavailable and must be excluded from recommendation candidates.

---

## Virtual Try-On Feature

Virtual try-on previews use clothing images stored in the closet.

Rendering processes retrieve canonical clothing image data through backend-controlled workflows.

---

# Data Ownership Rules

Closet data is owned by the user who created the clothing items.

Ownership rules include:

- users may view their own clothing items
- users may modify their own clothing items
- users may delete their own clothing items
- other users must not access another user's closet

Backend services enforce all ownership validation.

---

# AI Integration

AI services may assist with clothing analysis.

Typical AI tasks include:

- clothing category detection
- color recognition
- season estimation
- style attribute extraction

For Recognition Core v1, automatic material and pattern detection is out of scope.
Those nullable canonical fields may be populated only through validated user input, manual correction, or a later
documented recognition specification.

AI outputs must be validated by backend services before persistence.

AI services must not create new entities or schema fields.

---

# Scope Constraints

The closet system must not introduce new domain entities outside canonical specifications.

All schema changes must occur in the canonical layer.

The feature must remain aligned with:

docs/canonical/service_spec.md

---

# Summary

The closet system manages user-owned clothing collections and provides the foundational data used by multiple platform features.

Key principles include:

- clothing items are represented by canonical ClothingItem entities
- persisted clothing image references use the canonical `image_url` field
- backend services validate clothing operations
- AI may assist in clothing analysis but cannot modify schema structures
- canonical schemas define entity structures
- closet data supports outfit creation, recommendation, marketplace, and virtual try-on features
