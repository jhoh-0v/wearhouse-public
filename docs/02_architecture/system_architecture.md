# System Architecture

## Purpose

This document describes the high-level system architecture of the WearHouse platform.

It explains the major system layers and their responsibilities.

This document is **explanatory** and does not define authoritative specifications.

Authoritative specifications are defined in the canonical layer:

- docs/canonical/canonical_data_schema.md
- docs/canonical/api_contract.md
- docs/canonical/service_spec.md
- docs/canonical/entity_index.md

If any conflict occurs, canonical documents always take precedence.

---

# System Overview

WearHouse is an AI-assisted fashion platform that allows users to:

- manage personal clothing items
- generate outfits
- receive AI-powered recommendations
- share fashion content
- interact with a community
- buy and sell clothing items
- preview outfits with virtual try-on

The system is organized into several logical layers.

---

# High-Level Architecture

The system consists of the following layers:

1. Mobile Application  
2. Backend Services  
3. AI Services  
4. Data Storage

Each layer has clearly defined responsibilities.

---

# Architecture Layers

## Mobile Application Layer

The mobile application provides the user interface.

Responsibilities include:

- displaying clothing items and outfits
- capturing clothing images
- requesting recommendations
- rendering virtual try-on results
- managing session state

The mobile application **must not access databases or AI models directly**.

All communication occurs through backend APIs defined in:

docs/canonical/api_contract.md

---

## Backend Service Layer

Backend services coordinate the core business logic.

Responsibilities include:

- authentication
- user management
- clothing item management
- outfit management
- community features
- marketplace features
- media management
- AI orchestration

Service definitions are located in:

docs/canonical/service_spec.md

Each service owns its domain logic and data.

Direct cross-service database access is not allowed.

---

## AI Service Layer

AI services perform machine learning tasks used by the platform.

Examples include:

- clothing attribute extraction
- outfit recommendation generation
- virtual try-on image synthesis

AI services operate as stateless processing components.

They receive input from backend services and return structured results.

AI services must not write directly to system databases.

Backend services validate AI outputs before persistence.

---

## Data Storage Layer

The system stores persistent application data.

Typical entities include:

- User
- ClothingItem
- Outfit
- Recommendation
- Post
- MarketplaceItem
- MediaAsset
- RecommendationFeedback

Authoritative schema definitions are located in:

docs/canonical/canonical_data_schema.md

---

# Service Boundary Principles

## Service Ownership

Each service owns the data and business logic of its domain.

Examples:

- Closet service owns ClothingItem data
- Outfit service owns Outfit data
- Community service owns Post data

Ownership rules are defined in the canonical service specification.

---

## Data Access Rules

Services must not directly read or write another service's database tables.

Allowed pattern:

Service A → API → Service B

Forbidden pattern:

Service A → Database of Service B

---

## AI Integration Rule

Backend services are responsible for:

- invoking AI services
- validating AI output
- storing validated results

AI services remain stateless and isolated from persistence layers.

---

# Example System Interaction Flow

The following flows illustrate typical system interactions.

These flows are illustrative examples and do not define mandatory implementation logic.

---

## Clothing Upload Flow

1. User uploads clothing image  
2. Mobile app sends image to backend API  
3. Backend stores media asset  
4. Backend invokes clothing analysis AI service  
5. AI returns clothing attributes  
6. Backend validates attributes  
7. ClothingItem entity is created

---

## Outfit Recommendation Flow

1. User requests outfit recommendations  
2. Backend retrieves clothing items  
3. Backend invokes recommendation AI service  
4. AI returns recommended outfits  
5. Backend validates results  
6. Results returned to the mobile application

Recommendation persistence is optional and implementation dependent.

---

## Virtual Try-On Flow

1. User selects outfit  
2. Mobile app sends request  
3. Backend calls virtual try-on AI service  
4. AI generates try-on image  
5. Image returned to the mobile application

Try-on images may optionally be stored as media assets.

---

# Observability

The system should support:

- request logging
- metrics
- error monitoring
- AI pipeline monitoring

Operational details are described in:

docs/08_operations/

---

# Relationship to Other Architecture Documents

This document describes the overall architecture.

Related architecture documents include:

- service_architecture.md
- ai_architecture.md
- mobile_app_architecture.md
- infrastructure_architecture.md

These documents expand on specific subsystems but remain explanatory.

Canonical specifications always take precedence.

---

# Summary

The WearHouse architecture follows these principles:

- layered system design
- strict service ownership
- canonical specifications as the source of truth
- stateless AI services
- backend orchestration of workflows

These principles ensure stable and safe AI-assisted development.