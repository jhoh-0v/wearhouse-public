# Service Architecture

## Purpose

This document describes the service-level architecture of the WearHouse backend.

It explains how backend services are organized, how responsibilities are divided, and how services interact.

This document is **explanatory**.

Authoritative service definitions are located in:

- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md

If conflicts occur, **canonical specifications always take precedence**.

---

# Service Architecture Overview

WearHouse backend functionality is organized into domain-oriented services.

Each service is responsible for:

- a specific domain
- the business logic of that domain
- the persistent data owned by that domain

Services must respect strict ownership boundaries.

---

# Core Service Domains

The backend is composed of the following logical services.

## Authentication Service

Responsibilities:

- user authentication
- session management
- token validation
- login and registration flows

This service manages authentication mechanisms but does not own full user profile data.

---

## User Service

Responsibilities:

- user profile management
- account settings
- profile metadata

Owned entities:

- User

User schema is defined in:

docs/canonical/canonical_data_schema.md

---

## Closet Service

Responsibilities:

- clothing item management
- clothing metadata storage
- clothing categorization

Owned entities:

- ClothingItem

This service coordinates with AI services for clothing analysis.

---

## Outfit Service

Responsibilities:

- outfit creation
- outfit storage
- outfit composition

Owned entities:

- Outfit

Outfits may reference multiple ClothingItem entities.

---

## Recommendation Service

Responsibilities:

- generating outfit recommendations
- managing recommendation requests
- validating AI recommendation results

Owned entities:

- Recommendation
- RecommendationFeedback

This service orchestrates AI recommendation pipelines.

---

## Community Service

Responsibilities:

- posts
- comments
- social interactions
- community content

Owned entities:

- Post

---

## Marketplace Service

Responsibilities:

- marketplace listings
- item selling
- item purchasing workflows

Owned entities:

- MarketplaceItem

---

## Chat Service

Responsibilities:

- chat room management
- messaging between users

---

## Media Service

Responsibilities:

- media asset storage
- image and media management
- media retrieval

Owned entities:

- MediaAsset

Media assets may be referenced by multiple services.

---

# Service Ownership Principles

Each service owns:

- its database tables
- its domain logic
- its domain validations

Services must **not directly access another service's database tables**.

All interactions must occur through service APIs.

---

# Data Ownership Rules

Each entity belongs to a single owning service.

Examples:

User → User Service

ClothingItem → Closet Service

Outfit → Outfit Service

Recommendation → Recommendation Service

Post → Community Service

MarketplaceItem → Marketplace Service

MediaAsset → Media Service

RecommendationFeedback → Recommendation Service

The authoritative entity mapping is defined in:

docs/canonical/entity_index.md

---

# Cross-Service Communication

Services communicate through APIs.

Allowed interaction:

Service A calls the API of Service B.

Forbidden interaction:

Service A directly reads or writes the database of Service B.

This rule prevents data coupling between services.

---

# AI Service Interaction

AI models are **not backend services**.

They operate as external processing components.

Backend services interact with AI services when needed.

Examples:

Closet Service → clothing analysis AI

Recommendation Service → recommendation AI

Backend services must:

- send structured input
- validate AI outputs
- persist validated results

AI services must never write directly to application databases.

---

# Service Boundary Example

Example interaction when generating recommendations:

1. Recommendation Service receives a recommendation request.

2. Recommendation Service retrieves clothing items from Closet Service.

3. Recommendation Service sends structured input to the recommendation AI system.

4. AI returns recommendation results.

5. Recommendation Service validates the results.

6. Recommendation entities are stored.

7. The response is returned to the client.

---

# Shared Capabilities

Some capabilities are shared across services.

These include:

Media Storage  
Authentication  
AI Processing

These capabilities do not break service ownership boundaries.

Services interact with shared capabilities through defined interfaces.

---

# Relationship to Other Architecture Documents

This document describes backend service boundaries.

Related architecture documents include:

system_architecture.md  
ai_architecture.md  
mobile_app_architecture.md  
infrastructure_architecture.md

All authoritative definitions remain in the canonical specification layer.

---

# Summary

The WearHouse service architecture follows these principles:

- domain-oriented service design
- strict data ownership
- no cross-service database access
- backend orchestration of AI workflows
- canonical specifications as the source of truth

These principles ensure reliable and safe AI-assisted development.