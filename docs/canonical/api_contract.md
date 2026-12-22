# API Contract

This document defines the canonical API contract for the WearHouse system.

All implementations must strictly follow the endpoints, request schemas, response schemas, and validation rules defined here.

AI agents must not invent additional endpoints, request fields, response fields, or alternative API flows.

This document is the single source of truth for application-level API behavior.

---

# Global API Rules

## Protocol

All APIs use HTTPS.

## Data Format

All request and response bodies use JSON unless explicitly stated otherwise.

## Authentication

Authenticated endpoints require a bearer token.

Authorization header format:

`Authorization: Bearer <access_token>`

## Content Type

JSON requests must use:

`Content-Type: application/json`

File upload endpoints use:

`Content-Type: multipart/form-data`

## ID Format

All IDs must be UUID strings.

## Timestamp Format

All timestamps must use ISO8601 UTC format.

Example:

`2025-01-15T10:30:00Z`

## Error Handling

All error responses must follow the canonical error response schema.

Error response schema:

```json
{
  "error": {
    "code": "string",
    "message": "string"
  }
}
```

## Pagination

Paginated list responses must follow this structure:

```json
{
  "items": [],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 100,
    "total_pages": 5
  }
}
```

## Response Envelope Rule

Unless explicitly defined otherwise, successful responses must follow this structure:

```json
{
  "data": {}
}
```

---

# Auth API

## POST /auth/signup

Creates a new user account.

Authentication required: no

### Request

```json
{
  "email": "user@example.com",
  "password": "string",
  "username": "string",
  "display_name": "string"
}
```

### Validation Rules

- email must be unique
- username must be unique
- password minimum security requirements for Auth/Profile v1 are:
  - minimum 8 characters
  - maximum 72 characters
  - must include at least one letter
  - must include at least one number
  - must not equal the submitted email
  - must not equal the submitted username
- invalid signup payloads, including password-rule failures, must return canonical `INVALID_REQUEST`
- duplicate email must return canonical `USER_EMAIL_ALREADY_EXISTS`
- duplicate username must return canonical `USER_USERNAME_ALREADY_EXISTS`

### Processing Rules

- successful signup creates a canonical `User`
- the submitted password must be stored only as a secure hash in the internal-only canonical `User.password_hash` field
- plaintext passwords must never be persisted
- Auth/Profile v1 signup defaults are:
  - `profile_image_url = null`
  - `account_visibility = public`
  - `gender = prefer_not_to_say`
  - `age_group = twenties`
  - `height_cm = null`
  - `weight_kg = null`
- `created_at` and `updated_at` are system-generated

### Response

```json
{
  "data": {
    "user": {
      "id": "UUID",
      "email": "user@example.com",
      "username": "string",
      "display_name": "string",
      "profile_image_url": null,
      "account_visibility": "public",
      "gender": "prefer_not_to_say",
      "age_group": "twenties",
      "height_cm": null,
      "weight_kg": null,
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z"
    }
  }
}
```

---

## POST /auth/login

Authenticates a user.

Authentication required: no

### Request

```json
{
  "identifier": "user@example.com",
  "email": "user@example.com",
  "password": "string"
}
```

### Rules

- `identifier` may contain either `User.email` or `User.username`
- `email` remains accepted as a backward-compatible alias for email-based login
- requests must provide either `identifier` or `email`
- invalid identifier/password combinations must return canonical `AUTH_INVALID_CREDENTIALS`
- submitted passwords must be verified against the stored internal-only `User.password_hash` value owned by User Service
- successful login returns a new `access_token`, a new `refresh_token`, and the canonical minimal user payload shown below

### Response

```json
{
  "data": {
    "access_token": "string",
    "refresh_token": "string",
    "user": {
      "id": "UUID",
      "email": "user@example.com",
      "username": "string",
      "display_name": "string"
    }
  }
}
```

---

## POST /auth/refresh

Refreshes an access token.

Authentication required: no

### Request

```json
{
  "refresh_token": "string"
}
```

### Rules

- Auth/Profile v1 refresh tokens have a lifetime of 30 days from issuance
- Auth/Profile v1 refresh tokens may be reused until expiry
- Auth/Profile v1 does not rotate refresh tokens
- Auth/Profile v1 refresh remains stateless and does not require refresh-token persistence
- successful refresh returns a new `access_token` only
- successful refresh must not return a new `refresh_token`
- malformed, invalid, or expired refresh tokens must return canonical `AUTH_REFRESH_TOKEN_INVALID`

### Response

```json
{
  "data": {
    "access_token": "string"
  }
}
```

---

## Auth API Rules

- Auth/Profile v1 safe implementation order is:
  - `GET /users/me`
  - `GET /users/me/dashboard`
  - `PATCH /users/me`
  - `POST /auth/signup`
  - `POST /auth/login`
  - `POST /auth/refresh`
- internal credential fields, including `password_hash`, must never appear in external API requests or responses
- protected endpoints with a missing bearer token must return canonical `AUTH_UNAUTHORIZED`
- protected endpoints with a malformed bearer token must return canonical `AUTH_TOKEN_INVALID`
- protected endpoints with an expired access token must return canonical `AUTH_TOKEN_EXPIRED`
- protected endpoints with an otherwise invalid access token must return canonical `AUTH_TOKEN_INVALID`

---

# User API

## GET /users/me

Returns the authenticated user profile.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "UUID",
    "email": "user@example.com",
    "username": "string",
    "display_name": "string",
    "profile_image_url": null,
    "account_visibility": "public",
    "gender": "prefer_not_to_say",
    "age_group": "twenties",
    "height_cm": null,
    "weight_kg": null,
    "virtual_balance": 0,
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

---

## GET /users/me/dashboard

Returns profile dashboard summary metrics for the authenticated user.

Authentication required: yes

### Response

```json
{
  "data": {
    "clothing_item_count": 12,
    "outfit_count": 4,
    "post_count": 3,
    "marketplace_item_count": 2,
    "received_like_count": 18,
    "preferred_brand": "WearHouse",
    "preferred_color": "black",
    "today_outfit_title": "Weekend casual"
  }
}
```

### Response Rules

- response fields are derived dashboard metrics and must not be persisted as a separate canonical entity
- counts must be scoped to the authenticated user
- `preferred_brand`, `preferred_color`, and `today_outfit_title` may be `null`
- response must not include private credential fields, payment PIN data, or body measurements

---

## GET /users/suggestions

Returns public user suggestions for cold-start community discovery.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440301",
      "display_name": "Daily Dresser",
      "profile_image_url": "/media/local/550e8400-e29b-41d4-a716-446655440000.jpg",
      "public_post_count": 8,
      "received_like_count": 42
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- response items are transport-only public user suggestion summaries and must not be persisted as a separate canonical entity
- suggested users must have `account_visibility = public`
- suggested users must not include the authenticated user
- suggested users must not include users in a block relationship with the authenticated user
- suggested users should have at least one active public post
- `public_post_count` must be derived from active public `Post` records
- `received_like_count` must be derived from `PostLike` records on active public posts
- pagination must follow the global API pagination rules
- response must not include `email`, `username`, internal credential fields, payment fields, body measurements, or preference fields

---

## GET /users/{user_id}/public-profile

Returns the public profile fields needed to render another user's author display.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "UUID",
    "display_name": "string",
    "profile_image_url": "/media/local/550e8400-e29b-41d4-a716-446655440000.jpg"
  }
}
```

### Response Rules

- response must include only public author display fields
- response must not include `email`, `username`, internal credential fields, payment fields, body measurements, or preference fields
- `profile_image_url` may be `null`
- if the user does not exist, the API must return canonical `USER_NOT_FOUND`
- if the target user has `account_visibility = private` and is not the authenticated user, the API must return canonical `USER_PROFILE_PRIVATE`
- response must not modify or extend the canonical `User` entity

---

## POST /users/me/blocks/{blocked_user_id}

Blocks another user for the authenticated user.

Authentication required: yes

### Request

No request body.

### Request Rules

- `blocked_user_id` must reference an existing `User`
- `blocked_user_id` must not be the authenticated user's own `User.id`
- the operation is idempotent; blocking an already-blocked user must return the current block state
- the API must not accept undocumented request fields

### Response

```json
{
  "data": {
    "blocked_user_id": "550e8400-e29b-41d4-a716-446655440301",
    "blocked": true
  }
}
```

### Response Rules

- response represents the authenticated user's current block state for the target user
- blocking hides public profile and public community content between the authenticated user and blocked user
- if the user does not exist, the API must return canonical `USER_NOT_FOUND`
- if the authenticated user attempts to block themselves, the API must return canonical `USER_BLOCK_SELF_FORBIDDEN`

---

## DELETE /users/me/blocks/{blocked_user_id}

Removes the authenticated user's block for another user.

Authentication required: yes

### Request

No request body.

### Request Rules

- `blocked_user_id` must reference an existing `User`
- the operation is idempotent; unblocking a user that is not blocked must return the current block state

### Response

```json
{
  "data": {
    "blocked_user_id": "550e8400-e29b-41d4-a716-446655440301",
    "blocked": false
  }
}
```

### Response Rules

- response represents the authenticated user's current block state for the target user
- if the user does not exist, the API must return canonical `USER_NOT_FOUND`

---

## GET /users/me/blocks

Returns users blocked by the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "blocked_user_id": "550e8400-e29b-41d4-a716-446655440301",
      "blocked": true
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- only block records owned by the authenticated user may be returned
- pagination must follow the global API pagination rules
- response must not expose blocked users' private credential fields

---

## DELETE /users/me

Withdraws the authenticated user's account.

Authentication required: yes

### Request

No request body.

### Processing Rules

- User Service must anonymize user-owned profile identifiers and private fields instead of exposing credential data after withdrawal
- User Service must make the user's email and username unusable for normal sign-in after withdrawal
- withdrawal must not delete canonical entities owned by other services
- withdrawal must not create new entities

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "deleted": true
  }
}
```

### Response Rules

- response must not include credential fields, payment PIN data, or body measurements
- if the authenticated user does not exist, the API must return canonical `USER_NOT_FOUND`

---

## PATCH /users/me

Updates the authenticated user profile.

Authentication required: yes

### Request

```json
{
  "display_name": "string",
  "profile_image_url": null,
  "account_visibility": "private",
  "gender": "male",
  "age_group": "twenties",
  "height_cm": 175,
  "weight_kg": 70
}
```

### Rules

- only fields defined in the canonical User schema may be updated
- `account_visibility` must be one of `public` or `private` when provided
- mutable fields are limited to:
  - `display_name`
  - `profile_image_url`
  - `account_visibility`
  - `gender`
  - `age_group`
  - `height_cm`
  - `weight_kg`
- immutable fields include:
  - `id`
  - `email`
  - `username`
  - `created_at`
- `updated_at` must be system-generated
- undefined fields must not be accepted
- `display_name` must be 1 to 40 characters when provided and must not be blank-only
- `PATCH /users/me` may only set `profile_image_url` to `null`
- non-null profile image changes must use `POST /users/me/profile-image`
- clients must not submit raw profile image URLs, signed URLs, data URLs, or storage paths through `PATCH /users/me`
- `account_visibility` must follow the canonical Account Visibility enum
- `gender` must follow the canonical Gender enum
- `age_group` must follow the canonical AgeGroup enum
- `height_cm` is nullable and must be an integer between 150 and 200 when non-null
- `weight_kg` is nullable and must be an integer between 30 and 150 when non-null
- omitted fields mean no change
- nullable fields may be explicitly set to `null` to clear their value:
  - `profile_image_url`
  - `height_cm`
  - `weight_kg`
- non-nullable mutable fields must not accept `null`:
  - `display_name`
  - `account_visibility`
  - `gender`
  - `age_group`

### Response

```json
{
  "data": {
    "id": "UUID",
    "email": "user@example.com",
    "username": "string",
    "display_name": "string",
    "profile_image_url": "string",
    "account_visibility": "private",
    "gender": "male",
    "age_group": "twenties",
    "height_cm": 175,
    "weight_kg": 70,
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z"
  }
}
```

---

## POST /users/me/profile-image

Changes the authenticated user's profile image using an uploaded file.

Authentication required: yes

### Content Type

`multipart/form-data`

### Request Fields

- file: binary file

### Request Rules

- the request must not accept undocumented fields
- the uploaded file must pass backend validation before any profile update is persisted
- supported MIME types must follow the same canonical image constraints used by Media Core v1 uploads:
  - `image/jpeg`
  - `image/png`
  - `image/webp`
- uploaded file size must not exceed `10 MB`
- unsupported file types must return canonical `MEDIA_INVALID_TYPE`
- malformed or missing file input must return canonical `INVALID_REQUEST`

### Processing Rules

- the backend must treat this flow as a backend-managed profile image change workflow
- the backend may coordinate Media Service storage handling, but the final authenticated user profile update remains owned by User Service
- the backend must update only the authenticated user's canonical `profile_image_url`
- the backend must not persist a time-limited signed URL as `profile_image_url`
- the image binary must not be stored directly in the relational `users` table
- the uploaded image must be stored through Media Service-managed media storage
- relational persistence must store only canonical metadata and a stable profile image reference
- the final stored `profile_image_url` must be a stable, non-expiring backend-managed image URL or backend-relative media access path compatible with canonical User rules
- backend-relative profile image paths must be served by the backend so mobile clients can resolve them against their configured API base URL
- local-development backend-relative profile image access paths may be unauthenticated so native image rendering components can fetch them without custom request headers
- if upload or validation fails, the existing `profile_image_url` must remain unchanged
- automatic cleanup of previously replaced profile image resources is outside the scope of Auth/Profile v1 unless separately documented

### Response

```json
{
  "data": {
    "id": "UUID",
    "email": "user@example.com",
    "username": "string",
    "display_name": "string",
    "profile_image_url": "/media/local/550e8400-e29b-41d4-a716-446655440000.jpg",
    "account_visibility": "public",
    "gender": "male",
    "age_group": "twenties",
    "height_cm": 175,
    "weight_kg": 70,
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `User` schema
- `profile_image_url` must satisfy the canonical User rule for a stable, non-expiring backend-managed image URL or backend-relative media access path when non-null
- when the persisted `profile_image_url` is a non-renderable storage path such as an S3-compatible stable storage URL, profile API responses may return a Media Service-generated client-renderable presentation URL without changing the persisted canonical value
- response-time presentation URL generation must not persist signed or time-limited URLs into `User.profile_image_url`
- response must not include non-canonical fields

---

## GET /users/me/payment-pin/status

Returns whether the authenticated user has configured a WH Pay payment PIN.

Authentication required: yes

### Response

```json
{
  "data": {
    "configured": true
  }
}
```

### Response Rules

- `configured` must be `true` only when the authenticated user has a stored payment PIN hash
- response must not include the payment PIN, the payment PIN hash, or any PIN reset material
- response must not include non-documented fields

---

## POST /users/me/payment-pin

Sets or updates the authenticated user's payment PIN for WH Pay transactions.

Authentication required: yes

### Request

```json
{
  "current_payment_pin": "654321",
  "payment_pin": "123456"
}
```

### Request Fields

- payment_pin: string (required, must be exactly 6 digits)
- current_payment_pin: string (conditionally required, must be exactly 6 digits when present)

### Request Rules

- the request must not accept undocumented fields
- `payment_pin` must be a 6-digit numeric string
- `payment_pin` must not be empty or null
- `current_payment_pin` is required when the authenticated user already has a payment PIN
- `current_payment_pin` must match the authenticated user's existing payment PIN before a stored PIN may be changed
- `current_payment_pin` may be omitted only when the authenticated user does not have a stored payment PIN
- invalid formats must return canonical `INVALID_REQUEST`
- missing or incorrect `current_payment_pin` for an existing PIN must return canonical `PAYMENT_PIN_INVALID`

### Processing Rules

- the backend must hash the payment PIN using a secure hashing algorithm (e.g., BCrypt) before persisting
- plaintext PINs must never be stored in the database
- the backend must update only the authenticated user's canonical `payment_pin` hash
- the backend must not log or transmit plaintext PINs in any logs or responses
- successful PIN changes must update the user's `updated_at` timestamp

### Response

```json
{
  "data": {
    "id": "UUID",
    "email": "user@example.com",
    "username": "string",
    "display_name": "string",
    "profile_image_url": "/media/local/550e8400-e29b-41d4-a716-446655440000.jpg",
    "account_visibility": "public",
    "gender": "male",
    "age_group": "twenties",
    "height_cm": 175,
    "weight_kg": 70,
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `User` schema
- response must not include the payment PIN or any PIN-related sensitive data
- response must not include non-canonical fields

---

# Closet API

## POST /closet/items

Creates a clothing item using structured metadata without image upload.

Authentication required: yes

### Request

```json
{
  "title": "Black Cotton Jacket",
  "image_url": "string",
  "category": "top",
  "color": "black",
  "material": "cotton",
  "pattern": "solid",
  "season": "all_season",
  "style_tags": ["casual"],
  "brand": "string"
}
```

### Response

```json
{
  "data": {
    "id": "UUID",
    "user_id": "UUID",
    "title": "Black Cotton Jacket",
    "image_url": "string",
    "category": "top",
    "color": "black",
    "material": "cotton",
    "pattern": "solid",
    "season": "all_season",
    "style_tags": ["casual"],
    "brand": "string",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

### Rules

- `title` is optional and nullable
- blank-only `title` values must be normalized to `null`

---

## POST /closet/items/upload

Uploads a clothing image and creates a clothing item through AI analysis.

Authentication required: yes

### Content Type

`multipart/form-data`

### Request Fields

- image: file
- title: string (optional)
- category: enum (optional)
- season: enum (optional)

### Processing Rules

- the uploaded media must be image-only for Closet Upload Core v1
- the uploaded file must pass the Media Core v1 validation rules:
  - allowed MIME types are `image/jpeg`, `image/png`, and `image/webp`
  - uploaded file size must not exceed `10 MB`
- unsupported upload types must be rejected with canonical `MEDIA_INVALID_TYPE`
- upload or storage failure must use canonical `MEDIA_UPLOAD_FAILED`
- before Media Service storage and AI analysis, backend may perform deterministic closet-image normalization that removes
  obvious phone-capture UI, empty borders, and non-garment whitespace, and centers the detected clothing region
- closet-image normalization must not introduce new request fields, response fields, entity fields, or persisted crop
  metadata
- if a confident normalized crop cannot be produced, backend must continue with the original validated image rather than
  failing the upload solely because normalization was inconclusive
- backend stores the uploaded image first through Media Service-managed storage
- the upload workflow creates a canonical `MediaAsset`
- `MediaAsset` is the source of truth for the stored object created during the upload workflow
- `ClothingItem.image_url` must be derived from the same stored object as the created `MediaAsset`
- `ClothingItem.image_url` must be a stable, non-expiring URL or storage path
- `ClothingItem.image_url` must not store a signed or time-limited `MediaAsset.storage_url`
- S3-compatible closet upload object keys should use the `media/closet/{yyyy}/{MM}/{dd}/` operational prefix
- `ClothingItem` persistence must not introduce a persistent `MediaAsset` reference field unless the canonical schema is updated first
- backend may call AI clothing analysis
- AI must only return attributes defined in the canonical schema
- backend persists only validated schema fields
- `season` must default to `all_season` if it is missing after combining optional request input and validated AI output
- `style_tags` must default to an empty array `[]` if validated AI output does not provide it
- `title` may be provided by the user and must be normalized to `null` when blank-only
- `category` and `color` remain required for successful `ClothingItem` creation
- invalid AI output or canonical metadata validation failure must use canonical `CLOTHING_ITEM_INVALID_METADATA`
- if upload succeeds but metadata validation fails, the created `MediaAsset` remains stored and the `ClothingItem` must not be created

### Response

```json
{
  "data": {
    "id": "UUID",
    "user_id": "UUID",
    "title": null,
    "image_url": "string",
    "category": "top",
    "color": "black",
    "material": "cotton",
    "pattern": "solid",
    "season": "all_season",
    "style_tags": ["casual"],
    "brand": null,
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `ClothingItem` schema
- successful Closet Upload Core v1 processing creates a `ClothingItem` only after backend validation completes
- Closet Upload Core v1 scope is limited to image upload, AI extraction, backend validation, and canonical `ClothingItem` persistence only
- when the persisted `ClothingItem.image_url` is a non-renderable storage path such as an S3-compatible stable storage URL, closet API responses may return a Media Service-generated client-renderable presentation URL without changing the persisted canonical value

---

## GET /closet/items

Returns the authenticated user's clothing items.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer
- category: enum (optional)
- season: enum (optional)

### Response

```json
{
  "items": [
    {
      "id": "UUID",
      "user_id": "UUID",
      "title": "Black Cotton Jacket",
      "image_url": "string",
      "category": "top",
      "color": "black",
      "material": "cotton",
      "pattern": "solid",
      "season": "all_season",
      "style_tags": ["casual"],
      "brand": "string",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

---

## GET /closet/items/{clothing_item_id}

Returns a single clothing item.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "UUID",
    "user_id": "UUID",
    "title": "Black Cotton Jacket",
    "image_url": "string",
    "category": "top",
    "color": "black",
    "material": "cotton",
    "pattern": "solid",
    "season": "all_season",
    "style_tags": ["casual"],
    "brand": "string",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

---

## PATCH /closet/items/{clothing_item_id}

Updates a clothing item.

Authentication required: yes

### Request

```json
{
  "title": "Black Cotton Jacket",
  "category": "top",
  "color": "navy",
  "material": "cotton",
  "pattern": "solid",
  "season": "spring",
  "style_tags": ["casual", "minimal"],
  "brand": "string"
}
```

### Rules

- only fields defined in the canonical ClothingItem schema may be updated
- user_id must not be mutable
- image_url must not be reassigned to another user asset
- blank-only `title` values must be normalized to `null`

### Response

```json
{
  "data": {
    "id": "UUID",
    "user_id": "UUID",
    "title": "Black Cotton Jacket",
    "image_url": "string",
    "category": "top",
    "color": "navy",
    "material": "cotton",
    "pattern": "solid",
    "season": "spring",
    "style_tags": ["casual", "minimal"],
    "brand": "string",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z"
  }
}
```

---

## DELETE /closet/items/{clothing_item_id}

Deletes a clothing item.

Authentication required: yes

### Rules

- only the clothing item owner may delete the clothing item
- physical deletion is allowed only when the clothing item has no blocking canonical references
- deletion must be rejected when any blocking canonical reference exists
- blocking canonical references are limited to:
  - `Outfit.clothing_item_ids`
  - `Post.clothing_item_ids`
  - `MarketplaceItem.clothing_item_id`
  - persisted `Recommendation.recommended_item_ids`
- `Post.clothing_item_ids` is blocking only while `Post.status` is not `deleted`
- blocked deletion must return canonical `CLOTHING_ITEM_IN_USE`
- blocked deletion must use HTTP `409 Conflict`
- deletion must not use a soft-delete lifecycle unless the canonical schema is updated first
- deletion must not automatically clean up, modify, or mutate referencing entities

### Response

```json
{
  "data": {
    "deleted": true,
    "id": "UUID"
  }
}
```

---

## Closet API Media Response Rules

- `ClothingItem.image_url` persistence must remain stable, reusable, and non-expiring
- closet API responses may use a Media Service-generated client-renderable presentation URL for `image_url` when the persisted value is a non-renderable storage path
- response-time presentation URL generation must not persist signed or time-limited URLs into `ClothingItem.image_url`

---

# Outfit API

## POST /outfits

Creates an outfit.

Authentication required: yes

### Request

```json
{
  "name": "Weekend Casual",
  "description": "string",
  "clothing_item_ids": ["UUID", "UUID"],
  "preview_media_asset_id": "UUID"
}
```

### Rules

- all clothing_item_ids must belong to the authenticated user
- all clothing_item_ids must reference existing clothing items
- `preview_media_asset_id` is nullable
- when provided, `preview_media_asset_id` must reference an existing `MediaAsset`
- virtual try-on save flows may persist the generated preview `MediaAsset.id` into `Outfit.preview_media_asset_id`

### Response

```json
{
  "data": {
    "id": "UUID",
    "user_id": "UUID",
    "name": "Weekend Casual",
    "description": "string",
    "clothing_item_ids": ["UUID", "UUID"],
    "preview_media_asset_id": "UUID",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

---

## GET /outfits

Returns the authenticated user's outfits.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "UUID",
      "user_id": "UUID",
      "name": "Weekend Casual",
      "description": "string",
      "clothing_item_ids": ["UUID", "UUID"],
      "preview_media_asset_id": "UUID",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

---

## GET /outfits/{outfit_id}

Returns one authenticated-user outfit.

Authentication required: yes

### Rules

- only the outfit owner may retrieve the outfit
- missing outfits return canonical `OUTFIT_NOT_FOUND`
- foreign outfits return canonical `OUTFIT_ACCESS_DENIED`

### Response

```json
{
  "data": {
    "id": "UUID",
    "user_id": "UUID",
    "name": "Weekend Casual",
    "description": "string",
    "clothing_item_ids": ["UUID", "UUID"],
    "preview_media_asset_id": "UUID",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

---

## DELETE /outfits/{outfit_id}

Deletes an outfit.

Authentication required: yes

### Rules

- only the outfit owner may delete the outfit
- physical deletion is allowed only when the outfit has no blocking canonical references
- deletion must be rejected when any blocking canonical reference exists
- blocking canonical references are limited to:
  - `Post.outfit_id`
  - `Recommendation.context.source_outfit_id`
- blocked deletion must return canonical `OUTFIT_IN_USE`
- blocked deletion must use HTTP `409 Conflict`
- deletion must not use a soft-delete lifecycle unless the canonical schema is updated first
- deleting an outfit must not delete or modify referenced `ClothingItem` entities
- deleting an outfit must not automatically clean up, modify, or mutate referencing entities

### Response

```json
{
  "data": {
    "deleted": true,
    "id": "UUID"
  }
}
```

### Error Rules

- missing outfits must return canonical `OUTFIT_NOT_FOUND`
- attempts to delete another user's outfit must return canonical `OUTFIT_ACCESS_DENIED`

---

# Recommendation API

## Weather Context API

Weather Context API resolves transient weather context before recommendation generation.

Weather context is not a canonical persistent entity.
It exists only to help clients populate canonical `Recommendation.context.weather_condition` and `Recommendation.context.temperature_celsius`.

Authentication required: yes

### GET /weather/current

Returns current weather context for coordinates.

#### Request

Query parameters:

- `latitude`: decimal, required
- `longitude`: decimal, required
- `location_label`: string, optional

#### Request Rules

- `latitude` must be between `-90` and `90`
- `longitude` must be between `-180` and `180`
- `location_label` is display-only and must not be persisted as recommendation context
- domestic Korean coordinates may use the Korea Meteorological Administration provider
- non-Korean coordinates must use the configured global weather provider

#### Response

```json
{
  "data": {
    "location_label": "서울",
    "weather_condition": "rain",
    "temperature_celsius": 18.5,
    "provider": "kma"
  }
}
```

#### Response Rules

- `weather_condition` must be a compact string suitable for canonical `Recommendation.context.weather_condition`
- `temperature_celsius` must be a Celsius value suitable for canonical `Recommendation.context.temperature_celsius`
- response must not contain raw provider payloads or provider credentials
- response must not create or modify any canonical entity

### GET /weather/locations

Searches locations for user-selected regional weather lookup.

#### Request

Query parameters:

- `query`: string, required

#### Request Rules

- `query` must contain at least 2 non-blank characters
- search results are transient selection candidates only
- selected coordinates may be passed to `GET /weather/current`

#### Response

```json
{
  "data": {
    "locations": [
      {
        "id": "openweather:tokyo-jp-35.6895-139.6917",
        "label": "Tokyo · JP",
        "latitude": 35.6895,
        "longitude": 139.6917,
        "country": "JP"
      }
    ]
  }
}
```

#### Error Rules

- invalid query or coordinates must use `INVALID_REQUEST`
- provider failures must use `SERVICE_UNAVAILABLE`
- weather context lookup must not introduce new canonical error response formats

## POST /recommendations/generate

Generates an AI recommendation based on the authenticated user's existing canonical data.

Authentication required: yes

### Request

```json
{
  "occasion": "work",
  "weather_condition": "rain",
  "temperature_celsius": 18.5,
  "preferred_style": "minimal",
  "excluded_item_ids": [
    "550e8400-e29b-41d4-a716-446655440000"
  ],
  "source_outfit_id": null,
  "source_marketplace_item_id": null
}
```

### Request Rules

- all request fields are optional
- request fields map to the canonical `Recommendation.context` structure
- `excluded_item_ids` must contain only existing authenticated-user `ClothingItem.id` values
- `excluded_item_ids` must not contain duplicated IDs
- `source_outfit_id` must reference an existing authenticated-user `Outfit.id` when provided
- `source_marketplace_item_id` must reference an existing `MarketplaceItem.id` with `status = active` when provided
- when `source_marketplace_item_id` is provided, the referenced listing's `MarketplaceItem.clothing_item_id` is used only as fixed styling context
- `source_post_id` is not accepted by `POST /recommendations/generate`; it is reserved for `POST /recommendations/from-post`
- the service may use the authenticated user's existing `ClothingItem` and `Outfit` data as recommendation inputs
- the service may use the active marketplace listing referenced by `source_marketplace_item_id` as fixed context, but must not add that listing's clothing item to `recommended_item_ids`
- the API must not accept non-canonical recommendation fields

### Processing Rules

- recommendation generation must produce a canonical `Recommendation` entity
- for v1, `recommendation_type` must be `outfit_suggestion`
- before invoking AI, Recommendation Service must exclude authenticated-user clothing items that are linked to a non-removed `MarketplaceItem`
- unavailable marketplace-linked clothing items include listings with `status = draft`, `active`, `reserved`, or `sold`
- `MarketplaceItem.status = removed` does not make the referenced clothing item unavailable for recommendation
- AI must only reference existing `ClothingItem` IDs
- AI must return only authenticated-user candidate `ClothingItem` IDs, even when `source_marketplace_item_id` is provided
- AI must not invent clothing items
- AI must not invent item identifiers
- recommendation generation must not create an `Outfit`
- recommendation results must not embed `ClothingItem` schemas
- all AI-generated outputs must be validated before persistence

### Response

```json
{
  "data": {
    "id": "8a4b1b90-7f5d-4f31-8f7e-7ab8fd0d95c1",
    "user_id": "3c1bb2c4-6d96-4f64-8d8d-c6e7c4b4d111",
    "recommendation_type": "outfit_suggestion",
    "generated_at": "2025-01-15T10:30:00Z",
    "context": {
      "occasion": "work",
      "weather_condition": "rain",
      "temperature_celsius": 18.5,
      "preferred_style": "minimal",
      "excluded_item_ids": [
        "550e8400-e29b-41d4-a716-446655440000"
      ],
      "source_outfit_id": null,
      "source_post_id": null,
      "source_marketplace_item_id": null
    },
    "recommended_item_ids": [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002"
    ],
    "rationale": "A lightweight work outfit suitable for rainy weather.",
    "confidence_score": 0.91,
    "status": "generated"
  }
}
```

### Response Rules

- response must conform to the canonical `Recommendation` schema
- for v1, `recommendation_type` must be `outfit_suggestion`
- `recommended_item_ids` must reference existing `ClothingItem` entities only
- every `recommended_item_id` must belong to the authenticated user
- every `recommended_item_id` must be currently available for recommendation and must not be linked to a non-removed `MarketplaceItem`
- `recommended_item_ids` must contain one or more items
- `recommended_item_ids` must not contain duplicated IDs
- `rationale` is nullable
- `confidence_score` is nullable
- `confidence_score` must be between 0.0 and 1.0 when present
- `status` must follow the canonical Recommendation Status enum

---

## POST /recommendations/from-post

Generates an AI recommendation for the authenticated user using a visible community post as style context.

Authentication required: yes

### Request

```json
{
  "source_post_id": "550e8400-e29b-41d4-a716-446655440200",
  "occasion": "daily",
  "weather_condition": "clear",
  "temperature_celsius": 22.0,
  "preferred_style": null,
  "excluded_item_ids": [
    "550e8400-e29b-41d4-a716-446655440000"
  ]
}
```

### Request Rules

- `source_post_id` is required
- `source_post_id` must reference an existing `Post`
- the source post must be visible to the authenticated user
- source post visibility must respect author account visibility and user block relationships
- deleted source posts must not be used as recommendation context
- `occasion`, `weather_condition`, `temperature_celsius`, `preferred_style`, and `excluded_item_ids` follow the same validation rules as `POST /recommendations/generate`
- `excluded_item_ids` must contain only existing authenticated-user `ClothingItem.id` values
- `excluded_item_ids` must not contain duplicated IDs
- the API must not accept `source_outfit_id`; source outfit references from the post are style context only and must not bypass outfit ownership rules
- the API must not accept non-canonical recommendation fields

### Processing Rules

- Recommendation Service may read the visible source post and its documented style metadata such as `hashtags`, `content`, `outfit_id`, and `clothing_item_ids`
- referenced clothing items from another user's post may be used only as style signals
- recommendation candidates must still be authenticated-user clothing items only
- before invoking AI, Recommendation Service must exclude authenticated-user clothing items that are linked to a non-removed `MarketplaceItem`
- AI must only reference existing authenticated-user `ClothingItem` IDs
- AI must not include source post clothing item IDs unless those same IDs belong to the authenticated user's available closet
- recommendation generation must not create an `Outfit`
- all AI-generated outputs must be validated before persistence

### Response

```json
{
  "data": {
    "id": "8a4b1b90-7f5d-4f31-8f7e-7ab8fd0d95c1",
    "user_id": "3c1bb2c4-6d96-4f64-8d8d-c6e7c4b4d111",
    "recommendation_type": "outfit_suggestion",
    "generated_at": "2025-01-15T10:30:00Z",
    "context": {
      "occasion": "daily",
      "weather_condition": "clear",
      "temperature_celsius": 22.0,
      "preferred_style": "minimal dailylook",
      "excluded_item_ids": [
        "550e8400-e29b-41d4-a716-446655440000"
      ],
      "source_outfit_id": null,
      "source_post_id": "550e8400-e29b-41d4-a716-446655440200",
      "source_marketplace_item_id": null
    },
    "recommended_item_ids": [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002"
    ],
    "rationale": "A daily outfit inspired by the source post style.",
    "confidence_score": 0.86,
    "status": "generated"
  }
}
```

### Response Rules

- response must conform to the canonical `Recommendation` schema
- `context.source_post_id` must contain the requested source post ID
- `context.source_outfit_id` must be `null` for this endpoint
- `context.source_marketplace_item_id` must be `null` for this endpoint
- `recommended_item_ids` must reference existing authenticated-user `ClothingItem` entities only
- every `recommended_item_id` must be currently available for recommendation and must not be linked to a non-removed `MarketplaceItem`
- response must not include source post clothing item schemas or undocumented preview fields

---

## POST /recommendations/{recommendation_id}/feedback

Stores user feedback for a recommendation.

Authentication required: yes

### Request

```json
{
  "feedback_type": "like"
}
```

### Request Rules

- `recommendation_id` must reference an existing `Recommendation`
- `recommendation_id` must belong to the authenticated user
- `feedback_type` must follow the canonical Feedback Type enum
- feedback must be associated with the authenticated user
- feedback submission is idempotent per `recommendation_id` and authenticated user
- if feedback already exists for the authenticated user and recommendation, the existing `RecommendationFeedback` record must be updated instead of creating a second record
- the API must not accept non-canonical feedback fields

### Response

```json
{
  "data": {
    "id": "9f2a1b13-85f5-4f0f-a4d4-9dbf30b6a001",
    "recommendation_id": "8a4b1b90-7f5d-4f31-8f7e-7ab8fd0d95c1",
    "user_id": "3c1bb2c4-6d96-4f64-8d8d-c6e7c4b4d111",
    "feedback_type": "like",
    "created_at": "2025-01-15T10:35:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `RecommendationFeedback` schema
- feedback submission must not modify the original `Recommendation`
- feedback records user evaluation of a recommendation result
- feedback may be used by the Recommendation Service for future recommendation quality improvement

---

## GET /recommendations

Returns stored recommendation history for the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "8a4b1b90-7f5d-4f31-8f7e-7ab8fd0d95c1",
      "user_id": "3c1bb2c4-6d96-4f64-8d8d-c6e7c4b4d111",
      "recommendation_type": "outfit_suggestion",
      "recommended_item_ids": [
        "550e8400-e29b-41d4-a716-446655440001"
      ],
      "score": 0.82,
      "reason": "The selected items fit the requested casual style.",
      "status": "delivered",
      "generated_at": "2025-01-15T10:35:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- only recommendations owned by the authenticated user may be returned
- recommendations with `status = dismissed` must not be returned
- pagination must follow the global API pagination rules
- response must conform to the canonical `Recommendation` schema

---

## DELETE /recommendations/{recommendation_id}

Deletes a stored recommendation result from the authenticated user's visible history.

Authentication required: yes

### Request

No request body.

### Processing Rules

- `recommendation_id` must reference an existing `Recommendation`
- `recommendation_id` must belong to the authenticated user
- Recommendation Service must mark the recommendation as `status = dismissed`
- deleting a recommendation result must not delete referenced `ClothingItem` or `Outfit` entities

### Response

```json
{
  "data": {
    "id": "8a4b1b90-7f5d-4f31-8f7e-7ab8fd0d95c1",
    "deleted": true
  }
}
```

### Response Rules

- response must not include non-canonical recommendation fields
- if the recommendation does not exist or is not owned by the authenticated user, the API must return canonical `RECOMMENDATION_NOT_FOUND`

---

## Recommendation API Rules

- Recommendation Service owns `Recommendation` and `RecommendationFeedback`
- Recommendation Service may reference `User`, `ClothingItem`, `Outfit`, and visible `Post` records, but must not modify them
- recommendation outputs must follow canonical schema exactly
- recommendation APIs must not redefine canonical entity fields
- recommendation APIs must not introduce transport fields that conflict with canonical schema
- for v1, `POST /recommendations/generate` returns only `outfit_suggestion` recommendations
- recommendation generation must not imply automatic outfit saving
- outfit persistence must occur only through the Outfit API after explicit user action
- AI systems used by Recommendation Service must remain stateless and must not own persistent entities

---

# Community API

## POST /posts

Creates a community post.

Authentication required: yes

### Request

```json
{
  "title": "Weekend casual look",
  "content": "I wore this outfit today and liked the silhouette.",
  "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
  "clothing_item_ids": [
    "550e8400-e29b-41d4-a716-446655440001",
    "550e8400-e29b-41d4-a716-446655440002"
  ],
  "media_asset_ids": [
    "550e8400-e29b-41d4-a716-446655440100"
  ],
  "hashtags": ["minimal", "dailylook"],
  "visibility": "public"
}
```

### Request Rules

- `title` is nullable
- `content` is required
- `outfit_id` is nullable
- `clothing_item_ids` is nullable
- `media_asset_ids` is nullable
- `hashtags` must be an array of strings and defaults to `[]` when omitted
- `visibility` must be one of `public` or `private`
- `outfit_id` must reference an existing authenticated-user `Outfit` when provided
- `clothing_item_ids` must reference existing authenticated-user `ClothingItem` entities only when provided
- `media_asset_ids` must reference existing `MediaAsset` entities only when provided
- hashtags must not include the leading `#` character after normalization
- hashtags must not be empty strings after trimming
- duplicated hashtags must be collapsed by the backend during normalization
- the authenticated user becomes `author_user_id`
- the API must not accept non-canonical Post fields

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440200",
    "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "title": "Weekend casual look",
    "content": "I wore this outfit today and liked the silhouette.",
    "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
    "clothing_item_ids": [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002"
    ],
    "media_asset_ids": [
      "550e8400-e29b-41d4-a716-446655440100"
    ],
    "hashtags": ["minimal", "dailylook"],
    "visibility": "public",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z",
    "status": "active",
    "comment_count": 0,
    "like_count": 0,
    "liked_by_me": false,
    "bookmark_count": 0,
    "bookmarked_by_me": false
  }
}
```

### Response Rules

- response must conform to the canonical `Post` schema
- `author_user_id` must be the authenticated user
- `visibility` must follow the canonical Post Visibility enum
- `status` must follow the canonical Post Status enum
- `comment_count` is a documented transport-only interaction field derived from `Comment`
- `like_count` and `liked_by_me` are documented transport-only interaction fields derived from `PostLike`
- `bookmark_count` and `bookmarked_by_me` are documented transport-only interaction fields derived from `PostBookmark`

---

## GET /posts

Returns community posts visible to the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer
- visibility: enum (optional)
- author_user_id: UUID (optional)
- status: enum (optional)
- sort: enum (optional, allowed values: `latest`, `popular`; default: `latest`)

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440200",
      "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
      "title": "Weekend casual look",
      "content": "I wore this outfit today and liked the silhouette.",
      "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
      "clothing_item_ids": [
        "550e8400-e29b-41d4-a716-446655440001",
        "550e8400-e29b-41d4-a716-446655440002"
      ],
      "media_asset_ids": [
        "550e8400-e29b-41d4-a716-446655440100"
      ],
      "hashtags": ["minimal", "dailylook"],
      "visibility": "public",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z",
      "status": "active",
      "comment_count": 5,
      "like_count": 12,
      "liked_by_me": true,
      "bookmark_count": 3,
      "bookmarked_by_me": true
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Query Rules

- `visibility` must be one of `public` or `private` when provided
- `author_user_id` must be a valid `User.id` when provided
- `status` must follow the canonical Post Status enum when provided
- `sort = latest` orders posts by `created_at` descending
- `sort = popular` orders posts by `like_count` descending and then `created_at` descending
- unsupported sort values must return canonical `INVALID_REQUEST`

### Response Rules

- each item must conform to the canonical `Post` schema plus documented transport-only interaction fields
- `comment_count` must be derived from canonical `Comment` records
- `like_count` and `liked_by_me` must be derived from canonical `PostLike` records
- `bookmark_count` and `bookmarked_by_me` must be derived from canonical `PostBookmark` records
- pagination must follow the global API pagination rules
- only posts visible to the authenticated user may be returned
- public posts are visible to authenticated users only when the author's account is public or the author is the authenticated user
- private posts are visible only to the post author
- posts authored by a user blocked by or blocking the authenticated user must not be returned unless the author is the authenticated user
- posts hidden by the authenticated user must not be returned in ordinary feed responses
- response must not include undocumented summary fields

---

## GET /posts/discover

Returns public community posts for cold-start and discovery experiences.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440200",
      "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
      "title": "Weekend casual look",
      "content": "I wore this outfit today and liked the silhouette.",
      "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
      "clothing_item_ids": [
        "550e8400-e29b-41d4-a716-446655440001",
        "550e8400-e29b-41d4-a716-446655440002"
      ],
      "media_asset_ids": [
        "550e8400-e29b-41d4-a716-446655440100"
      ],
      "hashtags": ["minimal", "dailylook"],
      "visibility": "public",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z",
      "status": "active",
      "comment_count": 5,
      "like_count": 12,
      "liked_by_me": false,
      "bookmark_count": 3,
      "bookmarked_by_me": false
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- each item must conform to the canonical `Post` schema plus documented transport-only interaction fields
- discover responses must include only `public` and `active` posts
- discover responses must exclude posts authored by the authenticated user
- discover responses must exclude posts whose author account is not public
- discover responses must exclude posts authored by users in a block relationship with the authenticated user
- discover responses must exclude posts hidden by the authenticated user
- results should prioritize posts with higher like and comment counts, then more recent posts
- pagination must follow the global API pagination rules
- response must not include undocumented summary fields

---

## GET /posts/bookmarks

Returns visible community posts bookmarked by the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440200",
      "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
      "title": "Weekend casual look",
      "content": "I wore this outfit today and liked the silhouette.",
      "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
      "clothing_item_ids": [
        "550e8400-e29b-41d4-a716-446655440001",
        "550e8400-e29b-41d4-a716-446655440002"
      ],
      "media_asset_ids": [
        "550e8400-e29b-41d4-a716-446655440100"
      ],
      "hashtags": ["minimal", "dailylook"],
      "visibility": "public",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z",
      "status": "active",
      "comment_count": 5,
      "like_count": 12,
      "liked_by_me": true,
      "bookmark_count": 3,
      "bookmarked_by_me": true
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- each item must conform to the canonical `Post` schema plus documented transport-only interaction fields
- only posts bookmarked by the authenticated user may be returned
- only posts visible to the authenticated user may be returned
- bookmarked posts hidden by author account privacy or a user block relationship must not be returned
- deleted posts must not be returned
- results are ordered by bookmark creation time descending
- pagination must follow global API pagination rules

---

## GET /posts/hidden

Returns posts hidden by the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440200",
      "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
      "title": "Weekend casual look",
      "content": "I wore this outfit today and liked the silhouette.",
      "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
      "clothing_item_ids": [
        "550e8400-e29b-41d4-a716-446655440001"
      ],
      "media_asset_ids": [],
      "hashtags": ["minimal"],
      "visibility": "public",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z",
      "status": "active",
      "comment_count": 5,
      "like_count": 12,
      "liked_by_me": false,
      "bookmark_count": 3,
      "bookmarked_by_me": false
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- only post hide records owned by the authenticated user may be used
- deleted posts must not be returned
- posts hidden by the authenticated user may be returned even though they are excluded from normal feed endpoints
- pagination must follow global API pagination rules

---

## GET /posts/{post_id}

Returns a single community post.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440200",
    "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "title": "Weekend casual look",
    "content": "I wore this outfit today and liked the silhouette.",
    "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
    "clothing_item_ids": [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002"
    ],
    "media_asset_ids": [
      "550e8400-e29b-41d4-a716-446655440100"
    ],
    "hashtags": ["minimal", "dailylook"],
    "visibility": "public",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z",
    "status": "active",
    "comment_count": 5,
    "like_count": 12,
    "liked_by_me": true,
    "bookmark_count": 3,
    "bookmarked_by_me": true
  }
}
```

### Response Rules

- response must conform to the canonical `Post` schema
- `comment_count` is a documented transport-only interaction field derived from `Comment`
- `like_count` and `liked_by_me` are documented transport-only interaction fields derived from `PostLike`
- `bookmark_count` and `bookmarked_by_me` are documented transport-only interaction fields derived from `PostBookmark`
- the authenticated user must be allowed to view the post according to visibility rules
- public posts are visible to authenticated users only when the author's account is public or the author is the authenticated user
- private posts are visible only to the post author
- posts authored by a user blocked by or blocking the authenticated user must return canonical `POST_ACCESS_DENIED` unless the author is the authenticated user
- response must not include non-canonical fields

---

## PATCH /posts/{post_id}

Updates a community post.

Authentication required: yes

### Request

```json
{
  "title": "Weekend casual look updated",
  "content": "I updated the caption after wearing this outfit again.",
  "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
  "clothing_item_ids": [
    "550e8400-e29b-41d4-a716-446655440001",
    "550e8400-e29b-41d4-a716-446655440002"
  ],
  "media_asset_ids": [
    "550e8400-e29b-41d4-a716-446655440100"
  ],
  "hashtags": ["minimal", "dailylook"],
  "visibility": "private",
  "status": "active"
}
```

### Request Rules

- only canonical `Post` fields that are mutable may be accepted
- `author_user_id` must not be mutable
- `created_at` must not be mutable
- `updated_at` must be system-generated
- `outfit_id` must reference an existing authenticated-user `Outfit` when provided
- `clothing_item_ids` must reference existing authenticated-user `ClothingItem` entities only when provided
- `media_asset_ids` must reference existing `MediaAsset` entities only when provided
- `hashtags` may be replaced with a normalized string array when provided
- `visibility` must be one of `public` or `private` when provided
- `status` must follow the canonical Post Status enum when provided
- undefined fields must not be accepted

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440200",
    "author_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "title": "Weekend casual look updated",
    "content": "I updated the caption after wearing this outfit again.",
    "outfit_id": "550e8400-e29b-41d4-a716-446655440010",
    "clothing_item_ids": [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002"
    ],
    "media_asset_ids": [
      "550e8400-e29b-41d4-a716-446655440100"
    ],
    "hashtags": ["minimal", "dailylook"],
    "visibility": "private",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z",
    "status": "active",
    "comment_count": 5,
    "like_count": 12,
    "liked_by_me": true,
    "bookmark_count": 3,
    "bookmarked_by_me": true
  }
}
```

### Response Rules

- response must conform to the canonical `Post` schema
- `comment_count` is a documented transport-only interaction field derived from `Comment`
- `like_count` and `liked_by_me` are documented transport-only interaction fields derived from `PostLike`
- `bookmark_count` and `bookmarked_by_me` are documented transport-only interaction fields derived from `PostBookmark`
- only the post author may update the post

---

## DELETE /posts/{post_id}

Deletes a community post by marking it as deleted.

Authentication required: yes

### Response

```json
{
  "data": {
    "deleted": true,
    "id": "550e8400-e29b-41d4-a716-446655440200"
  }
}
```

### Response Rules

- only the post author may delete the post
- DELETE must be logical removal only and must set `status = deleted`
- DELETE must not physically delete the `Post` row
- DELETE must not delete referenced `MediaAsset`, `ClothingItem`, or `Outfit` entities
- deleted posts must not be visible through ordinary community feed/detail reads

---

## POST /posts/{post_id}/like

Likes a visible community post for the authenticated user.

Authentication required: yes

### Request

No request body.

### Request Rules

- `post_id` must reference an existing `Post`
- the post must be visible to the authenticated user
- the operation is idempotent; liking an already-liked post must return the current like state
- the API must not accept undocumented request fields

### Response

```json
{
  "data": {
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "like_count": 13,
    "liked_by_me": true
  }
}
```

---

## DELETE /posts/{post_id}/like

Removes the authenticated user's like from a visible community post.

Authentication required: yes

### Request

No request body.

### Request Rules

- `post_id` must reference an existing `Post`
- the post must be visible to the authenticated user
- the operation is idempotent; unliking an unliked post must return the current like state

### Response

```json
{
  "data": {
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "like_count": 12,
    "liked_by_me": false
  }
}
```

---

## POST /posts/{post_id}/bookmark

Bookmarks a visible community post for the authenticated user.

Authentication required: yes

### Request

No request body.

### Request Rules

- `post_id` must reference an existing `Post`
- the post must be visible to the authenticated user
- the operation is idempotent; bookmarking an already-bookmarked post must return the current bookmark state
- the API must not accept undocumented request fields

### Response

```json
{
  "data": {
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "bookmark_count": 3,
    "bookmarked_by_me": true
  }
}
```

---

## DELETE /posts/{post_id}/bookmark

Removes the authenticated user's bookmark from a visible community post.

Authentication required: yes

### Request

No request body.

### Request Rules

- `post_id` must reference an existing `Post`
- the post must be visible to the authenticated user
- the operation is idempotent; removing a missing bookmark must return the current bookmark state

### Response

```json
{
  "data": {
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "bookmark_count": 2,
    "bookmarked_by_me": false
  }
}
```

---

## POST /posts/{post_id}/hide

Hides a visible community post from ordinary feed and discovery responses for the authenticated user.

Authentication required: yes

### Request

No request body.

### Request Rules

- `post_id` must reference an existing `Post`
- the post must be visible to the authenticated user
- the operation is idempotent; hiding an already-hidden post must return the current hidden state
- hiding a post must not block the post author
- hiding a post must not remove the authenticated user's likes, bookmarks, comments, or reports
- the API must not accept undocumented request fields

### Response

```json
{
  "data": {
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "hidden_by_me": true
  }
}
```

---

## DELETE /posts/{post_id}/hide

Removes the authenticated user's hidden state from a community post.

Authentication required: yes

### Request

No request body.

### Request Rules

- `post_id` must reference an existing `Post`
- the operation is idempotent; unhiding a post that is not hidden must return the current hidden state
- removing the hidden state must not modify the post, post author, likes, bookmarks, comments, or reports

### Response

```json
{
  "data": {
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "hidden_by_me": false
  }
}
```

---

## POST /posts/{post_id}/report

Reports a visible community post for review.

Authentication required: yes

### Request

```json
{
  "reason": "spam",
  "detail": "Repeated irrelevant promotional content."
}
```

### Request Rules

- `post_id` must reference an existing `Post`
- the post must be visible to the authenticated user
- the post author must not be the authenticated user
- `reason` must follow the canonical Post Report Reason enum
- `detail` is nullable and must not exceed 500 characters when provided
- one authenticated user may report a given post at most once
- the operation is idempotent; reporting an already-reported post must return the existing report
- the API must not accept undocumented request fields

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440500",
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "reporter_user_id": "550e8400-e29b-41d4-a716-446655440301",
    "reason": "spam",
    "detail": "Repeated irrelevant promotional content.",
    "created_at": "2025-01-15T10:35:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `PostReport` schema
- if the post does not exist, the API must return canonical `POST_NOT_FOUND`
- if the post is not visible to the authenticated user, the API must return canonical `POST_ACCESS_DENIED`
- if the authenticated user attempts to report their own post, the API must return canonical `POST_REPORT_SELF_FORBIDDEN`
- report creation must not modify the referenced `Post`
- moderation review workflows are outside the scope of this endpoint

---

## POST /posts/{post_id}/comments

Creates a comment on a post.

Authentication required: yes

### Request

```json
{
  "content_text": "Nice outfit."
}
```

### Request Rules

- `post_id` must reference an existing `Post`
- `content_text` is required
- the authenticated user becomes `user_id`
- the API must not accept non-canonical Comment fields

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440400",
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "user_id": "550e8400-e29b-41d4-a716-446655440301",
    "content_text": "Nice outfit.",
    "created_at": "2025-01-15T10:35:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `Comment` schema
- only posts visible to the authenticated user may be commented on
- response must not include non-canonical fields

---

## PATCH /posts/{post_id}/comments/{comment_id}

Updates a comment.

Authentication required: yes

### Request

```json
{
  "content_text": "Updated comment text."
}
```

### Request Rules

- `post_id` must reference a post visible to the authenticated user
- `comment_id` must reference a comment belonging to `post_id`
- `content_text` is required and must not be blank
- only the comment author may update the comment
- the API must not accept non-canonical Comment fields

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440400",
    "post_id": "550e8400-e29b-41d4-a716-446655440200",
    "user_id": "550e8400-e29b-41d4-a716-446655440301",
    "content_text": "Updated comment text.",
    "created_at": "2025-01-15T10:35:00Z"
  }
}
```

### Response Rules

- response must conform to the canonical `Comment` schema
- response must not include non-canonical fields such as `updated_at`

---

## DELETE /posts/{post_id}/comments/{comment_id}

Deletes a comment.

Authentication required: yes

### Response

```json
{
  "data": {
    "deleted": true,
    "id": "550e8400-e29b-41d4-a716-446655440400"
  }
}
```

### Response Rules

- `post_id` must reference a post visible to the authenticated user
- `comment_id` must reference a comment belonging to `post_id`
- only the comment author may delete the comment
- DELETE physically removes the `Comment` row because the canonical `Comment` schema has no status field
- DELETE must not delete or modify the parent `Post`

---

## GET /posts/{post_id}/comments

Returns comments for a post.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440400",
      "post_id": "550e8400-e29b-41d4-a716-446655440200",
      "user_id": "550e8400-e29b-41d4-a716-446655440301",
      "content_text": "Nice outfit.",
      "created_at": "2025-01-15T10:35:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- each item must conform to the canonical `Comment` schema
- only comments for posts visible to the authenticated user may be returned
- pagination must follow the global API pagination rules
- response must not include non-canonical fields

---

## Community API Rules

- Community Service owns `Post`, `Comment`, `PostLike`, `PostBookmark`, `PostHide`, and `PostReport`
- Community Service may reference `User`, `Outfit`, `ClothingItem`, and `MediaAsset`, but must not modify them
- post and comment payloads must follow canonical schema exactly
- Community API may expose documented transport-only post interaction fields derived from `Comment`, `PostLike`, and `PostBookmark`, including `comment_count`, `like_count`, `liked_by_me`, `bookmark_count`, and `bookmarked_by_me`
- Community API must not introduce undocumented derived counters
- Community API must not use non-canonical media fields such as `image_urls`
- all media references must use canonical `MediaAsset` IDs through `media_asset_ids`
- Community API visibility must respect authenticated-user block relationships and author account visibility
- Community API must exclude authenticated-user hidden posts from ordinary feed and discovery responses
- hiding a post must not make that post inaccessible through direct detail reads or bookmarked-post reads when the post remains otherwise visible
- AI systems must not generate or modify posts automatically unless explicitly triggered by users

---

# Marketplace API

## POST /marketplace/items

Creates a marketplace listing for a clothing item.

Authentication required: yes

### Request

```json
{
  "clothing_item_id": "550e8400-e29b-41d4-a716-446655440001",
  "title": "Black Cotton Jacket",
  "description": "Lightly used jacket in excellent condition.",
  "price": 49000,
  "currency": "KRW",
  "condition": "good"
}
```

### Request Rules

- `clothing_item_id` must reference an existing `ClothingItem`
- the clothing item must belong to the authenticated user
- the authenticated user becomes `seller_user_id`
- `title` is required
- `description` is nullable
- `price` must be a positive decimal value
- `currency` must follow ISO currency code format
- `condition` must follow the canonical Marketplace Condition enum
- the API must not accept non-canonical MarketplaceItem fields

### Processing Rules

- a marketplace listing must reference exactly one `ClothingItem`
- the referenced clothing item must exist
- the referenced clothing item must belong to the seller
- the marketplace service must not modify clothing item metadata
- the listing is created with initial status `draft`

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440900",
    "seller_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "clothing_item_id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Black Cotton Jacket",
    "description": "Lightly used jacket in excellent condition.",
    "price": 49000,
    "currency": "KRW",
    "condition": "good",
    "status": "draft",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z",
    "category": "top",
    "image_url": "/media/local/550e8400-e29b-41d4-a716-446655440001.jpg"
  }
}
```

### Response Rules

- response must conform to the canonical `MarketplaceItem` schema
- `seller_user_id` must be the authenticated user
- `status` must follow the canonical Marketplace Status enum
- `category` is a documented transport-only presentation field derived from the referenced `ClothingItem.category`
- `image_url` is a documented transport-only presentation field derived from the referenced `ClothingItem.image_url`
- if the referenced `ClothingItem.image_url` is a non-renderable storage path, `image_url` may be returned as a Media Service-generated client-renderable presentation URL

---

## POST /marketplace/items/upload

Uploads a clothing image, creates a closet clothing item, and creates a draft marketplace listing that references it.

Authentication required: yes

### Content Type

`multipart/form-data`

### Request Fields

- image: file
- title: string
- description: string (optional)
- price: decimal
- currency: string
- condition: enum
- category: enum (optional)
- season: enum (optional)

### Processing Rules

- listing fields must be validated before persistent data is created
- uploaded image validation and AI analysis must follow the same rules as `POST /closet/items/upload`
- Closet Service creates a canonical `ClothingItem` owned by the authenticated user
- the created `ClothingItem.title` may be initialized from the submitted listing `title`
- Marketplace Service creates a canonical `MarketplaceItem` referencing the created clothing item
- the created marketplace listing starts with status `draft`
- the workflow must not persist a selling status field on `ClothingItem`

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440900",
    "seller_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "clothing_item_id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Black Cotton Jacket",
    "description": "Lightly used jacket in excellent condition.",
    "price": 49000,
    "currency": "KRW",
    "condition": "good",
    "status": "draft",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z",
    "category": "top",
    "image_url": "/media/local/550e8400-e29b-41d4-a716-446655440001.jpg"
  }
}
```

### Response Rules

- response must conform to the canonical `MarketplaceItem` schema plus documented transport-only presentation fields
- `category` must be derived from the newly created `ClothingItem.category`
- `image_url` must be derived from the newly created `ClothingItem.image_url`
- if the newly created `ClothingItem.image_url` is a non-renderable storage path, `image_url` may be returned as a Media Service-generated client-renderable presentation URL

---

## GET /marketplace/items

Returns marketplace listings.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer
- status: enum (optional)
- seller_user_id: UUID (optional)
- condition: enum (optional)

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440900",
      "seller_user_id": "550e8400-e29b-41d4-a716-446655440300",
      "clothing_item_id": "550e8400-e29b-41d4-a716-446655440001",
      "title": "Black Cotton Jacket",
      "description": "Lightly used jacket in excellent condition.",
      "price": 49000,
      "currency": "KRW",
      "condition": "good",
      "status": "active",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z",
      "category": "top",
      "image_url": "/media/local/550e8400-e29b-41d4-a716-446655440001.jpg"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Query Rules

- `status` must follow the canonical Marketplace Status enum when provided
- `condition` must follow the canonical Marketplace Condition enum when provided
- `seller_user_id` must reference a valid `User.id` when provided

### Response Rules

- each item must conform to the canonical `MarketplaceItem` schema plus documented transport-only presentation fields
- `category` must be derived from the referenced `ClothingItem.category`
- `image_url` must be derived from the referenced `ClothingItem.image_url`
- if the referenced `ClothingItem.image_url` is a non-renderable storage path, `image_url` may be returned as a Media Service-generated client-renderable presentation URL
- pagination must follow global API pagination rules

---

## GET /marketplace/items/{marketplace_item_id}

Returns a single marketplace listing.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440900",
    "seller_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "clothing_item_id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Black Cotton Jacket",
    "description": "Lightly used jacket in excellent condition.",
    "price": 49000,
    "currency": "KRW",
    "condition": "good",
    "status": "active",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z",
    "category": "top",
    "image_url": "/media/local/550e8400-e29b-41d4-a716-446655440001.jpg"
  }
}
```

### Response Rules

- response must conform to the canonical `MarketplaceItem` schema
- the marketplace item must exist
- `category` is a documented transport-only presentation field derived from the referenced `ClothingItem.category`
- `image_url` is a documented transport-only presentation field derived from the referenced `ClothingItem.image_url`
- if the referenced `ClothingItem.image_url` is a non-renderable storage path, `image_url` may be returned as a Media Service-generated client-renderable presentation URL

---

## PATCH /marketplace/items/{marketplace_item_id}

Updates a marketplace listing.

Authentication required: yes

### Request

```json
{
  "title": "Black Cotton Jacket - Updated",
  "description": "Updated description.",
  "price": 45000,
  "condition": "good",
  "status": "active"
}
```

### Request Rules

- only canonical `MarketplaceItem` mutable fields may be updated
- PATCH may update only:
  - `title`
  - `description`
  - `price`
  - `condition`
  - `status`
- `seller_user_id` must not be mutable
- `clothing_item_id` must not be mutable
- `created_at` must not be mutable
- `updated_at` must be system-generated
- `condition` must follow the canonical Marketplace Condition enum
- `status` must follow the canonical Marketplace Status enum
- only the seller may update the listing
- `title`, `description`, `price`, and `condition` may be updated only when the listing status is not `removed` or `sold`
- seller-driven `status` changes are limited to:
  - `draft -> active`
  - `draft -> removed`
  - `active -> removed`
  - `reserved -> removed`
  - `removed -> removed`
  - `sold -> sold`
- seller must not directly set `reserved` or `sold` in Marketplace lifecycle v1
- forbidden seller-driven transitions include:
  - `active -> draft`
  - `reserved -> draft`
  - `removed -> draft`
  - `removed -> active`
  - `removed -> reserved`
  - `removed -> sold`
  - `sold -> draft`
  - `sold -> active`
  - `sold -> reserved`
  - `sold -> removed`
- invalid lifecycle transitions must return canonical `MARKETPLACE_INVALID_STATUS_TRANSITION`
- invalid lifecycle transitions must use HTTP `409 Conflict`
- undefined fields must not be accepted

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440900",
    "seller_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "clothing_item_id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Black Cotton Jacket - Updated",
    "description": "Updated description.",
    "price": 45000,
    "currency": "KRW",
    "condition": "good",
    "status": "active",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T11:00:00Z",
    "category": "top",
    "image_url": "/media/local/550e8400-e29b-41d4-a716-446655440001.jpg"
  }
}
```

### Response Rules

- response must conform to canonical `MarketplaceItem` schema
- only the seller may update the listing
- `category` is a documented transport-only presentation field derived from the referenced `ClothingItem.category`
- `image_url` is a documented transport-only presentation field derived from the referenced `ClothingItem.image_url`
- if the referenced `ClothingItem.image_url` is a non-renderable storage path, `image_url` may be returned as a Media Service-generated client-renderable presentation URL

---

## DELETE /marketplace/items/{marketplace_item_id}

Deletes a marketplace listing.

Authentication required: yes

### Response

```json
{
  "data": {
    "deleted": true,
    "id": "550e8400-e29b-41d4-a716-446655440900"
  }
}
```

### Rules

- only the seller may delete the listing
- DELETE means logical removal only
- the `MarketplaceItem` row must not be physically deleted
- DELETE must set `status = removed`
- DELETE must preserve persisted references such as `ChatRoom.marketplace_item_id`
- the API must not delete the referenced `ClothingItem`
- DELETE on `draft`, `active`, or `reserved` listings is allowed and results in `status = removed`
- DELETE on an already `removed` listing is idempotent success and leaves the listing in `removed`
- DELETE on a `sold` listing is forbidden
- invalid lifecycle transitions must return canonical `MARKETPLACE_INVALID_STATUS_TRANSITION`
- invalid lifecycle transitions must use HTTP `409 Conflict`

---

## Marketplace API Rules

- Marketplace Service owns `MarketplaceItem`
- Marketplace Service may reference `User`, `ClothingItem`, and `MediaAsset`, but must not modify them
- Marketplace lifecycle v1 uses logical removal only for `DELETE /marketplace/items/{marketplace_item_id}`
- Marketplace lifecycle v1 must preserve persisted references such as `ChatRoom.marketplace_item_id`
- Marketplace lifecycle v1 must not physically delete `MarketplaceItem` rows
- seller-driven status changes are limited to the explicitly documented transitions only
- seller may not directly set `reserved` or `sold` in Marketplace lifecycle v1
- all marketplace payloads must follow canonical schema exactly
- marketplace APIs must not redefine canonical entity fields
- marketplace APIs may expose the documented transport-only `image_url` presentation field derived from the referenced `ClothingItem`
- marketplace APIs must not introduce undocumented media fields such as `image_urls`
- all media must be managed through the Media Service
- marketplace listings must always reference an existing `ClothingItem`
- direct photo marketplace registration must create the `ClothingItem` through the documented Closet Service upload workflow before persisting the `MarketplaceItem`
- AI systems must not modify marketplace listings automatically
- AI may assist in generating descriptions but sellers must confirm final content

---

# Payment API

## Overview

The Payment API provides WH Pay order creation and internal wallet verification for marketplace purchases.

WH Pay uses a backend-owned `Order` and a backend-verified `PaymentTransaction`.
The mobile client presents an internal WH Pay confirmation flow, and backend wallet verification remains authoritative before an order is marked as paid.

Related canonical entities:

- Order
- PaymentTransaction
- WalletLedgerEntry
- MarketplaceItem
- User

---

## GET /payment/orders

Returns marketplace order history for the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "paid",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:32:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- only orders where the authenticated user is `buyer_id` or `seller_id` may be returned
- pagination must follow the global API pagination rules
- response must conform to the canonical `Order` schema
- response must not include payment PIN data or provider secrets

---

## POST /payment/orders

Creates a WH Pay order for an active marketplace listing and returns payment session data required by the client payment SDK.

Authentication required: yes

### Request

```json
{
  "item_id": "UUID",
  "pg_provider": "whpay"
}
```

### Request Rules

- `item_id` is required
- `item_id` must reference an existing `MarketplaceItem`
- the marketplace item must have `status = active`
- the authenticated user becomes `buyer_id`
- the marketplace item's `seller_user_id` becomes `seller_id`
- buyer and seller must be different users
- `pg_provider` is required and must be `whpay`
- the API must not accept payment method credentials, card numbers, or undocumented payment fields

### Processing Rules

- Payment Service creates an `Order` with `status = pending`
- `Order.total_amount` must equal the current `MarketplaceItem.price`
- Payment Service generates a server-owned `merchant_uid`
- creating an order must not mark the marketplace item as `sold`
- creating an order must not create a `PaymentTransaction`

### Response

```json
{
  "data": {
    "order": {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "pending",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z"
    },
    "payment_session": {
      "merchant_uid": "string",
      "pg_provider": "whpay",
      "amount": 50000,
      "currency": "KRW",
      "item_name": "Marketplace listing title"
    }
  }
}
```

### Response Rules

- `order` must conform to the canonical `Order` schema
- `payment_session` is a transport-only wrapper used by the client payment SDK
- response must not include sensitive payment credentials

---

## POST /payment/verify

Verifies the internal WH Pay wallet result and completes the WH Pay order when the buyer's virtual balance covers the order amount.

Authentication required: yes

### Request

```json
{
  "order_id": "UUID",
  "imp_uid": "string",
  "merchant_uid": "string",
  "pg_provider": "whpay",
  "payment_pin": "123456"
}
```

### Request Rules

- `order_id`, `imp_uid`, `merchant_uid`, `pg_provider`, and `payment_pin` are required
- `order_id` must reference an existing `Order`
- the authenticated user must be the `Order.buyer_id`
- the order must have `status = pending`
- the request must not accept raw provider payment payloads or payment method credentials
- `pg_provider` must be `whpay`
- `payment_pin` must be a 6-digit string matching the buyer's WH Pay PIN

### Processing Rules

- Payment Service must verify the buyer's `User.virtual_balance` before accepting the payment result
- the provided `merchant_uid` must match the server-generated `merchant_uid`
- if the buyer's balance is sufficient and the payment request is valid:
  - Payment Service deducts the order amount from the buyer's virtual balance
  - Payment Service creates a `PaymentTransaction` with `status = success`
  - Payment Service changes `Order.status` to `paid`
  - Payment Service coordinates Marketplace Service to set the referenced `MarketplaceItem.status` to `sold`
- if the buyer's balance is insufficient:
  - Payment Service must not mark the order as paid
  - Payment Service must return canonical `PAYMENT_INSUFFICIENT_FUNDS`
- if the `payment_pin` is invalid:
  - Payment Service must not mark the order as paid
  - Payment Service must not mark the marketplace item as sold
  - the API must return canonical `PAYMENT_PIN_INVALID`
- if the payment request is invalid or merchant identifiers mismatch:
  - Payment Service must not mark the order as paid
  - Payment Service must not mark the marketplace item as sold
  - the API must return canonical `PAYMENT_VERIFICATION_FAILED`

### Response

```json
{
  "data": {
    "order": {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "paid",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:32:00Z"
    },
    "payment_transaction": {
      "id": "UUID",
      "order_id": "UUID",
      "imp_uid": "string",
      "merchant_uid": "string",
      "pg_provider": "whpay",
      "amount": 50000,
      "status": "success",
      "created_at": "2025-01-15T10:32:00Z"
    }
  }
}
```

### Response Rules

- `order` must conform to the canonical `Order` schema
- `payment_transaction` must conform to the canonical `PaymentTransaction` schema
- response must not include sensitive provider payment details

---

## POST /payment/recharge

Recharges the authenticated buyer's internal WH Pay wallet balance for testing and in-app wallet top-up.

Authentication required: yes

### Request

```json
{
  "amount": 10000
}
```

### Request Rules

- `amount` is required
- `amount` must be a positive decimal value
- authenticated users may only recharge their own wallet

### Processing Rules

- Payment Service must add the requested amount to the user's `User.virtual_balance`
- Payment Service must return the updated wallet balance after the recharge

### Response

```json
{
  "data": {
    "virtual_balance": 10000
  }
}
```

### Response Rules

- the response must contain the user's updated `virtual_balance`
- the response must not expose internal payment credentials

---

## POST /payment/cancel

Marks a pending WH Pay order as cancelled after user cancellation or safe payment failure handling.

Authentication required: yes

### Request

```json
{
  "order_id": "UUID",
  "reason": "user_cancelled"
}
```

### Request Rules

- `order_id` is required
- `order_id` must reference an existing `Order`
- the authenticated user must be the `Order.buyer_id`
- only orders with `status = pending` may be cancelled by this endpoint
- `reason` is optional and transport-only

### Processing Rules

- Payment Service changes `Order.status` to `cancelled`
- cancelling a pending order must not modify `MarketplaceItem.status`
- cancellation of paid, failed, or already cancelled orders must return canonical `INVALID_PAYMENT_STATUS`
- provider refund workflows are outside WH Pay Core v1 unless separately documented

### Response

```json
{
  "data": {
    "order": {
      "id": "UUID",
      "item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "total_amount": 50000,
      "status": "cancelled",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:31:00Z"
    }
  }
}
```

---

## GET /payment/wallet-ledger

Returns WH Pay ledger history for the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "UUID",
      "user_id": "UUID",
      "event_type": "recharge",
      "direction": "credit",
      "amount": 10000,
      "balance_before": 0,
      "balance_after": 10000,
      "order_id": null,
      "created_at": "2025-01-15T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Response Rules

- only wallet ledger entries owned by the authenticated user may be returned
- pagination must follow the global API pagination rules
- response must conform to the canonical `WalletLedgerEntry` schema
- response must not include payment PIN data, credentials, or raw provider payloads

---

## Payment API Rules

- Payment Service owns `Order`, `PaymentTransaction`, and `WalletLedgerEntry`
- Payment Service may reference `MarketplaceItem` and `User`
- external payment gateway communication is out of scope for WH Pay Core v1
- Payment Service must verify the buyer's internal WH Pay wallet balance before completing an order
- client-provided payment success alone must never complete an order
- WH Pay Core v1 supports marketplace item purchases only
- WH Pay Core v1 completion changes `MarketplaceItem.status` to `sold` only after verified payment
- the Payment API must not persist or return sensitive payment method details
- payment logs must not include raw provider payloads, card data, or authentication credentials

---

# Media API

## POST /media/upload

Uploads a media file and creates a MediaAsset.

Authentication required: yes

### Content Type

`multipart/form-data`

### Request Fields

- file: binary file
- media_type: enum

### Request Rules

- `media_type` must follow the canonical Media Type enum
- for Media Core v1, only `image` is supported
- the authenticated user becomes `owner_user_id`
- uploaded file must pass server validation checks
- uploaded file MIME type must be one of:
  - `image/jpeg`
  - `image/png`
  - `image/webp`
- uploaded file size must not exceed `10 MB`
- unsupported file types must be rejected with canonical `MEDIA_INVALID_TYPE`
- the API must not accept non-canonical upload fields

### Processing Rules

- for Media Core v1, ordinary upload processing is synchronous
- the Media Service stores the file in S3-compatible object storage
- S3-compatible generic media upload object keys should use the `media/uploads/{yyyy}/{MM}/{dd}/` operational prefix
- storage URL must be generated after successful upload
- `storage_url` must be a Media Service-generated signed URL
- signed URLs must be time-limited and must not be treated as permanent client references
- media metadata must be extracted when possible
- `width` and `height` may be populated for images
- for successful Media Core v1 uploads, `status` must be `active` in the persisted and returned `MediaAsset`
- `processing` remains reserved for asynchronous media workflows such as generated preview processing
- `failed` must be used only when upload or metadata processing fails after processing has begun

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655441000",
    "owner_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "media_type": "image",
    "storage_url": "https://media.warehouse.app/media/550e8400-e29b-41d4-a716-446655441000.jpg?signature=example&expires_at=2025-01-15T10:40:00Z",
    "mime_type": "image/jpeg",
    "width": 1080,
    "height": 1080,
    "created_at": "2025-01-15T10:30:00Z",
    "status": "active"
  }
}
```

### Response Rules

- response must conform to the canonical `MediaAsset` schema
- `owner_user_id` must be the authenticated user
- for successful Media Core v1 uploads, `status` must be `active`
- `storage_url` must be a time-limited signed URL generated by the Media Service
- `status` must follow the canonical Media Status enum
- response must not include non-canonical fields

---

## GET /media/{media_asset_id}

Returns a MediaAsset.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655441000",
    "owner_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "media_type": "image",
    "storage_url": "https://media.warehouse.app/media/550e8400-e29b-41d4-a716-446655441000.jpg?signature=example&expires_at=2025-01-15T10:40:00Z",
    "mime_type": "image/jpeg",
    "width": 1080,
    "height": 1080,
    "created_at": "2025-01-15T10:30:00Z",
    "status": "active"
  }
}
```

### Response Rules

- response must conform to the canonical `MediaAsset` schema
- media asset must exist
- the media owner may access this endpoint
- authenticated users may access a media asset owned by another user only when that media asset is referenced by at least one `active` and `public` `Post`
- if the media asset exists but is neither owned by the authenticated user nor referenced by an active public post, the API must return canonical `MEDIA_ACCESS_DENIED`
- if the media asset does not exist, the API must return canonical `MEDIA_NOT_FOUND`
- `storage_url` must be returned as a time-limited signed URL
- the Media Service may regenerate the signed URL for each successful GET request
- response must not include non-canonical fields

---

## GET /media

Returns media assets owned by the authenticated user.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer
- status: enum (optional)
- media_type: enum (optional)

### Response

```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655441000",
      "owner_user_id": "550e8400-e29b-41d4-a716-446655440300",
      "media_type": "image",
      "storage_url": "https://media.warehouse.app/media/550e8400-e29b-41d4-a716-446655441000.jpg?signature=example&expires_at=2025-01-15T10:40:00Z",
      "mime_type": "image/jpeg",
      "width": 1080,
      "height": 1080,
      "created_at": "2025-01-15T10:30:00Z",
      "status": "active"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Query Rules

- `status` must follow the canonical Media Status enum when provided
- `media_type` must follow the canonical Media Type enum when provided

### Response Rules

- each item must conform to the canonical `MediaAsset` schema
- only media assets owned by the authenticated user may be returned
- each `storage_url` must be returned as a time-limited signed URL generated by the Media Service
- pagination must follow global API pagination rules
- response must not include non-canonical fields

---

## DELETE /media/{media_asset_id}

Deletes a media asset.

Authentication required: yes

### Response

```json
{
  "data": {
    "deleted": true,
    "id": "550e8400-e29b-41d4-a716-446655441000"
  }
}
```

### Rules

- only the media owner may delete the media asset
- deletion must change `status` to `deleted`
- storage cleanup may be performed asynchronously
- deleting a media asset must not automatically modify other entities referencing it
- `DELETE /media/{media_asset_id}` remains part of the canonical API but is out of scope for Media Core v1 implementation

---

## Media API Rules

- Media Service owns the `MediaAsset` entity
- only Media Service may modify MediaAsset metadata
- other services may only reference MediaAsset IDs
- media files must be uploaded before being referenced by other entities
- entities that support canonical media references must use `media_asset_ids`
- APIs must not introduce non-canonical media fields such as `image_urls`
- AI systems may analyze media content but must not modify MediaAsset metadata
- Media Core v1 scope is limited to:
  - `POST /media/upload`
  - `GET /media`
  - `GET /media/{media_asset_id}`
- Media Core v1 supports `image` uploads only
- Media Core v1 upload validation allows only `image/jpeg`, `image/png`, and `image/webp` up to `10 MB`
- Media Core v1 read access is owner-only except for media referenced by active public community posts
- Media Core v1 returns `storage_url` as a time-limited signed URL generated by the Media Service
- Media Core v1 ordinary uploads are synchronous and return `status = active`

---

# Virtual Try-On API

## Overview

The Virtual Try-On API provides backend-orchestrated preview generation for clothing items already stored in the authenticated user's closet or referenced by an active marketplace listing.

Virtual try-on operations do not create new canonical entities.

Generated previews are stored and returned as canonical `MediaAsset` records.

The Media Service owns persisted preview media.

Virtual Try-On Core v1 is limited to `POST /virtual-tryon/previews`.

---

## POST /virtual-tryon/previews

Submits a virtual try-on preview request.

Authentication required: yes

### Request

```json
{
  "clothing_item_ids": [
    "550e8400-e29b-41d4-a716-446655440001",
    "550e8400-e29b-41d4-a716-446655440002"
  ],
  "marketplace_item_id": null,
  "source_outfit_id": null
}
```

### Request Rules

- `clothing_item_ids` is optional only when `marketplace_item_id` is provided
- when provided, `clothing_item_ids` must contain one or more `ClothingItem.id` values
- every direct `clothing_item_id` must reference an existing `ClothingItem`
- every direct `clothing_item_id` must belong to the authenticated user
- direct `clothing_item_ids` must not contain duplicates
- direct `clothing_item_ids` must not duplicate the marketplace-derived try-on slot when `marketplace_item_id` is provided
- `marketplace_item_id` is optional and must reference an existing `MarketplaceItem` when provided
- when `marketplace_item_id` is provided, the referenced listing must have `status = active`
- when `marketplace_item_id` is provided, the backend derives one additional `ClothingItem.id` from `MarketplaceItem.clothing_item_id`
- the combined direct and marketplace-derived clothing item set must contain one or more unique `ClothingItem.id` values
- the combined direct and marketplace-derived clothing item set must not contain duplicate core try-on slots; `boots` is treated as the same slot as `shoes`
- `source_outfit_id` is nullable and must reference an existing authenticated-user `Outfit` when provided
- `body_reference_media_asset_id` is deferred from Virtual Try-On Core v1 and must not be accepted by the API
- the API must not accept non-canonical virtual try-on request fields

### Processing Rules

- the backend validates all referenced canonical entities before invoking AI rendering
- the backend orchestration module is responsible for request validation, AI invocation, generated output validation, and coordination with Media Service
- AI rendering must use only the clothing items provided in the request
- when `marketplace_item_id` is provided, AI rendering may use the single ClothingItem referenced by that active listing even if the clothing item is owned by another user
- AI rendering must not invent clothing items or canonical entity fields
- Virtual Try-On Core v1 is synchronous only
- successful preview generation creates a canonical `MediaAsset` owned by the authenticated user
- successful Virtual Try-On Core v1 responses must return the generated preview with `status` set to `active`
- the returned `storage_url` must follow Media Core signed-URL semantics
- the returned `storage_url` must be a time-limited signed URL generated by Media Service
- S3-compatible generated preview object keys should use the `media/virtual-try-on/{yyyy}/{MM}/{dd}/` operational prefix
- preview retrieval after creation uses the canonical Media API
- if generation or backend validation fails, no `MediaAsset` is persisted
- virtual try-on requests must not create or modify `Outfit`, `ClothingItem`, or other canonical entities

### Response

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655441100",
    "owner_user_id": "550e8400-e29b-41d4-a716-446655440300",
    "media_type": "image",
    "storage_url": "https://media.warehouse.app/media/550e8400-e29b-41d4-a716-446655441100.jpg?signature=example&expires_at=2025-01-15T10:40:00Z",
    "mime_type": "image/jpeg",
    "width": 1080,
    "height": 1440,
    "created_at": "2025-01-15T10:30:00Z",
    "status": "active"
  }
}
```

### Response Rules

- response must conform to the canonical `MediaAsset` schema
- `owner_user_id` must be the authenticated user
- `storage_url` must follow the canonical Media Core signed-URL rules
- `status` must follow the canonical Media Status enum
- successful Virtual Try-On Core v1 responses must return `status = active`
- response must not include non-canonical preview wrapper fields

### Error Rules

- invalid or inaccessible `ClothingItem` references must use canonical Closet error codes
- invalid or inaccessible `Outfit` references must use canonical Outfit error codes
- invalid marketplace references must use canonical Marketplace error codes
- inactive marketplace listings must use canonical `MARKETPLACE_ITEM_NOT_ACTIVE`
- rendering or processing failures must use canonical `MEDIA_PROCESSING_FAILED`, `SERVICE_UNAVAILABLE`, or `INTERNAL_SERVER_ERROR` as appropriate

---

## Virtual Try-On API Rules

- virtual try-on is a backend orchestration workflow, not a canonical owning service
- Virtual Try-On Core v1 is implemented as a backend orchestration module, not a new canonical owning service
- persisted preview output remains owned by Media Service
- persisted preview outputs must use the canonical `MediaAsset` entity only
- Virtual Try-On Core v1 preview requests may reference authenticated-user `ClothingItem`, optional authenticated-user `Outfit`, and an optional active `MarketplaceItem`, but must not modify them
- `body_reference_media_asset_id` is out of scope for Virtual Try-On Core v1
- the API must not introduce non-canonical preview entities, status objects, or media linkage fields
- all generated outputs must pass backend validation before persistence

---

# Chat API

## Overview

The Chat API provides messaging functionality between users in the context of a marketplace listing.

Chat rooms exist only for communication between a buyer and a seller regarding a specific MarketplaceItem.

The Chat API must not introduce messaging features that are not defined in the canonical schema.

Related canonical entities:

- ChatRoom
- Message
- MarketplaceItem
- User

---

## POST /chat/rooms

Creates a chat room between a buyer and a seller for a marketplace listing.

Authentication required: yes

### Request

```json
{
  "marketplace_item_id": "UUID"
}
```

### Rules

- marketplace_item_id must reference an existing MarketplaceItem
- the authenticated user becomes the buyer participant
- the seller is derived from the marketplace listing
- if a chat room already exists between the buyer and seller for the same marketplace item, the existing chat room may be returned instead of creating a new one

### Response

```json
{
  "data": {
    "id": "UUID",
    "marketplace_item_id": "UUID",
    "buyer_id": "UUID",
    "seller_id": "UUID",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

---

## GET /chat/rooms

Returns chat rooms that the authenticated user participates in.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "UUID",
      "marketplace_item_id": "UUID",
      "buyer_id": "UUID",
      "seller_id": "UUID",
      "created_at": "2025-01-15T10:30:00Z",
      "updated_at": "2025-01-15T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Rules

- only chat rooms involving the authenticated user may be returned
- pagination must follow the global API pagination rules

---

## GET /chat/rooms/{chat_room_id}

Returns a single chat room.

Authentication required: yes

### Response

```json
{
  "data": {
    "id": "UUID",
    "marketplace_item_id": "UUID",
    "buyer_id": "UUID",
    "seller_id": "UUID",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-15T10:30:00Z"
  }
}
```

### Rules

- the authenticated user must be a participant in the chat room

---

## DELETE /chat/rooms/{chat_room_id}

Deletes a chat room for its participants.

Authentication required: yes

### Request

No request body.

### Processing Rules

- `chat_room_id` must reference an existing `ChatRoom`
- the authenticated user must be either `buyer_id` or `seller_id`
- Chat Service must delete the chat room and its messages
- deleting a chat room must not modify the referenced `MarketplaceItem`

### Response

```json
{
  "data": {
    "id": "UUID",
    "deleted": true
  }
}
```

### Response Rules

- if the chat room does not exist or the authenticated user is not a participant, the API must return canonical `CHAT_ROOM_NOT_FOUND`

---

## GET /chat/rooms/{chat_room_id}/messages

Returns messages for a chat room.

Authentication required: yes

### Query Parameters

- page: integer
- page_size: integer

### Response

```json
{
  "items": [
    {
      "id": "UUID",
      "chat_room_id": "UUID",
      "sender_id": "UUID",
      "content": "string",
      "created_at": "2025-01-15T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total_items": 1,
    "total_pages": 1
  }
}
```

### Rules

- only chat participants may access messages
- messages must be ordered by creation time

---

## POST /chat/messages

Sends a message in a chat room.

Authentication required: yes

### Request

```json
{
  "chat_room_id": "UUID",
  "content": "string"
}
```

### Rules

- chat_room_id must reference an existing ChatRoom
- the authenticated user must be a participant in the chat room
- content must not be empty

### Response

```json
{
  "data": {
    "id": "UUID",
    "chat_room_id": "UUID",
    "sender_id": "UUID",
    "content": "string",
    "created_at": "2025-01-15T10:30:00Z"
  }
}
```
## WebSocket /ws/chat

Provides realtime chat message delivery for authenticated chat participants.

Authentication required: yes

### Connection

Clients connect to:

```text
/ws/chat?access_token={access_token}
```

### Client Messages

After connecting, a client subscribes to a chat room by sending:

```json
{
  "type": "subscribe",
  "chat_room_id": "UUID"
}
```

Rules:

- `chat_room_id` must reference an existing `ChatRoom`
- the authenticated user must be either `buyer_id` or `seller_id` of the chat room
- invalid WebSocket request payloads must return a realtime error event with canonical `INVALID_REQUEST`
- inaccessible chat rooms must return a realtime error event with canonical Chat error codes

### Server Events

When a message is created through canonical `POST /chat/messages`, subscribed participants receive:

```json
{
  "event": "chat_message_created",
  "data": {
    "id": "UUID",
    "chat_room_id": "UUID",
    "sender_id": "UUID",
    "content": "string",
    "created_at": "2025-01-15T10:30:00Z"
  }
}
```

Realtime error events use:

```json
{
  "event": "chat_error",
  "code": "INVALID_REQUEST",
  "message": "string"
}
```

WebSocket event envelopes are transport-only payloads and must not be persisted as canonical entities.
The WebSocket connection must not introduce message creation, message editing, message deletion, read receipts, typing indicators, or attachment workflows.

---

## Authorization Rules

The Chat API must enforce the following rules:

- only authenticated users may access chat endpoints
- only chat participants may access chat rooms
- only chat participants may read messages
- only chat participants may send messages

---

## Scope Constraints

The Chat API must not implicitly introduce additional messaging features unless they are added to the canonical schema.

The following features are out of scope:

- message reactions
- read receipts
- file attachments
- group chat
- message editing
- message deletion
- typing indicators
- push notification payload definitions

---

# Canonical Validation Rules

All API implementations must satisfy the following requirements.

- all request and response fields must conform to the canonical data schema
- no undocumented fields may appear in request or response bodies
- recommendation endpoints must not reference non-existent clothing items
- authenticated resources must enforce ownership validation
- AI-derived attributes must be validated before persistence

---

# API Change Rules

API modifications must follow this order.

documentation update  
→ API review  
→ implementation update

AI must never modify API behavior without updating this document first.

## Canonical Schema Binding Rules

All request and response bodies must conform to canonical entity definitions.

If an API uses an entity defined in `canonical_data_schema.md`, that entity schema is authoritative.

API documents must not redefine canonical entity fields unless the API explicitly defines a transport-only wrapper.

### Rules

1. `User` payloads must conform to the canonical `User` schema.
2. `ClothingItem` payloads must conform to the canonical `ClothingItem` schema.
3. `Outfit` payloads must conform to the canonical `Outfit` schema.
4. `Recommendation` payloads must conform to the canonical `Recommendation` schema.
5. `RecommendationFeedback` payloads must conform to the canonical `RecommendationFeedback` schema.
6. `Post` payloads must conform to the canonical `Post` schema.
7. `Comment` payloads must conform to the canonical `Comment` schema.
8. `MarketplaceItem` payloads must conform to the canonical `MarketplaceItem` schema.
9. `Order` payloads must conform to the canonical `Order` schema.
10. `PaymentTransaction` payloads must conform to the canonical `PaymentTransaction` schema.
11. `MediaAsset` payloads must conform to the canonical `MediaAsset` schema.
12. `ChatRoom` payloads must conform to the canonical `ChatRoom` schema.
13. `Message` payloads must conform to the canonical `Message` schema.

### Disallowed Patterns

The following are not allowed in API documentation:

- redefining canonical entity fields in endpoint-local format without explicit reason
- adding undocumented fields in example responses
- using inconsistent names for canonical entities
- mixing canonical entity data with inferred fields not defined in canonical schema

### AI Safety Notes

AI agents must not infer missing response fields from examples alone.

If an example payload conflicts with canonical schema, canonical schema takes precedence.
