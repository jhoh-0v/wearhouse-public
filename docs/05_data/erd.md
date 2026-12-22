# Entity Relationship Overview

## Purpose

This document describes the high-level entity relationships used in the WearHouse platform.

It provides a conceptual overview of how core entities relate to each other.

This document is **explanatory** and does **not** define authoritative schemas, fields, or API contracts.

Authoritative definitions are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md
- docs/canonical/service_spec.md

If any conflict occurs, canonical documents always take precedence.

---

# Scope

This document describes relationships between core canonical entities only.

It does not introduce new entities, redefine schema fields, or override canonical ownership rules.

---

# Core Entities

The WearHouse platform uses the following canonical core entities:

- User
- ClothingItem
- Outfit
- Recommendation
- RecommendationFeedback
- Post
- MarketplaceItem
- ChatRoom
- Message
- MediaAsset

Definitions for these entities are authoritative only in the canonical layer.

---

# Relationship Overview

## User and ClothingItem

A User may own multiple ClothingItem entities.

A ClothingItem belongs to one User.

This relationship represents a user's personal closet.

---

## User and Outfit

A User may create multiple Outfit entities.

An Outfit belongs to one User.

An Outfit may reference multiple ClothingItem entities.

This relationship represents a composed look created from items in the user's closet.

---

## Outfit and ClothingItem

An Outfit may include one or more ClothingItem entities.

A ClothingItem may appear in multiple Outfit entities.

This is a many-to-many conceptual relationship.

The exact storage model is defined in canonical specifications.

---

## User and Recommendation

A User may receive multiple Recommendation entities.

A Recommendation belongs to one User.

A Recommendation may reference one or more Outfit structures or outfit candidates, depending on canonical recommendation definitions.

Recommendation structure must follow the authoritative recommendation contract.

---

## Recommendation and RecommendationFeedback

A Recommendation may have associated RecommendationFeedback.

RecommendationFeedback belongs to a Recommendation and is created by a User.

This relationship supports learning and evaluation of recommendation quality.

---

## User and Post

A User may create multiple Post entities.

A Post belongs to one User.

Posts represent community content created by users.

---

## Post and MediaAsset

A Post may reference one or more MediaAsset entities.

A MediaAsset may be associated with a Post.

This allows community content to include uploaded images or related media.

---

## User and MarketplaceItem

A User may create multiple MarketplaceItem entities.

A MarketplaceItem belongs to one User as its seller or owner within marketplace workflows.

MarketplaceItem represents an item listed for marketplace interactions.

---

## MarketplaceItem and MediaAsset

A MarketplaceItem may reference one or more MediaAsset entities.

A MediaAsset may be associated with a MarketplaceItem.

This supports listing images and related marketplace media.

---

## ClothingItem and MediaAsset

A ClothingItem may reference one or more MediaAsset entities.

A MediaAsset may be associated with a ClothingItem.

This supports clothing photos and derived media representations.

---

## User and MediaAsset

A User may indirectly own or control MediaAsset entities through related domain entities such as ClothingItem, Post, or MarketplaceItem.

Media ownership and access rules are governed by backend services and canonical specifications.

---

# Conceptual Relationship Summary

The core conceptual relationships can be summarized as follows:

- User owns ClothingItem entities
- User creates Outfit entities
- Outfit references ClothingItem entities
- User receives Recommendation entities
- Recommendation may have RecommendationFeedback
- User creates Post entities
- Post may reference MediaAsset entities
- User creates MarketplaceItem entities
- MarketplaceItem may reference MediaAsset entities
- ClothingItem may reference MediaAsset entities

---

# Relationship Boundaries

This document does not define:

- schema fields
- database table structures
- join table names
- API payloads
- ownership rules that conflict with service specifications

Those definitions must be taken only from canonical documents.

---

# Service Ownership Alignment

Entity ownership must remain aligned with canonical service boundaries.

Examples:

- User is owned by the User domain
- ClothingItem is owned by the Closet domain
- Outfit is owned by the Outfit domain
- Recommendation and RecommendationFeedback are owned by the Recommendation domain
- Post is owned by the Community domain
- MarketplaceItem is owned by the Marketplace domain
- MediaAsset is owned by the Media domain

Service ownership is authoritative only in:

- docs/canonical/service_spec.md
- docs/canonical/entity_index.md

---

# AI Development Notes

For AI-assisted implementation, the following rules are important:

- only canonical entity names may be used
- non-canonical entities must not be invented
- relationships described here are conceptual only
- field-level implementation must follow canonical schemas
- recommendation-related structures must follow authoritative recommendation specifications

This prevents schema drift and hallucinated entity creation.

---

# Summary

This document provides a conceptual relationship overview for WearHouse core entities.

It is intended to help readers understand how canonical entities relate to one another without redefining schemas or introducing new domain objects.

All authoritative data definitions remain in the canonical specification layer.