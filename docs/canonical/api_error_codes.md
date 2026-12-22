# API Error Codes

This document defines the canonical error codes used by the WearHouse API.

All services must use these codes when returning API errors.

The error response format is defined in `api_contract.md`.

Example error response:

```json
{
  "error": {
    "code": "USER_NOT_FOUND",
    "message": "The requested user does not exist."
  }
}
```

Rules:

- `code` must match one of the canonical error codes defined in this document
- `message` should be human-readable but must not expose internal system details
- services must not invent undocumented error codes
- new error codes must be added to this document before implementation

---

# Error Code Structure

Error codes follow the format:

```
DOMAIN_ERROR_TYPE
```

Examples:

```
USER_NOT_FOUND
MEDIA_UPLOAD_FAILED
MARKETPLACE_ITEM_NOT_ACTIVE
```

Domains correspond to system services.

| Domain | Service |
|------|------|
| AUTH | User Service |
| USER | User Service |
| CLOSET | Closet Service |
| OUTFIT | Outfit Service |
| RECOMMENDATION | Recommendation Service |
| COMMUNITY | Community Service |
| MARKETPLACE | Marketplace Service |
| PAYMENT | Payment Service |
| MEDIA | Media Service |
| CHAT | Chat Service |
| SYSTEM | Platform-level errors |

---

# Auth Errors

| Code | Description |
|-----|-------------|
AUTH_INVALID_CREDENTIALS | Email or password is incorrect |
AUTH_TOKEN_EXPIRED | Access token has expired |
AUTH_TOKEN_INVALID | Access token is invalid |
AUTH_REFRESH_TOKEN_INVALID | Refresh token is invalid |
AUTH_UNAUTHORIZED | Authentication required for this endpoint |

Usage notes:

- invalid login credentials use `AUTH_INVALID_CREDENTIALS`
- missing bearer token on protected endpoints uses `AUTH_UNAUTHORIZED`
- malformed bearer token uses `AUTH_TOKEN_INVALID`
- expired access token uses `AUTH_TOKEN_EXPIRED`
- malformed, invalid, or expired refresh token uses `AUTH_REFRESH_TOKEN_INVALID`

---

# User Errors

| Code | Description |
|-----|-------------|
USER_NOT_FOUND | Requested user does not exist |
USER_EMAIL_ALREADY_EXISTS | Email address already registered |
USER_USERNAME_ALREADY_EXISTS | Username already taken |
USER_PROFILE_UPDATE_FORBIDDEN | User profile update is not permitted |
USER_PROFILE_PRIVATE | User profile is private |
USER_BLOCK_SELF_FORBIDDEN | User cannot block themselves |

Usage notes:

- duplicate signup email uses `USER_EMAIL_ALREADY_EXISTS`
- duplicate signup username uses `USER_USERNAME_ALREADY_EXISTS`

---

# Closet Errors

| Code | Description |
|-----|-------------|
CLOTHING_ITEM_NOT_FOUND | Clothing item does not exist |
CLOTHING_ITEM_ACCESS_DENIED | User does not own the clothing item |
CLOTHING_ITEM_IN_USE | Clothing item is still referenced by other resources |
CLOTHING_ITEM_INVALID_METADATA | Clothing metadata failed validation |
CLOSET_LIMIT_REACHED | User has reached closet item limit |

---

# Outfit Errors

| Code | Description |
|-----|-------------|
OUTFIT_NOT_FOUND | Outfit does not exist |
OUTFIT_ACCESS_DENIED | User does not own the outfit |
OUTFIT_INVALID_ITEM_REFERENCE | Outfit references invalid clothing items |
OUTFIT_IN_USE | Outfit is still referenced by other resources |

---

# Recommendation Errors

| Code | Description |
|-----|-------------|
RECOMMENDATION_NOT_FOUND | Recommendation does not exist |
RECOMMENDATION_GENERATION_FAILED | Recommendation generation failed |
RECOMMENDATION_INVALID_CONTEXT | Recommendation context is invalid |
RECOMMENDATION_ITEM_REFERENCE_INVALID | Recommendation references invalid clothing items |

---

# Community Errors

| Code | Description |
|-----|-------------|
POST_NOT_FOUND | Post does not exist |
POST_ACCESS_DENIED | User cannot access this post |
POST_UPDATE_FORBIDDEN | User cannot modify the post |
POST_REPORT_SELF_FORBIDDEN | User cannot report their own post |
COMMENT_NOT_FOUND | Comment does not exist |
COMMENT_UPDATE_FORBIDDEN | User cannot modify the comment |
COMMENT_DELETE_FORBIDDEN | User cannot delete the comment |
COMMENT_CREATION_FAILED | Comment could not be created |

---

# Marketplace Errors

| Code | Description |
|-----|-------------|
MARKETPLACE_ITEM_NOT_FOUND | Marketplace item does not exist |
MARKETPLACE_ITEM_ACCESS_DENIED | User does not own the listing |
MARKETPLACE_ITEM_NOT_ACTIVE | Listing is not active |
MARKETPLACE_INVALID_STATUS_TRANSITION | Requested listing status transition is not allowed |
MARKETPLACE_INVALID_CLOTHING_ITEM | Referenced clothing item is invalid |

---

# Payment Errors

| Code | Description |
|-----|-------------|
ORDER_NOT_FOUND | Requested order does not exist |
PAYMENT_VERIFICATION_FAILED | Payment verification failed or paid amount does not match the order amount |
PAYMENT_INSUFFICIENT_FUNDS | Insufficient WH Pay balance |
PAYMENT_PIN_INVALID | Payment PIN is invalid |
PAYMENT_PIN_REQUIRED | WH Pay payment PIN is not configured for the user |
PAYMENT_ITEM_ALREADY_SOLD | Marketplace item is no longer available for purchase |
PG_COMMUNICATION_ERROR | External payment gateway communication failed |
INVALID_PAYMENT_STATUS | Payment operation is not valid for the current order or transaction status |

Usage notes:

- gateway amount mismatch uses `PAYMENT_VERIFICATION_FAILED`
- external payment gateway API or SDK failures use `PG_COMMUNICATION_ERROR`
- verification, cancellation, or retry requests for already-finalized states use `INVALID_PAYMENT_STATUS`

---

# Media Errors

| Code | Description |
|-----|-------------|
MEDIA_NOT_FOUND | Media asset does not exist |
MEDIA_UPLOAD_FAILED | File upload failed |
MEDIA_INVALID_TYPE | Unsupported media type |
MEDIA_PROCESSING_FAILED | Media processing failed |
MEDIA_ACCESS_DENIED | User does not own the media asset |

---

# Chat Errors

| Code | Description |
|-----|-------------|
CHAT_ROOM_NOT_FOUND | Chat room does not exist |
CHAT_ROOM_ACCESS_DENIED | User is not a participant in the chat room |
MESSAGE_NOT_FOUND | Message does not exist |
MESSAGE_SEND_FAILED | Message could not be sent |

---

# System Errors

| Code | Description |
|-----|-------------|
CONCURRENCY_CONFLICT | Requested operation conflicted with another concurrent update |
INVALID_REQUEST | Request payload is invalid |
RESOURCE_NOT_FOUND | Requested resource does not exist |
RATE_LIMIT_EXCEEDED | Too many requests |
INTERNAL_SERVER_ERROR | Unexpected server error |
SERVICE_UNAVAILABLE | Service temporarily unavailable |

---

# Error Handling Rules

All API services must follow these rules.

1. Every error response must include a canonical error code.
2. HTTP status codes must correspond to the error category.
3. Services must not leak internal implementation details in messages.
4. Clients should rely on `error.code` for programmatic handling.
5. AI agents interacting with APIs must interpret errors using the canonical error code list.

---

# Adding New Error Codes

When introducing a new error:

1. update this document
2. review the change
3. implement the error in the service

Error codes must not be introduced in implementation before documentation.
