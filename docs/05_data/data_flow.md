# Data Flow Architecture

## Purpose

This document describes typical data flows within the WearHouse platform.

It explains how data moves between system components during common operations.

This document is **explanatory** and does not define authoritative system behavior.

Authoritative specifications are defined in:

- docs/canonical/api_contract.md
- docs/canonical/service_spec.md
- docs/canonical/canonical_data_schema.md
- docs/04_ai/

If conflicts occur, canonical specifications always take precedence.

---

# Scope

This document illustrates high-level flows involving:

- user data
- clothing data
- outfit data
- recommendation data
- community content
- marketplace content
- media assets

The flows described here are **illustrative examples** and do not define required implementation details.

---

# Clothing Item Creation Flow

This flow describes how a clothing item enters the system.

1. User captures or uploads a clothing image from the mobile application.

2. The mobile application sends the image to a backend API.

3. The backend stores the uploaded image as a MediaAsset.

4. The backend invokes a clothing analysis AI service.

5. The AI service extracts clothing attributes.

6. The backend validates the returned attributes.

7. A ClothingItem entity is created.

8. The ClothingItem is associated with the uploaded MediaAsset.

---

# Outfit Creation Flow

This flow describes how users create outfits.

1. The user selects multiple ClothingItem entities.

2. The mobile application sends the selected item identifiers to the backend.

3. The backend validates that the items belong to the requesting user.

4. The backend constructs a new Outfit entity referencing the selected ClothingItem entities.

5. The Outfit is stored and returned to the client.

---

# Recommendation Generation Flow

This flow describes how outfit recommendations are generated.

1. The user requests outfit recommendations.

2. The backend retrieves the user's ClothingItem collection.

3. The backend constructs structured input for the recommendation AI system.

4. The recommendation AI service generates candidate outfit combinations.

5. The backend validates recommendation results.

Validation includes:

- verifying referenced ClothingItem entities exist
- ensuring items belong to the requesting user
- rejecting invalid or unknown entities

6. Valid recommendations are returned to the client.

Recommendation persistence may optionally occur depending on system configuration.

---

# Community Post Flow

This flow describes the creation of community posts.

1. A user creates a post in the mobile application.

2. The client sends the post content to the backend.

3. If the post contains images, those images are uploaded as MediaAsset entities.

4. The backend creates a Post entity referencing the associated MediaAsset entities.

5. The post becomes available in community feeds.

---

# Marketplace Listing Flow

This flow describes how items are listed in the marketplace.

1. A user selects a ClothingItem from their closet.

2. The user creates a marketplace listing.

3. The backend validates that the ClothingItem belongs to the user.

4. The backend creates a MarketplaceItem entity referencing the ClothingItem.

5. Associated images are referenced through MediaAsset entities.

6. The marketplace listing becomes visible to other users.

---

# Media Upload Flow

This flow describes how images enter the system.

1. The mobile client uploads an image.

2. The backend receives the image.

3. The image is stored in object storage.

4. A MediaAsset entity is created representing the stored media.

5. Domain entities such as ClothingItem, Post, or MarketplaceItem may reference the MediaAsset.

---

# Data Validation Responsibilities

Data validation is handled by backend services.

Responsibilities include:

- verifying entity ownership
- validating entity references
- enforcing canonical schema structures
- rejecting invalid AI outputs

The backend remains the authoritative validator for all system data.

---

# AI Integration in Data Flows

AI systems participate in several flows:

- clothing attribute extraction
- recommendation generation
- virtual try-on generation

AI systems receive structured input from backend services and return structured output.

AI services must not:

- persist application data
- modify application databases
- define new entities

All AI outputs must be validated by backend services.

---

# Data Ownership Principles

Each domain entity is owned by a specific service domain.

Examples include:

- ClothingItem owned by the closet domain
- Outfit owned by the outfit domain
- Recommendation owned by the recommendation domain
- Post owned by the community domain
- MarketplaceItem owned by the marketplace domain
- MediaAsset owned by the media domain

Service ownership is defined in:

docs/canonical/service_spec.md

---

# Summary

This document illustrates typical data flows in the WearHouse system.

These flows are conceptual examples designed to clarify how data moves through the platform.

Authoritative definitions of entities, schemas, and APIs remain in the canonical specification layer.