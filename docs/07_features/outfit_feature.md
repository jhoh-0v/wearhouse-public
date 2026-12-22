# Outfit Feature

## Document Purpose

This document describes the outfit management functionality of the WearHouse platform.

The outfit feature allows users to compose, store, and browse outfits created from clothing items in their personal closet.

This document explains feature behavior, user workflows, and system responsibilities.

This document **does not define authoritative schemas, APIs, or entity structures**.

Authoritative specifications are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md

If conflicts occur, canonical specifications always take precedence.

---

# Feature Overview

The outfit feature enables users to organize clothing items into reusable outfit combinations.

Key capabilities include:

- creating outfits from existing closet items
- naming outfits
- adding optional outfit descriptions
- browsing previously saved outfits
- deleting saved outfits

Outfit records reference existing clothing items and do not duplicate clothing metadata.

---

# Feature Scope

The outfit feature includes the following capabilities:

- creating outfits
- browsing saved outfits
- storing optional outfit metadata
- deleting saved outfits owned by the authenticated user

The following capabilities are **outside the scope** of this feature:

- automatic outfit creation
- collaborative outfit editing
- outfit sharing behavior beyond canonical references from other features
- outfit recommendation ranking logic

If these capabilities are introduced in the future, they must first be defined in the canonical layer.

---

# Canonical Entities

The outfit feature uses the following canonical entities:

Outfit  
ClothingItem  
User

Entity definitions are located in:

docs/canonical/canonical_data_schema.md

This document must not redefine entity schemas.

---

# Outfit Structure Constraint

Each outfit belongs to exactly one user and references existing ClothingItem records owned by that user.

The relationship structure is:

```text
User
  ->
Outfit
  ->
ClothingItem
```

Outfit records must not embed ClothingItem schema data.

Outfit records must not modify referenced ClothingItem metadata.

---

# User Workflows

## Create Outfit

Typical workflow:

1. The user selects clothing items from their closet.
2. The user optionally provides a name and description.
3. The mobile client sends an outfit creation request.
4. Backend services validate clothing item references and ownership.
5. A canonical Outfit entity is created.

The saved outfit becomes available for later browsing and reference by other features.

---

## Browse Outfits

Typical workflow:

1. The mobile client requests saved outfits.
2. Backend services retrieve outfits belonging to the authenticated user.
3. Outfits are returned to the mobile client.
4. The mobile client renders the outfit collection.

Pagination must follow canonical API rules.

---

## Delete Outfit

Typical workflow:

1. The user chooses to delete one of their saved outfits.
2. The mobile client sends an outfit deletion request.
3. Backend services verify the outfit exists and belongs to the authenticated user.
4. Backend services verify the outfit is not referenced by a post or persisted recommendation context.
5. The Outfit Service deletes the canonical Outfit entity.

Deleting an outfit must not delete or modify any referenced ClothingItem records.
Deleting an outfit must be rejected while it is referenced by another canonical entity.

Mobile outfit list views may classify an outfit by the sale status of its referenced clothing items for
presentation filtering. If any referenced clothing item is linked to a `sold` marketplace listing, the outfit belongs
to the user-facing `판매 완료` bucket; otherwise, if any referenced clothing item is linked to `draft`, `active`, or
`reserved`, the outfit belongs to `판매 중`; otherwise it belongs to `없음`. This classification must not persist on
`Outfit` and must not modify referenced `ClothingItem` or `MarketplaceItem` records.

---

# Backend Responsibilities

Backend services are responsible for:

- validating outfit creation requests
- verifying clothing item ownership
- storing canonical Outfit entities
- retrieving user-owned outfits
- deleting user-owned outfits

Backend services remain the authoritative source of outfit data.

---

# API Interaction

All outfit operations must follow:

docs/canonical/api_contract.md

Important API endpoints include:

POST /outfits  
GET /outfits
DELETE /outfits/{outfit_id}

API request and response payloads must conform to canonical entity schemas.

---

# Relationship with Other Features

The outfit feature interacts with several platform features.

## Closet System

Outfits are composed only from clothing items stored in the user's closet.

Closet management is defined in:

docs/07_features/closet_system.md

---

## Recommendation Feature

Users may save recommendation results as outfits only through explicit outfit creation.

Recommendation generation does not automatically create outfits.

Recommendation workflows are defined in:

docs/07_features/recommendation_feature.md

---

## Virtual Try-On Feature

Users may preview clothing combinations before or without saving them as outfits.

Try-on previews do not automatically create Outfit entities.

Virtual try-on workflows are defined in:

docs/07_features/virtual_tryon_feature.md

---

# Data Ownership Rules

Outfits belong to the user who created them.

Ownership rules include:

- users may create outfits from their own clothing items
- users may view their own outfits
- users may delete their own outfits
- other users must not access another user's outfit collection unless future canonical behavior defines sharing

Backend services enforce all ownership validation.

---

# Scope Constraints

The outfit feature must not introduce new domain entities outside canonical specifications.

The feature must remain aligned with:

docs/canonical/service_spec.md

Any schema or API changes must occur in the canonical layer first.

---

# Summary

The outfit feature manages user-created outfit combinations built from canonical ClothingItem records.

Key principles include:

- outfits are represented by the canonical Outfit entity
- outfits reference existing user-owned clothing items only
- backend services validate outfit ownership and item references
- recommendation and try-on workflows do not create outfits automatically
- canonical schemas define entity structures
