# Virtual Try-On System

This document describes the virtual try-on system used in the WearHouse platform.

The virtual try-on system generates visual previews of outfits by combining clothing items with optional authenticated-user outfit context and optional active marketplace listing context.

This feature allows users to visualize how selected clothing items may appear when worn together.

This document explains the role of the virtual try-on system and its interaction with other platform components.

---

# Purpose

The purpose of the virtual try-on system is to generate visual representations of outfits created from a user's clothing items.

These visualizations help users:

preview outfit combinations  
explore styling ideas  
improve confidence in outfit choices  

The system uses AI image generation techniques to produce these visual previews.

---

# System Components

The virtual try-on system consists of the following components.

Backend Virtual Try-On Module  
AI Image Generation Engine  
Media Storage System  
Clothing Item Data  
Optional Outfit Context

The backend module orchestrates the entire process and ensures system constraints are respected.

---

# System Interaction Flow

Virtual try-on generation follows a backend-controlled workflow.

Mobile Application  
-> Backend API  
-> Backend Virtual Try-On Module  
-> AI Image Generation Engine  
-> Media Service-managed Storage  
-> API Response

Client applications must never communicate directly with AI image generation systems.

---

# Input Data

The virtual try-on system receives the following inputs.

Selected clothing items  
Optional active marketplace listing  
Clothing images  
Optional authenticated-user outfit context  

Direct clothing items referenced by the system must exist in the user's closet.
Marketplace-origin clothing items must be resolved through an active `MarketplaceItem` before rendering.

For Virtual Try-On Core v1:

- `clothing_item_ids` is optional when `marketplace_item_id` is provided
- direct `clothing_item_ids` must contain one or more unique authenticated-user clothing items when provided
- `marketplace_item_id` is optional and must reference an active marketplace listing when provided
- the combined direct and marketplace-derived clothing item set must contain one or more unique clothing items
- `source_outfit_id` is optional and must reference an authenticated-user outfit when provided
- `body_reference_media_asset_id` is deferred from v1
- mannequin selection may use transient backend rendering parameters derived from canonical User profile fields, but must not persist avatar or body-profile data
- mannequin preset image files may be selected from backend runtime configuration and must remain transient rendering references only

The canonical clothing item schema is defined in:

docs/canonical/canonical_data_schema.md

---

# Image Generation

The AI image generation engine produces a visual representation of the selected outfit.

The generated image represents the combination of clothing items provided by the backend.

The AI system must not introduce clothing items that are not included in the input.

Generated visuals must correspond only to the selected clothing items.
When the input includes a marketplace listing, the AI rendering input must use only the `ClothingItem` referenced by that listing.

When a mannequin preset is used, it is a rendering instruction only.
The AI system must not output or persist mannequin profile data.

The backend or AI preparation layer may pass transient recognition hints to the generation engine when they are needed
to preserve the selected item's shape.
Examples include internal subtype, try-on slot hint, crop quality flags, mask quality flags, or reconstruction status.
These hints are rendering inputs only.
They must not create canonical clothing fields, mannequin fields, generated outfit fields, or user-facing style tags.
The preparation layer may also use existing clothing title text as a transient rendering hint, for example to preserve
high-shaft footwear when an item is stored under the user-facing shoes category but the title indicates boots.

When the source image is a person-worn photo instead of a clean product photo, virtual try-on preparation should prefer
item-level crops and segmentation masks over the original full image.
If the crop is partial, heavily occluded, or includes body/background pixels that would distort the garment, the
preparation layer should either use a validated reconstruction step or mark the item as not ready for production
try-on generation.
For footwear, especially boots or boot-like shoes, preparation must preserve shaft and ankle-coverage evidence.
If a footwear crop is too small, too shallow, or truncated against the source image edge so the model cannot distinguish
boot shaft height from low-cut footwear, the preparation layer should mark the item as requiring a product-quality or
generative garment reference instead of sending the ambiguous crop directly to production try-on generation.
Offline and pre-provider validation reports may classify crop dispatch readiness with transient values such as
`send_to_provider`, `manual_review_required`, or `blocked`.
These values are release-readiness and provider-routing evidence only.
They must not be persisted as canonical clothing metadata and must not be exposed as user-facing clothing tags.

For local development and offline validation, the backend may use a deterministic local rendering provider instead of a
paid AI image provider.
The local provider may compose the existing clothing images into category-specific mannequin slots to verify request
composition, image loading, and selected-item coverage.
This local preview is non-photorealistic and must not be treated as production image-generation quality.

---

# Media Storage

Generated images are stored in the platform's media storage system.

Stored media assets may include:

virtual try-on images  
generated outfit previews  

Media assets are stored using the canonical MediaAsset entity defined in:

docs/canonical/canonical_data_schema.md

The backend is responsible for creating and storing media asset records.

For Virtual Try-On Core v1:

- successful generation stores and returns a canonical `MediaAsset` with `status = active`
- returned `storage_url` must follow Media Core signed-URL semantics
- if generation or validation fails, no `MediaAsset` is persisted

---

# Backend Responsibilities

The backend performs several critical tasks in the virtual try-on pipeline.

These responsibilities include:

validating clothing item references  
validating active marketplace listing references  
validating optional outfit ownership  
preparing image generation inputs  
invoking the AI generation engine  
storing generated images  
returning media references to the client

AI systems must not write media assets directly to storage.

The backend must validate generated output before persistence and must reject invalid output instead of inventing repairs.

---

# Safety Constraints

The virtual try-on system must follow strict safety constraints.

AI must not generate clothing items that are not included in the input.

AI must not modify clothing metadata.

AI must not bypass backend validation.

All generated outputs must be validated by the backend before being accepted by the system.

Additional safety rules are defined in:

docs/governance/ai_hallucination_prevention.md

---

# Model Independence

The virtual try-on system may use different image generation models.

Possible model types include:

diffusion models  
image synthesis models  
3D rendering systems  

Regardless of the model used, generated outputs must follow system constraints.

---

# Summary

The virtual try-on system provides AI-generated visual previews of outfits.

The system ensures that:

outfit visualizations are generated from real clothing items  
generated images are safely stored as media assets  
AI outputs follow strict backend validation rules  

All virtual try-on functionality must follow the rules defined in this document.
