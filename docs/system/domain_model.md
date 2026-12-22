# Domain Model

This document describes the conceptual domain model of the WearHouse platform.

It explains the relationships between the primary entities used throughout the system.

Authoritative entity schemas are defined in:

docs/canonical/canonical_data_schema.md

---

# Core Domain Entities

The WearHouse system is built around the following core entities:

- User
- ClothingItem
- Outfit
- Recommendation
- Post
- Comment
- MarketplaceItem
- ChatRoom
- Message
- MediaAsset

These entities represent the primary domain objects of the system.

---

# Entity Relationships

## User

A User represents a person using the WearHouse platform.

A user may:

- own clothing items
- create outfits
- receive recommendations
- create community posts
- create marketplace listings

---

## ClothingItem

A ClothingItem represents an individual piece of clothing owned by a user.

Relationships:

User → ClothingItem (ownership)

Clothing items may be referenced by:

- outfits
- recommendations
- marketplace listings

Clothing items must not be duplicated across services.

---

## Outfit

An Outfit represents a combination of clothing items.

Relationships:

Outfit → ClothingItem (reference)

An outfit does not own clothing items.
It only references items owned by the user.

---

## Recommendation

A Recommendation represents an AI-generated styling suggestion.

Relationships:

Recommendation → ClothingItem (reference)

Recommendations must only reference existing clothing items.

Recommendations must not generate new clothing items.

---

## Post

A Post represents a community content item.

Relationships:

Post → User (author)
Post → Outfit (optional reference)

Posts may reference clothing items or outfits but do not own them.

---

## Comment

A Comment represents a response to a post.

Relationships:

Comment → Post
Comment → User

---

## MarketplaceItem

A MarketplaceItem represents a listing created for selling clothing items.

Relationships:

MarketplaceItem → User (seller)
MarketplaceItem → ClothingItem (reference)

Marketplace listings reference clothing items but do not own their metadata.

---

## MediaAsset

A MediaAsset represents an uploaded media resource.

Media assets may be referenced by:

- clothing items
- posts
- marketplace listings
- user profiles

---

# Domain Model Constraints

The following rules apply across the domain model.

Clothing items are owned by users.

Outfits reference clothing items but do not own them.

Recommendations must reference existing clothing items.

Posts may reference outfits or clothing items but do not own them.

Marketplace listings reference clothing items but do not own clothing metadata.

Media assets store binary resources and may be referenced by multiple entities.