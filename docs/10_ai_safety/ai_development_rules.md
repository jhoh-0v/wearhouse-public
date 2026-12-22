# AI Development Rules

## Purpose

This document defines the rules that AI-assisted development must follow when generating or modifying WearHouse system components.

These rules exist to prevent hallucinated system structures, invalid schema usage, and incorrect service implementations.

This document governs **AI-generated code behavior and AI-assisted system development**.

Authoritative system definitions remain in the canonical specification layer.

---

# Canonical Authority

The following documents define the authoritative system specifications.

AI-generated code must always follow them.

docs/canonical/canonical_data_schema.md  
docs/canonical/entity_index.md  
docs/canonical/service_spec.md  
docs/canonical/api_contract.md  

If any conflict occurs, canonical specifications always take precedence.

AI must never redefine canonical structures.

---

# Canonical Entity Whitelist

AI-generated code may only reference canonical entities defined in:

docs/canonical/canonical_data_schema.md

Allowed entities include:

User  
ClothingItem  
Outfit  
Recommendation  
RecommendationFeedback  
Post  
Comment  
MarketplaceItem  
MediaAsset  
ChatRoom  
Message  

AI must never introduce additional domain entities.

Examples of forbidden entities include:

BodyProfile  
AvatarProfile  
Order  
Transaction  
ExternalProduct  
ProductCatalog  

If a required entity does not exist in the canonical schema, it must first be added to the canonical layer before AI-generated code may reference it.

---

# Schema Authority Rule

Canonical schema definitions are authoritative only in:

docs/canonical/canonical_data_schema.md

AI-generated code must not:

- invent new entity fields
- rename canonical fields
- introduce alternative schema structures
- redefine canonical relationships
- embed derived structures that conflict with canonical schemas

All schema usage must follow canonical definitions exactly.

---

# Service Boundary Rule

AI-generated services must follow canonical service specifications.

Allowed services include:

Auth  
User  
Closet  
Outfit  
Recommendation  
Community  
Marketplace  
Media  
Chat  

AI must not create services outside this list.

Forbidden examples include:

BodyProfileService  
OrderService  
CatalogService  
ExternalRecommendationService  

Service ownership rules are defined in:

docs/canonical/service_spec.md

AI-generated code must not violate service ownership boundaries.

---

# API Contract Rule

All API definitions must follow canonical API contracts.

Authoritative API definitions are located in:

docs/canonical/api_contract.md

AI-generated code must not:

- invent new API endpoints
- modify request schemas
- modify response schemas
- redefine pagination formats
- redefine error response formats

All API behavior must remain consistent with canonical definitions.

---

# Canonical Entity Binding

When an API response contains canonical entities, the response payload must match the canonical entity schema.

Examples include:

User payloads must match the canonical User schema.  
ClothingItem payloads must match the canonical ClothingItem schema.  
Outfit payloads must match the canonical Outfit schema.  
Recommendation payloads must match the canonical Recommendation schema.  
Post payloads must match the canonical Post schema.
MarketplaceItem payloads must match the canonical MarketplaceItem schema.
MediaAsset payloads must match the canonical MediaAsset schema.
ChatRoom payloads must match the canonical ChatRoom schema.
Message payloads must match the canonical Message schema.
AI-generated code must not introduce derived fields that conflict with canonical entities.

---

# AI Output Processing Rule

AI outputs must never be treated as canonical entities directly.

All AI outputs must pass through the backend validation pipeline.

The correct processing pipeline is:

AI output  
→ backend validation  
→ canonical entity transformation  
→ persistence  

Raw AI outputs must never be written directly to application databases.

---

# AI System Isolation Rule

AI systems must remain isolated from core application infrastructure.

AI systems must not:

- access application databases directly
- modify persistent entities
- bypass backend validation
- execute business logic outside backend services

AI systems must remain stateless.

All state management occurs in backend services.

---

# Recommendation System Integration

Recommendation-related code must follow:

docs/04_ai/recommendation_contract.md
docs/04_ai/recommendation_pipeline.md

Important constraints include:

- recommendations must reference existing ClothingItem entities
- recommendations must use only user-owned clothing items
- invalid item references must be rejected
- recommendation outputs must map to canonical Recommendation entities

AI-generated recommendations must never invent clothing items.

---

# Backend Validation Responsibility

Backend services are responsible for validating:

- AI outputs
- schema conformance
- entity ownership
- canonical entity references
- service boundary enforcement

AI-generated code must never bypass backend validation.

Backend services remain the authoritative source of system data integrity.

---

# Forbidden AI Actions

AI-generated code must never perform the following actions.

Creating new entities outside canonical definitions.

Creating new schema fields not defined in canonical schemas.

Creating new services outside canonical service definitions.

Creating new API endpoints not defined in canonical contracts.

Persisting raw AI outputs without validation.

Allowing AI systems to access application databases directly.

Violating service ownership boundaries.

Referencing entities that do not exist in canonical schemas.

---

# AI Development Safety Principles

AI-assisted development must follow several core principles.

- canonical specifications are the source of truth
- schema structures must remain canonical
- AI outputs must be validated before persistence
- backend services enforce domain rules
- AI systems remain stateless and isolated

These principles ensure that AI-assisted development does not compromise system integrity.

---

# Summary

AI-assisted development within the WearHouse platform must follow strict constraints.

Key principles include:

- canonical specifications are authoritative
- only canonical entities may be referenced
- schema structures must remain unchanged
- backend services validate all AI outputs
- AI systems remain isolated from persistent system data
- service boundaries must be respected