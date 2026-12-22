# Profile Image Feature

## Document Purpose

This document describes the intended behavior of profile image change functionality in WearHouse.

The purpose of this document is to define:

- user-facing workflow
- feature scope
- service responsibilities
- validation expectations

This document does **not** define authoritative schemas, API payloads, or persistence structures.

Authoritative specifications remain:

- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`

If conflicts occur, canonical specifications always take precedence.

---

## Feature Overview

The profile image feature allows an authenticated user to replace the image shown on their profile screen with a newly selected image.

The intended user experience is similar to common consumer services:

- the user opens the profile screen
- the user taps a profile image change control
- the user selects an image from the device
- the system uploads the image through backend-managed media handling
- the profile image is updated after backend validation succeeds

This feature is intended to replace raw URL entry in the active mobile profile UX.

---

## Feature Scope

This feature includes:

- opening a profile image change action from the profile screen
- selecting a local image from the mobile client
- backend-managed upload and validation of the selected image
- updating the authenticated user's canonical `profile_image_url`
- reflecting the updated image in the profile UI

This feature is **out of scope** for the current release-candidate profile image work:

- image cropping
- image editing or filters
- multiple profile images
- profile image history
- avatar moderation workflows
- AI-generated profile images
- automatic cleanup of replaced media assets unless separately documented

---

## Canonical Entities

This feature involves the following canonical entities:

User  
MediaAsset

Entity definitions remain authoritative in:

- `docs/canonical/canonical_data_schema.md`

This document must not redefine canonical fields.

## Canonical Schema Decision

For the current profile image feature direction, canonical schema changes are **not required**.

The existing canonical `User.profile_image_url` field remains the target field for persisted profile image state.

The current feature direction does **not** require:

- a new `User` field
- a new `MediaAsset` field
- a persistent `User -> MediaAsset` reference field
- enum expansion
- nullability changes

The required work is limited to:

- canonical API definition
- service boundary definition
- backend orchestration
- mobile UX replacement

If a future version requires direct persistent `MediaAsset` reference modeling for profile images, that must be introduced through a separate canonical schema update first.

For S3-compatible storage, profile images should be stored under the
`media/profile/{yyyy}/{MM}/{dd}/` operational prefix. This prefix is an
operational storage convention only and does not introduce a persistent
`User -> MediaAsset` relationship.

---

## Canonical API Contract

At the time of writing, the canonical User schema already includes:

- `profile_image_url`

The canonical profile API defines:

- `GET /users/me`
- `PATCH /users/me`
- `POST /users/me/profile-image`

Profile image changes use the following contract:

- non-null profile image changes must use `POST /users/me/profile-image`
- `PATCH /users/me` may set `profile_image_url` to `null` to clear the profile image
- `PATCH /users/me` must not accept raw profile image URLs, signed URLs, data URLs, or storage paths as non-null `profile_image_url` values
- uploaded profile image binary content must be stored through backend-managed Media Service storage
- relational persistence stores only canonical metadata and the stable `User.profile_image_url` reference, not image binary content
- if the persisted `profile_image_url` is an S3-compatible stable storage path, profile API responses may return a Media Service-generated client-renderable presentation URL without changing the persisted canonical value
- if `profile_image_url` is returned as a backend-relative media path, the mobile client must resolve it against the configured backend API base URL before rendering
- replaced profile image resource cleanup is outside Auth/Profile v1 unless separately documented

---

## User Workflow

## Change Profile Image

Typical workflow:

1. The authenticated user opens the Profile screen.
2. The user taps a profile image change control.
3. The mobile client opens the device image picker.
4. The user selects one image.
5. The mobile client sends the image to `POST /users/me/profile-image`.
6. Backend services validate the image and process storage.
7. Backend updates the authenticated user's `profile_image_url` after successful processing.
8. The mobile client refreshes profile data and displays the updated image.

If the operation fails, the previous profile image remains unchanged.

---

## Clear Profile Image

The profile image may be cleared by sending `profile_image_url: null` to `PATCH /users/me`.

Clearing removes the canonical profile image reference from the authenticated user's profile. Automatic cleanup of the previously stored media resource is outside Auth/Profile v1 unless separately documented.

---

## Mobile Responsibilities

The mobile client may:

- present the profile image change button
- open the image picker
- show selection preview
- send the selected file to the backend-defined upload/change flow
- refresh the authenticated profile after success

The mobile client must not:

- generate permanent profile image URLs
- bypass backend validation
- persist image metadata directly
- invent profile image business rules

---

## Backend Responsibilities

Backend responsibilities for this feature are:

- validate the uploaded image according to documented media constraints
- coordinate any required media storage interaction
- determine the final canonical value to store in `User.profile_image_url`
- update the authenticated user's profile only after successful validation
- store only the stable profile image reference on `User`, not uploaded image binary content
- return canonical profile data after the change succeeds

The backend remains the single source of truth for:

- file validation
- final URL generation or selection
- persistence decisions
- authorization

---

## Media Handling Rules

This feature depends on canonical Media Service behavior but is not itself a general media library feature.

Required behavior at the feature level:

- the selected profile image must be processed through backend-managed media handling
- invalid uploads must be rejected by backend validation
- the final profile image value stored on the user profile must be compatible with canonical `profile_image_url` rules
- uploaded image binary content must not be stored directly in the relational `users` table

Important:

- if Media Service returns time-limited signed URLs, those values must not be treated as permanent profile URLs
- the final persisted profile image value must be a stable, non-expiring image URL or backend-relative media access path compatible with canonical User rules

---

## Validation Expectations

The final implemented feature must support at least the following cases:

### Happy Path

- authenticated user selects a supported image
- upload succeeds
- profile image updates successfully
- refreshed profile data contains the new image reference
- mobile profile screen displays the new image

### Failure Cases

- unauthenticated user attempts profile image change
- unsupported file type
- file size exceeds allowed media rules
- upload/storage failure
- backend validation failure

Failure behavior must preserve the existing profile image state unless canonical rules explicitly document otherwise.

---

## Security and Ownership Constraints

The profile image change feature must preserve the following constraints:

- only the authenticated user may change their own profile image
- mobile must not directly access infrastructure storage
- backend validation must run before profile persistence changes
- service ownership boundaries between User and Media must remain documented and respected

---

## Screen-Level Expectations

The Profile screen should expose this feature through a standard user-facing control instead of raw URL input.

Expected visible states include:

- current profile image or placeholder
- image selection action
- upload in progress state
- upload failure message
- updated image after success

The concrete screen wording and component structure remain governed by:

- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/ui_component_guidelines.md`

---

## Completion Criteria

This feature is considered complete only when all of the following are true:

1. A documented backend-managed profile image change workflow exists.
2. Canonical API documents define the concrete request/response path used by clients.
3. The authenticated user's `profile_image_url` is updated through documented backend behavior only.
4. Mobile no longer requires raw profile image URL entry for standard usage.
5. Relational User persistence stores only the stable profile image reference, not image binary content.
6. Relevant backend and mobile validations pass.

---

## Related Specification Documents

This feature depends on the following documents:

- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`
- `docs/05_data/storage_architecture.md`
- `docs/06_mobile/screen_spec.md`

If schema changes become necessary later, `docs/canonical/canonical_data_schema.md` must be updated before implementation.
