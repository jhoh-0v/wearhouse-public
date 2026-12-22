# Service Specification

This document defines the canonical service boundaries in the WearHouse system.

Each service is responsible for specific entities and domain logic.

Services must not mutate entities owned by other services.

This document defines:

- service ownership
- entity ownership
- service responsibilities
- cross-service access rules
- lifecycle ownership
- AI system interaction boundaries

If conflicts occur between documents, the canonical layer takes precedence.

---

# Service List

The WearHouse system defines the following services.

User Service
Closet Service
Outfit Service
Recommendation Service
Community Service
Marketplace Service
Payment Service
Media Service
Chat Service

---

# User Service

## Purpose

Manages user identity and profile information.

## Owned Entities

User
UserBlock

## Responsibilities

- create user accounts
- manage authentication credentials
- issue access tokens
- issue refresh tokens
- refresh access tokens
- return the authenticated user's profile
- return documented public author profile fields for existing users
- create and remove authenticated-user block relationships
- update user profile information
- manage authenticated-user account visibility
- expose the authenticated user's WH Pay PIN configured status without exposing PIN material
- own the final persistence of canonical `User.profile_image_url`
- coordinate authenticated profile image change completion when that workflow is documented in the canonical API
- store only the stable profile image reference on `User`, not uploaded image binary data
- enforce user uniqueness rules
- own the internal-only `User.password_hash` credential field
- store only secure password hashes and never plaintext passwords

## Cross-Service Rules

Other services may reference `User.id` but must not modify user profile fields.
Public user profile reads must expose only documented author display fields and must not expose private profile, credential, payment, or measurement fields.
Public user profile reads for private accounts must be limited to the account owner.
User block relationships must hide public profile and community content between the blocker and blocked user.

Only User Service may create, update, or verify internal credential fields such as `password_hash`.
Internal credential fields must not appear in external API payloads.
User Service may expose a boolean credential configuration status only when it is documented as a transport response and does not include credential material.
When a documented profile image change workflow exists, User Service may coordinate Media Service-backed storage handling, but only User Service may persist the final `User.profile_image_url` value.
User Service must not persist time-limited signed media URLs as canonical profile image values.
User Service must not store uploaded profile image binary content in relational `User` persistence.
When User Service persists a backend-relative profile image access path, the backend must serve that path through documented Media Service-backed handling.

## AI Interaction Rules

AI systems must not generate or modify User entities.

---

# Closet Service

## Purpose

Manages the user's clothing inventory.

## Owned Entities

ClothingItem

## Responsibilities

- create clothing items
- store clothing metadata
- update clothing attributes
- maintain ownership relationships with users

## Cross-Service Rules

- Outfit Service may reference clothing items
- Recommendation Service may reference clothing items
- Marketplace Service may reference clothing items
- Community Service may reference clothing items

- Closet Service may validate whether a `ClothingItem` is still referenced by other canonical entities before deletion
- Closet Service must not automatically clean up, modify, or mutate referencing `Outfit`, `Post`, `MarketplaceItem`, or `Recommendation` entities during clothing-item deletion
- `Recommendation` references are historical recommendation outputs and must not block `ClothingItem` deletion

No service may modify ClothingItem attributes except Closet Service.

## AI Interaction Rules

AI clothing analysis may propose attributes, but:

- backend services must validate attributes
- AI must not create clothing items directly

---

# Outfit Service

## Purpose

Manages outfit compositions created by users.

## Owned Entities

Outfit

## Responsibilities

- create outfits
- update outfit metadata
- maintain relationships with clothing items
- delete outfits owned by the authenticated user

## Cross-Service Rules

Outfit Service may reference ClothingItem IDs.

Outfit Service must not modify ClothingItem attributes.
Outfit Service may validate whether an outfit is still referenced by other canonical entities before deletion.
Outfit Service must not automatically clean up, modify, or mutate referencing `Post` or `Recommendation` entities during outfit deletion.

## AI Interaction Rules

AI systems may generate outfit suggestions but must not persist outfits without backend validation.

---

# Recommendation Service

## Purpose

Generates personalized fashion recommendations.

## Owned Entities

Recommendation
RecommendationFeedback

## Responsibilities

- generate recommendation results
- store recommendation outputs
- list stored recommendation history for the authenticated user
- mark stored recommendation results as dismissed when the authenticated user deletes them from history
- store user feedback on recommendations

## Cross-Service Rules

Recommendation Service may reference:

- ClothingItem
- Outfit
- User
- MarketplaceItem, for read-only availability filtering of user-owned clothing items
- Post, for read-only style context when generating recommendations from visible community posts

Recommendation Service must not modify these entities.
Recommendation Service must not use clothing items referenced by another user's post as recommendation outputs unless those same items also belong to the authenticated user's available closet.

## AI Interaction Rules

AI recommendation models may generate:

- clothing item suggestions
- outfit suggestions

However:

- AI must reference existing entity IDs
- AI must not invent clothing items
- AI must not create new outfits

All AI outputs must be validated before persistence.

---

# Community Service

## Purpose

Manages social content created by users.

## Owned Entities

Post
Comment
PostLike
PostBookmark
PostHide
PostReport

## Responsibilities

- create posts
- create comments
- create and remove post likes
- create and remove post bookmarks
- create and remove authenticated-user post hides
- create post reports
- update or delete comments owned by the authenticated user
- expose documented post like counts and authenticated-user like state as transport response fields
- expose documented post bookmark counts and authenticated-user bookmark state as transport response fields
- manage post visibility
- manage post lifecycle
- exclude hidden posts from ordinary feed and post discovery responses for the hiding user
- enforce user block and account-visibility visibility constraints before returning community content

## Cross-Service Rules

Community Service may reference:

- User
- Outfit
- ClothingItem
- MediaAsset

Community Service must not modify those entities.

## AI Interaction Rules

AI systems must not generate or modify posts automatically unless explicitly triggered by users.

---

# Marketplace Service

## Purpose

Manages peer-to-peer marketplace listings.

## Owned Entities

MarketplaceItem

## Responsibilities

- create marketplace listings
- manage listing status
- enforce seller ownership rules
- apply canonical listing lifecycle transitions
- perform logical removal of listings without physically deleting `MarketplaceItem`

## Cross-Service Rules

Marketplace Service may reference:

- User
- ClothingItem
- MediaAsset

Marketplace Service must not modify clothing item metadata.
Marketplace Service may create a listing from a newly uploaded clothing photo only by invoking a documented Closet Service upload workflow first; the created `MarketplaceItem` must still reference the resulting canonical `ClothingItem`.
Marketplace Service may expose documented listing presentation fields derived from referenced `ClothingItem` data, such as stable listing image URL and clothing category, without persisting those fields on `MarketplaceItem`.
Marketplace Service must preserve persisted references such as `ChatRoom.marketplace_item_id` when a listing is removed.
Marketplace Service must not physically delete `MarketplaceItem` rows as part of Marketplace lifecycle v1.
Marketplace Service may update `MarketplaceItem.status` to `sold` only through a documented Payment Service completion workflow after verified payment.
Marketplace Service must not verify or persist payment gateway transactions directly.

## AI Interaction Rules

AI systems must not modify marketplace listings.

AI may assist in generating listing descriptions, but:

- sellers must confirm the final content.

---

# Payment Service

## Purpose

Manages WH Pay orders and external payment gateway verification for marketplace transactions.

## Owned Entities

Order
PaymentTransaction
WalletLedgerEntry

## Responsibilities

- create WH Pay orders for active marketplace listings
- generate server-owned `merchant_uid` values
- provide client payment session data required to open an external payment SDK or payment widget
- verify external payment gateway results before marking an order as paid
- persist payment transaction records after backend verification
- persist WH Pay wallet ledger entries for recharge and verified payment events
- expose authenticated-user marketplace order history and WH Pay wallet ledger history
- mark failed or cancelled orders according to documented payment workflows
- coordinate verified marketplace completion with Marketplace Service
- prevent payment amount forgery by comparing gateway-confirmed amount with canonical `Order.total_amount`
- avoid logging sensitive payment data

## Cross-Service Rules

Payment Service may reference:

- MarketplaceItem
- User

Payment Service must not modify MarketplaceItem fields directly except through a controlled Marketplace Service operation documented for verified WH Pay completion.
Payment Service must not create or modify ClothingItem data.
Payment Service must not store raw card numbers, authentication credentials, or other sensitive payment method details.
Payment Service stores only canonical order data, payment transaction identifiers required by `PaymentTransaction`, and canonical WH Pay ledger entries required by `WalletLedgerEntry`.

## Internal Payment Rules

Payment Service manages WH Pay as an internal virtual wallet system. It may deduct from `User.virtual_balance` when a verified WH Pay order completes.
External payment gateway communication is out of scope for WH Pay Core v1.
The implementation must not depend on third-party payment SDKs or external payment widgets for WH Pay order completion.

## AI Interaction Rules

AI systems must not create orders, verify payments, generate payment gateway identifiers, or modify payment state.

---

# Media Service

## Purpose

Manages uploaded media assets.

## Owned Entities

MediaAsset

## Responsibilities

- store uploaded files
- manage media metadata
- provide media access URLs
- provide stable backend-managed media references required by documented domain workflows

## Cross-Service Rules

Other services may reference MediaAsset IDs.

Media metadata must only be modified by Media Service.
Media Service may use a documented Community Service read interface to determine whether a media asset is referenced by an active public post before allowing non-owner read access.
When a documented profile image change workflow exists, Media Service may store the uploaded image and provide the backend-managed URL material required by User Service, but Media Service must not update `User` fields directly.
Media Service must keep uploaded profile image binary content in media storage. Relational storage may contain only canonical media metadata and stable references.

## AI Interaction Rules

AI systems may analyze media content but must not modify MediaAsset metadata.

Backend orchestration modules such as virtual try-on may coordinate preview generation and request Media Service persistence, but persisted preview outputs remain owned by Media Service.

---

# Chat Service

## Purpose

Supports communication between buyers and sellers regarding marketplace listings.

## Owned Entities

ChatRoom
Message

## Responsibilities

- create chat rooms
- store chat messages
- enforce participant access rules
- delete chat rooms when requested by an authenticated participant

## Cross-Service Rules

Chat Service may reference:

- User
- MarketplaceItem

Chat Service must not modify MarketplaceItem metadata.

## Chat Room Rules

- a chat room must reference exactly one marketplace item
- a chat room must have exactly two participants
- deleting a chat room removes the room and its messages for both participants
- participants must be buyer and seller

## Message Rules

- messages must belong to a chat room
- only chat participants may send messages

## AI Interaction Rules

AI systems must not generate chat messages automatically.

AI must not access private chat data unless explicitly permitted.

---

# Cross-Service Access Rules

Services must never directly access another service's database tables.

Allowed pattern

Service A → API → Service B

Forbidden pattern

Service A → Database of Service B

---

# AI System Boundary Rules

AI systems are not services.

AI systems must remain stateless and must not own persistent entities.

AI systems may only:

- analyze media
- generate recommendations
- suggest clothing attributes

AI systems must never:

- create entities directly
- modify canonical entities
- invent entity IDs
- invent schema fields

All AI outputs must be validated by backend services before persistence.

---

# Service Evolution Rules

When introducing a new service:

- entity ownership must be defined
- service boundaries must be documented
- cross-service dependencies must be declared

Services must not introduce new entities without updating:

canonical_data_schema.md
entity_index.md
service_spec.md
