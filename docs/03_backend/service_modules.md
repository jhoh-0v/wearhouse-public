# Service Modules

## Purpose

This document describes how backend service modules are organized in the WearHouse platform.

It explains the responsibilities of each module and the boundaries between them.

This document is **explanatory** and does not define authoritative service specifications, schema fields, or API contracts.

Authoritative definitions are located in:

- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md

If conflicts occur, canonical specifications always take precedence.

---

# Module Organization Principles

Backend modules are organized by domain.

Each module is responsible for:

- domain-specific business logic
- domain validation
- application workflows within the domain
- persistence coordination for entities owned by the domain

A module must not redefine canonical schemas or introduce non-canonical entities.

---

# Core Service Modules

The backend is organized around the following canonical service domains.

## Auth Module

Responsibilities:

- login and registration flows
- token issuance and validation
- session-related authentication logic
- authentication guards and access checks

This module manages authentication mechanisms but does not own full user profile data.

The Auth Module is an internal backend module, not a separate canonical service.

Canonical ownership for authentication-related backend behavior remains within the User Service boundary unless `docs/canonical/service_spec.md` is updated first.

---

## User Module

Responsibilities:

- user profile management
- account settings
- profile-related business logic

Primary canonical entity usage:

- User

The canonical User definition is authoritative in the canonical schema.

---

## Closet Module

Responsibilities:

- clothing item creation and management
- clothing metadata handling
- clothing ownership validation
- integration with clothing analysis AI workflows

Primary canonical entity usage:

- ClothingItem

This module may coordinate with the Media module and AI services when clothing images are uploaded.

---

## Outfit Module

Responsibilities:

- outfit creation
- outfit updates
- outfit composition workflows
- validation of ClothingItem references used in outfits

Primary canonical entity usage:

- Outfit

This module may reference ClothingItem entities through controlled application logic.

---

## Recommendation Module

Responsibilities:

- recommendation request handling
- recommendation workflow orchestration
- recommendation result validation
- recommendation feedback handling

Primary canonical entity usage:

- Recommendation
- RecommendationFeedback

This module coordinates recommendation AI interactions.

It must transform validated recommendation results into canonical Recommendation structures.

---

## Community Module

Responsibilities:

- post creation and management
- community content workflows
- validation of user-generated content references

Primary canonical entity usage:

- Post

This module may coordinate with the Media module when posts include uploaded images.

---

## Marketplace Module

Responsibilities:

- marketplace listing creation
- listing updates
- marketplace workflow validation
- item visibility and ownership checks

Primary canonical entity usage:

- MarketplaceItem

This module may coordinate with Closet and Media functionality through controlled service boundaries.

---

## Chat Module

Responsibilities:

- chat room lifecycle
- message creation
- buyer-seller communication

Primary canonical entity usage:

- ChatRoom
- Message

---

## Media Module

Responsibilities:

- media metadata management
- media asset registration
- association of uploaded media with domain entities
- coordination between object storage and relational records

Primary canonical entity usage:

- MediaAsset

This module manages system-level media references but does not change ownership rules of other domain entities.

---

# Internal Module Responsibilities

A service module may contain internal implementation components such as:

- controllers or handlers
- application services
- domain services
- repositories
- validators
- mappers

These internal structures are implementation details.

They must not be treated as authoritative schema definitions.

If implementation uses entity classes or persistence models, those structures must remain aligned with canonical schemas.

Canonical field and type authority always remains in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md

---

# Module Boundary Rules

Each module owns the logic and persistence coordination of its domain.

The following rules apply:

- a module may manage only its own domain workflows
- a module must not directly read or write another module's database tables
- a module must not redefine another domain's canonical entity structure
- a module must not introduce new domain entities outside canonical specifications

These rules reduce coupling and prevent schema drift.

---

# Cross-Module Communication

Modules may interact when required by business workflows.

However, those interactions must remain controlled.

Allowed patterns include:

- invoking defined application services
- requesting data through controlled service interfaces
- validating references through explicit domain operations

Forbidden patterns include:

- direct repository access across modules
- direct database table access across modules
- implicit sharing of persistence models as if they were canonical contracts

Cross-module interactions must preserve ownership boundaries.

---

# Canonical Schema Usage

Modules may use canonical entities in implementation.

However, canonical entity definitions must not be re-authored inside backend module documentation or code design documents.

Important rules:

- field definitions come from canonical schema documents
- ownership mappings come from canonical entity and service specifications
- backend modules implement logic using canonical structures
- backend modules do not create alternative schema authorities

This prevents divergence between documentation and implementation.

---

# Recommendation Module Constraints

The Recommendation module requires additional constraints for safe AI-assisted development.

Recommendation workflows must ensure:

- only existing ClothingItem entities are referenced
- only user-owned clothing items are used for personalized recommendations
- unknown or invalid item references are rejected
- raw intermediate AI outputs are not treated as persistent canonical entities
- validated outputs are transformed into canonical Recommendation structures

Authoritative recommendation rules are defined in:

- docs/04_ai/recommendation_contract.md
- docs/canonical/canonical_data_schema.md

---

# Media Coordination

Several modules may need media-related behavior.

Examples include:

- Closet module associating clothing photos with ClothingItem
- Community module associating images with Post
- Marketplace module resolving listing imagery through canonical ClothingItem or other canonical media references
- Recommendation or try-on workflows associating generated images with MediaAsset

Media coordination must still preserve domain boundaries.

Media file storage and MediaAsset registration must remain aligned with backend ownership rules.

---

# Security and Validation Responsibilities

Each module is responsible for enforcing domain-level validation and access control checks relevant to its workflows.

Examples include:

- ownership validation
- permission checks
- entity existence checks
- reference validation
- input validation

Global authentication and broader security enforcement are described in backend security documentation.

---

# Relationship to Other Backend Documents

This document explains module boundaries and responsibilities.

Related backend documents include:

- backend_architecture.md
- authentication.md
- error_handling.md
- security_architecture.md

These documents describe broader backend architecture and operational rules.

---

# Summary

The WearHouse backend service modules follow these principles:

- modules are aligned to canonical service domains
- each module owns its domain logic and persistence coordination
- canonical schemas define entity structures
- modules must not directly access other modules' databases
- cross-module communication must occur through controlled interfaces
- AI-related outputs must be validated before becoming canonical entities

These principles improve backend consistency and reduce hallucination risk during AI-assisted development.
