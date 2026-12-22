# Backend Architecture

## Purpose

This document describes the backend architecture of the WearHouse platform.

It explains how backend services are organized and how they coordinate system operations.

This document is **explanatory** and does not define authoritative specifications.

Authoritative definitions are located in:

- docs/canonical/service_spec.md
- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md

If conflicts occur, canonical specifications always take precedence.

---

# Backend Overview

Backend services coordinate the core operations of the WearHouse platform.

Responsibilities include:

- handling API requests
- executing business logic
- orchestrating AI services
- validating system data
- managing persistent storage

The backend acts as the central coordination layer between:

- mobile applications
- AI services
- persistent storage systems

---

# Layered Backend Structure

The backend is organized into several logical layers.

## API Layer

The API layer handles incoming client requests.

Responsibilities include:

- request routing
- request validation
- authentication verification
- response formatting

API definitions are authoritative in:

docs/canonical/api_contract.md

---

## Application Service Layer

The application service layer contains domain-specific services.

Each service implements business logic for a specific domain.

Core service domains include:

- User
- Closet
- Outfit
- Recommendation
- Community
- Marketplace
- Chat
- Media

Authentication flows may be implemented through an internal Auth module, but canonical service ownership remains with User Service unless the canonical service specification is updated first.

Service definitions are authoritative in:

docs/canonical/service_spec.md

---

## Domain Logic Layer

The domain logic layer implements business rules and domain workflows.

Responsibilities include:

- validating entity ownership
- enforcing domain constraints
- coordinating entity relationships
- managing domain state transitions

Domain entities are defined in:

docs/canonical/canonical_data_schema.md

Backend services must follow canonical entity definitions.

---

## Persistence Layer

The persistence layer manages interactions with storage systems.

Responsibilities include:

- reading and writing relational data
- managing MediaAsset references
- ensuring data consistency
- maintaining entity relationships

Database schema definitions are authoritative only in canonical specifications.

---

# Backend Service Responsibilities

Backend services implement domain-specific functionality.

Examples include:

Closet service managing ClothingItem entities.

Outfit service managing Outfit entities.

Recommendation service generating outfit suggestions.

Community service managing Post entities.

Marketplace service managing MarketplaceItem entities.

Media service managing MediaAsset entities.

Each service owns the data and logic for its domain.

---

# Service Communication Rules

Services communicate through defined application interfaces.

Allowed interaction pattern:

A service may request data or operations from another service through defined service interfaces.

Forbidden interaction pattern:

A service must not directly read or write another service's database tables.

This rule enforces strict data ownership boundaries.

---

# AI Service Orchestration

Backend services coordinate interactions with AI systems.

Examples include:

Closet service invoking clothing analysis AI.

Recommendation service invoking recommendation AI.

Backend responsibilities include:

- preparing structured AI input
- validating AI output
- transforming AI results into canonical entities

AI services must never modify application databases directly.

---

# Recommendation Processing

The recommendation service orchestrates the recommendation pipeline.

Typical process:

1. Retrieve the user's ClothingItem collection.

2. Construct structured input for the recommendation system.

3. Send the request to the recommendation AI service.

4. Receive candidate outfit suggestions.

5. Validate results before use.

Validation includes:

- ensuring referenced clothing items exist
- ensuring items belong to the requesting user
- rejecting unknown entities

6. Transform validated results into canonical Recommendation entities.

Recommendation data structures must follow canonical definitions.

---

# Data Validation Responsibilities

Backend services are responsible for validating all system data.

Validation includes:

- schema validation
- entity reference validation
- ownership verification
- AI output validation

Invalid data must be rejected before persistence.

---

# Storage Coordination

Backend services coordinate interactions with storage systems.

Responsibilities include:

- storing relational entities
- managing MediaAsset records
- linking media files to domain entities
- maintaining consistency between object storage and relational records

Mobile clients and AI services do not access storage directly.

---

# Security Enforcement

Backend services enforce system security policies.

Responsibilities include:

- validating authentication tokens
- enforcing access control rules
- protecting user data
- preventing unauthorized operations

Security architecture details are described in:

docs/03_backend/security_architecture.md

---

# Relationship to Other Architecture Documents

This document describes backend architecture.

Related documents include:

system_architecture.md  
service_architecture.md  
ai_architecture.md  
mobile_app_architecture.md  
infrastructure_architecture.md

These documents describe other system layers.

---

# Summary

The WearHouse backend architecture follows these principles:

- backend services coordinate all system operations
- canonical specifications define data structures and APIs
- each service owns its domain data
- services must not directly access other service databases
- AI systems operate as external processing components

These principles ensure consistent and safe backend development.
