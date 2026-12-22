# Virtual Try-On Feature

## Document Purpose

This document describes the virtual try-on functionality of the WearHouse platform.

The virtual try-on feature allows users to visualize how clothing items from their closet or active marketplace listings may appear when worn.

This document explains feature behavior, user workflows, and system responsibilities.

This document **does not define authoritative schemas, APIs, or entity structures**.

Authoritative specifications are located in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md
- docs/canonical/api_contract.md

If conflicts occur, canonical specifications always take precedence.

---

# Feature Overview

The virtual try-on feature allows users to preview clothing items using AI-generated visualizations.

The system renders clothing items onto a visual model to simulate how the clothing may appear when worn.

Key capabilities include:

- previewing individual clothing items
- previewing outfit combinations
- previewing an active marketplace listing item
- generating try-on images using AI rendering
- displaying generated try-on previews

The feature focuses on **visualization of existing clothing items** and does not create or modify clothing data.

---

# Feature Scope

The virtual try-on feature includes the following capabilities:

- selecting clothing items for preview
- generating try-on images using AI
- displaying try-on preview images
- optionally previewing multi-item outfits

For Virtual Try-On Core v1, the implemented scope is limited to:

- `POST /virtual-tryon/previews`
- synchronous preview generation only
- optional `clothing_item_ids` when `marketplace_item_id` is provided
- optional `marketplace_item_id`
- optional `source_outfit_id`
- canonical `MediaAsset` output only

Virtual Try-On Core v1 accepts authenticated-user closet item IDs and active marketplace listing IDs.
Marketplace-origin try-on resolves the listing to its referenced canonical `ClothingItem` before AI rendering.

The following capabilities are **outside the scope** of this feature:

- avatar customization systems
- body reference media inputs
- body measurement storage
- clothing size simulation
- virtual fitting accuracy guarantees
- 3D garment simulation

If these capabilities are introduced in the future, they must first be defined in the canonical layer.

---

# Canonical Entities

The virtual try-on feature interacts with the following canonical entities:

ClothingItem  
MarketplaceItem  
Outfit  
MediaAsset  
User

Entity definitions are located in:

docs/canonical/canonical_data_schema.md

This document must not redefine entity schemas.

---

# Try-On Rendering Constraint

Virtual try-on previews must be generated using clothing items that either exist in the user's closet or are referenced by an active marketplace listing.

The rendering system must not introduce:

- synthetic clothing items
- clothing items not stored in the system

The relationship structure is:

```text
User Closet
     ->
ClothingItem
     ->
AI Rendering
     ->
Generated Try-On Image
```

Marketplace-origin previews follow this relationship:

```text
MarketplaceItem(status=active)
     ->
ClothingItem
     ->
AI Rendering
     ->
Generated Try-On Image
```

Generated previews are visualizations only and do not modify the original clothing data.

Persisted preview outputs use the canonical MediaAsset entity.

For S3-compatible storage, generated virtual try-on preview images should be
stored under the `media/virtual-try-on/{yyyy}/{MM}/{dd}/` operational prefix.
This prefix is not a canonical field and must not change MediaAsset API
payload shape.

---

# Rendering Model

The rendering process may use a visual model representing a human body.

Examples include:

- mannequin templates
- generic body models
- AI-generated avatars
- neutral body silhouettes

These models are **rendering parameters**, not persistent system entities.

The system must not introduce new canonical entities such as:

BodyProfile  
AvatarProfile  
MannequinEntity

All rendering parameters must remain transient.

For the active Virtual Try-On Core v1 direction, the rendering model may be selected from a small set of transient mannequin presets derived from the authenticated user's canonical profile fields:

- `gender`
- `height_cm`
- `weight_kg`

This preset selection must not create new persistent body-profile, avatar, or mannequin entities.
The selected preset is an internal rendering parameter only.
If backend runtime configuration provides local mannequin template images, the backend may attach the selected template image to the AI rendering request without exposing it as API input or persisted data.
If profile height or weight is not set, the backend may use a neutral default preset.
The mobile client may explain which profile values influence the preview, but it must not send non-canonical body measurements through `POST /virtual-tryon/previews`.

---

# User Workflows

## Preview Clothing Item

Typical workflow:

1. The user selects a clothing item.
2. The mobile client sends a try-on request.
3. Backend services retrieve clothing images.
4. Backend services invoke AI rendering services.
5. AI generates a preview image.
6. Backend services validate the generated image.
7. The preview media record is returned to the client.

For Virtual Try-On Core v1, this workflow is synchronous and the mobile client receives the final preview `MediaAsset` in the initial response.

---

## Preview Outfit Combination

Users may preview multiple clothing items together.

Typical workflow:

1. The user selects multiple clothing items.
2. The mobile client sends a try-on request.
3. Backend services retrieve clothing images.
4. AI rendering services generate a combined preview.
5. Backend services validate the generated image.
6. The preview media record is returned to the client.

Outfit previews are temporary visualizations.

They do not automatically create Outfit entities.

---

## Preview Marketplace Listing

Users may preview a listed marketplace item before contacting the seller.

Typical workflow:

1. The user opens an active marketplace listing.
2. The mobile client sends the listing ID as `marketplace_item_id`.
3. Backend services validate that the listing exists and is active.
4. Backend services resolve the listing's referenced ClothingItem.
5. AI rendering services generate a preview using that ClothingItem and the authenticated user's transient mannequin preset.
6. Backend services validate the generated image.
7. The preview media record is returned to the requesting user.

Marketplace-origin try-on does not modify the listing, seller clothing item, or any marketplace state.

The mobile client may include authenticated-user `clothing_item_ids` together with `marketplace_item_id` so a user can
combine an active marketplace listing with additional items from their own closet. The marketplace listing remains the
only allowed source of another user's clothing item in Virtual Try-On Core v1.

---

# Generated Media Handling

Try-on rendering produces generated images.

Generated images are treated as MediaAsset entities.

Typical workflow:

AI rendering  
-> backend validation  
-> MediaAsset creation  
-> response returned to client

For Virtual Try-On Core v1:

- generation is synchronous only
- successful responses return canonical `MediaAsset` with `status = active`
- returned `storage_url` must follow Media Core signed-URL semantics
- if generation or validation fails, no `MediaAsset` is persisted

The mobile client may call the same synchronous preview API in the background after a recommendation result is
generated so the explicit virtual try-on screen can reuse a completed preview. This is a client-side prefetch and
runtime-cache optimization only. It must not introduce a virtual try-on job entity, preview status API, persistent
client-side domain state, or additional request fields. If the user changes the selected item combination, the cached
preview must no longer be treated as the active preview for that screen.

---

# Backend Responsibilities

Backend services are responsible for:

- retrieving clothing images
- validating clothing item ownership
- validating active marketplace listing references
- invoking AI rendering services
- validating generated images
- creating MediaAsset records for generated previews
- returning preview media references to the mobile client

Backend services remain the authoritative source of try-on media data.

Persisted preview outputs remain owned by Media Service.

---

# API Interaction

All try-on operations must follow canonical API rules.

Important API endpoints include:

POST /virtual-tryon/previews  
GET /media/{media_asset_id}

Generated images returned to clients must follow canonical MediaAsset structures.

For Virtual Try-On Core v1, preview generation is synchronous only.

---

# Relationship with Other Features

The virtual try-on feature interacts with several platform features.

## Closet System

Try-on previews rely on clothing items stored in the user's closet.

Closet management is defined in:

docs/07_features/closet_system.md

---

## Outfit System

Users may preview outfits before saving them.

Saving outfits must occur through the Outfit system.

Try-on previews do not automatically create outfits.

Outfit workflows are defined in:

docs/07_features/outfit_feature.md

---

## Media System

Generated preview images are stored as MediaAsset entities.

Media storage rules follow canonical specifications.

---

# AI Safety Constraints

The virtual try-on system uses AI-generated imagery.

To prevent hallucinated system data, the following constraints apply:

- AI must not generate new clothing items
- AI must not generate new system entities
- AI outputs must not introduce new schema fields
- generated media must be validated before persistence
- AI services must remain stateless

These rules prevent AI outputs from violating canonical data structures.

---

# Scope Constraints

The virtual try-on feature must not introduce new domain entities outside canonical specifications.

All schema changes must occur in the canonical layer.

The feature must remain aligned with:

docs/canonical/service_spec.md

---

# Summary

The virtual try-on feature allows users to visualize clothing items using AI-generated previews.

Key principles include:

- previews use clothing items stored in the user's closet
- AI rendering generates temporary visualizations
- generated images are stored as MediaAsset entities
- backend services validate all AI outputs
- rendering parameters are not persistent entities
- canonical schemas define entity structures
