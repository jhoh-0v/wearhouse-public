# Entity Index

This document lists all canonical entities defined in the WearHouse system.

The purpose of this index is to provide a quick reference for developers, AI agents, and system documentation.

This document does not define entity schemas.

All schema definitions are located in:

`canonical_data_schema.md`

If conflicts occur, the canonical data schema document takes precedence.

---

# Canonical Entity List

The WearHouse system defines the following canonical entities.

User
ClothingItem
Outfit
Recommendation
RecommendationFeedback
Post
Comment
PostLike
PostBookmark
PostHide
UserBlock
PostReport
MarketplaceItem
Order
PaymentTransaction
WalletLedgerEntry
MediaAsset
ChatRoom
Message

---

# Entity Ownership

Each entity belongs to a specific service.

Service ownership defines which service is responsible for creating, updating, and validating the entity.

| Entity | Owner Service |
|------|------|
| User | User Service |
| ClothingItem | Closet Service |
| Outfit | Outfit Service |
| Recommendation | Recommendation Service |
| RecommendationFeedback | Recommendation Service |
| Post | Community Service |
| Comment | Community Service |
| PostLike | Community Service |
| PostBookmark | Community Service |
| PostHide | Community Service |
| UserBlock | User Service |
| PostReport | Community Service |
| MarketplaceItem | Marketplace Service |
| Order | Payment Service |
| PaymentTransaction | Payment Service |
| WalletLedgerEntry | Payment Service |
| MediaAsset | Media Service |
| ChatRoom | Chat Service |
| Message | Chat Service |

---

# Entity Relationships

This section describes high-level relationships between entities.

User
→ owns ClothingItem
→ creates Outfit
→ creates Post
→ creates Comment
→ creates UserBlock
→ creates PostReport
→ creates MarketplaceItem
→ participates in ChatRoom
→ sends Message

ClothingItem
→ belongs to User
→ may be used in Outfit

Outfit
→ belongs to User
→ references ClothingItem

Recommendation
→ generated for User
→ references ClothingItem

RecommendationFeedback
→ belongs to Recommendation
→ created by User

Post
→ created by User
→ may include MediaAsset

Comment
→ belongs to Post
→ created by User

PostLike
→ belongs to Post
→ created by User

PostBookmark
→ belongs to Post
→ created by User

PostHide
→ belongs to Post
→ created by User

UserBlock
→ created by User
→ targets User

PostReport
→ belongs to Post
→ created by User

MarketplaceItem
→ created by User
→ may include MediaAsset
→ may create ChatRoom

MediaAsset
→ may belong to ClothingItem
→ may belong to Post
→ may belong to MarketplaceItem

ChatRoom
→ associated with MarketplaceItem
→ contains Messages

Message
→ belongs to ChatRoom
→ created by User

---

Order
belongs to MarketplaceItem
belongs to buyer User
belongs to seller User
may have PaymentTransaction

PaymentTransaction
belongs to Order
records external payment gateway result

WalletLedgerEntry
belongs to User
may belong to Order
records internal WH Pay wallet balance movement

# Entity Schema Authority

The following rules apply.

- entity schemas must be defined only in `canonical_data_schema.md`
- this document must not redefine entity fields
- API documents must not introduce new entity fields
- AI systems must not infer entity attributes that are not defined in canonical schema

---

# AI Safety Rules

AI agents must follow these rules when generating code or documentation.

- only entities defined in this index may be used
- entity names must match canonical naming
- AI must not invent new entities
- entity relationships must follow canonical schema definitions
