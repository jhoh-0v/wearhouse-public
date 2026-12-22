# Storage Architecture

## Purpose

This document describes how persistent data is stored within the WearHouse platform.

It explains the types of storage systems used and how application data is organized across those systems.

This document is **explanatory** and does not define authoritative schema structures.

Authoritative definitions are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md
- docs/canonical/service_spec.md

If conflicts occur, canonical specifications always take precedence.

---

# Storage Overview

The WearHouse platform uses multiple storage systems to persist application data.

These systems include:

- relational databases for structured application data
- object storage for media files

Backend services coordinate all storage interactions.

Mobile clients and AI services do not directly access storage systems.

---

# Relational Data Storage

Structured application data is stored in relational databases.

Typical stored entities include:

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

The schema for these entities is defined in:

docs/canonical/canonical_data_schema.md

Relational storage is used for:

- structured entity data
- entity relationships
- system metadata
- user-generated content records

Database structure must follow canonical schema definitions.

---

# Media Storage

Media files such as images are stored in object storage systems.

For Media Core v1, the canonical backend storage target is:

- S3-compatible object storage

Examples of stored media include:

- clothing images
- profile images
- community post images
- marketplace listing images
- virtual try-on generated images

Media files themselves are not stored directly in relational databases.

Instead, relational records reference media stored in object storage.

---

# MediaAsset Entity

Media files are represented in the system through the MediaAsset entity.

MediaAsset records typically represent:

- the location of the stored file
- metadata describing the file
- associations with domain entities
- a Media Service-generated signed access URL exposed through `storage_url`

For Media Core v1:

- `storage_url` must be a time-limited signed URL
- `storage_url` must not be treated as a permanent client reference
- the Media Service is responsible for generating and regenerating signed URLs when media metadata is returned
- S3-compatible object keys should use the operational prefix pattern `media/{namespace}/{yyyy}/{MM}/{dd}/{media_asset_id}.{extension}`
- supported storage namespaces are:
  - `uploads` for generic `POST /media/upload` files
  - `closet` for closet clothing image uploads
  - `profile` for profile image uploads
  - `virtual-try-on` for generated virtual try-on previews
- namespace prefixes are operational storage paths only and must not introduce new canonical entities or API fields
- generic post or marketplace media remains under `uploads` until a documented media purpose contract is introduced

For Closet Upload Core v1:

- `ClothingItem.image_url` is not a signed URL field
- `ClothingItem.image_url` must store a stable, non-expiring URL or storage path for the clothing image
- `ClothingItem.image_url` must be reusable across sessions
- `ClothingItem.image_url` is derived from the same stored object represented by the created `MediaAsset`
- no persistent `MediaAsset` reference is stored on `ClothingItem` unless the canonical schema is updated first
- when the persisted value is an S3-compatible stable storage path, API responses may use a Media Service-generated client-renderable presentation URL without updating the persisted `ClothingItem.image_url`

For Profile Image Core v1:

- profile image binary content is stored in object storage through backend-managed media handling
- profile image binary content is not stored directly in the relational `users` table
- `User.profile_image_url` stores only a stable, non-expiring backend-managed image URL or backend-relative media access path
- `User.profile_image_url` is derived from media storage output after backend validation succeeds
- backend-relative profile image paths must be resolvable by mobile clients against the configured backend API base URL
- when the persisted value is an S3-compatible stable storage path, profile API responses may use a Media Service-generated client-renderable presentation URL without updating the persisted `User.profile_image_url`
- non-null profile image changes must use the canonical profile image upload workflow
- `PATCH /users/me` may clear `User.profile_image_url` by setting it to `null`, but must not set a raw URL, signed URL, data URL, or storage path directly
- no persistent `User -> MediaAsset` reference is stored unless the canonical schema is updated first

MediaAsset entities may be referenced by:

- ClothingItem
- Post
- MarketplaceItem
- Outfit related media
- AI-generated images

Authoritative definitions of MediaAsset are defined in canonical schemas.

---

# Storage Access Rules

All persistent data access is performed by backend services.

Access patterns follow strict rules.

Mobile applications may access data only through backend APIs.

Backend services may read and write:

- relational databases
- object storage systems

AI services must not access storage systems directly.

AI services receive structured input from backend services and return structured outputs.

---

# Service Ownership and Storage

Each domain service manages storage related to the entities it owns.

Examples include:

Closet domain manages ClothingItem storage.

Outfit domain manages Outfit storage.

Recommendation domain manages Recommendation and RecommendationFeedback.

Community domain manages Post storage.

Marketplace domain manages MarketplaceItem storage.

Media domain manages MediaAsset storage.

Ownership rules are defined in:

docs/canonical/service_spec.md

---

# Media Upload Process

Media files enter the system through backend APIs.

Typical process:

1. The mobile client uploads a media file to the backend.

2. The backend stores the file in S3-compatible object storage.

3. A MediaAsset entity is created in relational storage.

4. The Media Service generates a signed `storage_url` for client access.

5. Domain entities may reference the MediaAsset record.

For Closet Upload Core v1, the clothing upload flow uses the same stored object to derive a stable `ClothingItem.image_url` while keeping `MediaAsset.storage_url` as the signed access URL managed by Media Service.

For Profile Image Core v1, the profile image upload flow uses Media Service-managed storage to derive the stable value persisted as `User.profile_image_url`; the relational User row stores that reference only, not the image bytes. Local development may use a backend-relative media access path such as `/media/local/{file_name}` so Expo clients on phones can render uploaded images through the backend host.

For S3-compatible runtimes, Media Service stores objects under purpose-oriented
prefixes such as:

```text
media/uploads/2026/06/02/{media_asset_id}.jpg
media/closet/2026/06/02/{media_asset_id}.jpg
media/profile/2026/06/02/{media_asset_id}.jpg
media/virtual-try-on/2026/06/02/{media_asset_id}.jpg
```

This prefix structure supports bucket browsing, lifecycle policy targeting,
cost inspection, and orphan cleanup jobs without changing canonical API
payloads.

This approach separates binary media storage from structured relational data.

---

# AI Generated Media

Some media assets may be generated by AI systems.

Examples include:

- virtual try-on images
- generated outfit previews

AI services return generated media to backend services.

Backend services store generated files in object storage and create MediaAsset records.

For Virtual Try-On Core v1:

- successful preview generation stores the generated image through Media Service-managed storage
- successful preview responses return canonical `MediaAsset.storage_url` using signed URL semantics
- failed preview generation does not create a persisted `MediaAsset`

AI systems must not store media files directly.

---

# Data Consistency

Backend services are responsible for maintaining data consistency between:

- relational entities
- referenced MediaAsset records
- stored object files

Validation may include:

- verifying referenced media exists
- ensuring entity references remain valid
- removing unused media when appropriate

Consistency enforcement is implemented by backend services.

---

# Security Considerations

Storage systems must ensure secure access to user data.

Security controls include:

- authenticated API access
- controlled backend access to storage systems
- restricted public access to media files
- Media Service-generated signed URLs for media retrieval
- secure storage of sensitive user information

For Media Core v1, media access URLs must be short-lived signed URLs and must not be treated as permanent public URLs.

Sensitive data must be protected according to system security policies.

---

# Relationship to Other Architecture Documents

This document describes storage infrastructure for persistent data.

Related documents include:

system_architecture.md  
service_architecture.md  
ai_architecture.md  
mobile_app_architecture.md

These documents describe other parts of the platform architecture.

---

# Summary

The WearHouse storage architecture follows these principles:

- relational databases store structured application entities
- object storage stores binary media files
- Media Core v1 uses S3-compatible object storage
- MediaAsset entities represent stored media
- Media Service generates signed media access URLs
- backend services coordinate all storage operations
- AI services do not access storage directly
- canonical specifications define authoritative data schemas

These principles ensure reliable and maintainable data storage across the platform.
