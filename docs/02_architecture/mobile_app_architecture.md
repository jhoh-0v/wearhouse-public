# Mobile Application Architecture

## Purpose

This document describes the architecture of the WearHouse mobile application.

It explains the responsibilities of the mobile client, how it interacts with backend services, and how application state is managed.

This document is **explanatory** and does not define authoritative specifications.

Authoritative definitions are located in:

- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md

If conflicts occur, canonical specifications always take precedence.

---

# Mobile Application Overview

The mobile application provides the primary user interface for the WearHouse platform.

The mobile client is responsible for:

- rendering user interfaces
- capturing user input
- displaying clothing collections and outfits
- displaying AI-generated recommendations
- sending API requests to backend services

The mobile application **does not implement core business logic**.

All business rules are implemented on the backend.

---

# Mobile Architecture Layers

The mobile application is organized into several logical layers.

## Presentation Layer

The presentation layer contains user interface components.

Responsibilities include:

- rendering screens
- handling user interactions
- presenting clothing items and outfits
- displaying recommendations and try-on results

UI components should remain independent from backend communication logic.

---

## Application Logic Layer

This layer manages application state and coordinates interactions between UI components and backend APIs.

Responsibilities include:

- managing client-side state
- coordinating API calls
- handling loading and error states
- transforming API responses into UI-ready data

Client-side logic must remain lightweight.

Complex domain logic must remain on the backend.

---

## Network Layer

The network layer handles communication with backend services.

Responsibilities include:

- sending HTTP requests
- handling authentication tokens
- parsing API responses
- handling network errors

All network communication must follow the API definitions in:

docs/canonical/api_contract.md

---

# Backend Communication Rules

The mobile application communicates only with backend APIs.

The mobile client must never:

- access databases directly
- access AI services directly
- implement backend business logic

All requests must go through backend services.

---

# Data Model Usage

The mobile application uses data structures defined by backend API responses.

The mobile application must not define independent domain schemas.

All domain entities are defined in:

docs/canonical/canonical_data_schema.md

Examples include:

- User
- ClothingItem
- Outfit
- Recommendation
- Post
- MarketplaceItem
- MediaAsset

The mobile client may create UI-specific view models derived from API responses.

However, the canonical domain models must remain defined only in backend specifications.

---

# Local State Management

The mobile application may store temporary local state.

Examples include:

- UI state
- cached API responses
- session information

However, the backend remains the **authoritative source of truth** for all persistent data.

Local cached data must not be treated as authoritative.

---

# Media Handling

Images captured by the mobile application are uploaded to backend services.

Examples include:

- clothing photos
- user profile images
- marketplace images

The mobile application must not directly store media in backend storage systems.

Media storage is managed by backend services.

---

# AI Feature Interaction

AI features are accessed indirectly through backend APIs.

Examples include:

- clothing analysis
- outfit recommendations
- virtual try-on

The mobile client sends requests to backend services.

Backend services invoke AI systems and return results.

The mobile application must not interact with AI services directly.

---

# Error Handling

The mobile client must handle errors returned by backend APIs.

Common error cases include:

- authentication errors
- network failures
- validation errors
- service unavailability

Error formats are defined in:

docs/canonical/api_contract.md

---

# Security Considerations

The mobile application must protect user authentication credentials.

Responsibilities include:

- secure token storage
- preventing unauthorized API access
- ensuring secure communication with backend services

Sensitive operations must always be validated on the backend.

---

# Relationship to Other Architecture Documents

This document describes the mobile client architecture.

Related architecture documents include:

system_architecture.md  
service_architecture.md  
ai_architecture.md  
infrastructure_architecture.md

These documents describe backend, AI, and infrastructure components.

---

# Summary

The WearHouse mobile architecture follows these principles:

- the mobile client is responsible for user interaction
- backend services implement all business logic
- canonical specifications define all domain models
- the backend is the authoritative source of data
- AI services are accessed only through backend APIs

These rules ensure consistent and safe client behavior.