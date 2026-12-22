# Mobile App Architecture

## Purpose

This document describes the architecture of the WearHouse mobile application.

It explains the responsibilities of the mobile client, how it interacts with backend services, and how mobile-layer concerns are separated from backend and AI responsibilities.

This document is **explanatory** and does not define authoritative schemas, APIs, or service ownership.

Authoritative definitions are located in:

- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md

If any conflict occurs, canonical specifications always take precedence.

---

# Mobile App Overview

The WearHouse mobile application is the primary client interface for end users.

The mobile app is responsible for:

- rendering user interfaces
- collecting user input
- displaying user-owned clothing items and outfits
- displaying recommendations returned by backend services
- initiating media upload flows through backend APIs
- managing client-side interaction state

The mobile application does not define business rules, canonical schemas, or backend workflows.

---

# Architectural Principles

The mobile application follows these principles:

- backend services are the authoritative source of persistent data
- the mobile client communicates only through backend APIs
- the mobile client does not access databases directly
- the mobile client does not call AI systems directly
- canonical entities and API contracts must not be redefined in mobile specifications

These principles reduce duplication and prevent client-side schema drift.

---

# Mobile Layer Responsibilities

## Presentation Layer

The presentation layer is responsible for rendering screens and user interface components.

Responsibilities include:

- screen composition
- user interaction handling
- displaying loading and error states
- presenting lists, detail views, and forms

This layer should not contain backend business rules.

---

## Application Layer

The application layer coordinates screen flows and user interactions.

Responsibilities include:

- connecting UI actions to API requests
- coordinating local state changes
- handling navigation triggers
- transforming API responses into UI-ready data

This layer may use view models or client-side UI models, but must not redefine canonical domain entities.

---

## Network Layer

The network layer handles communication with backend APIs.

Responsibilities include:

- sending API requests
- attaching authentication credentials when required
- parsing API responses
- handling API errors
- mapping backend responses into application-layer objects

All API behavior must align with:

- docs/canonical/api_contract.md

---

# Backend Interaction Model

The mobile application interacts only with backend services.

The mobile app may request operations related to:

- authentication
- user profile management
- closet management
- outfit management
- recommendations
- community content
- marketplace listings
- media-related user flows through backend APIs

The mobile app must not:

- access relational databases directly
- access object storage directly as an authoritative system interface
- invoke AI services directly
- define new service boundaries outside canonical service specifications

---

# Canonical Entity Usage

The mobile app may display or submit data associated with canonical entities.

Examples include:

- User
- ClothingItem
- Outfit
- Recommendation
- RecommendationFeedback
- Post
- MarketplaceItem
- ChatRoom
- Message
- MediaAsset

These entities are defined only in:

- docs/canonical/canonical_data_schema.md
- docs/canonical/entity_index.md

The mobile app may derive presentation-specific models for rendering, but canonical field and entity authority always remains in the canonical layer.

---

# Recommendation Features

The mobile application may request and display recommendation results.

Recommendation behavior must align with:

- docs/04_ai/recommendation_contract.md
- docs/canonical/api_contract.md

The mobile app does not generate recommendation logic itself.

The mobile client only:

- sends recommendation requests to backend APIs
- receives validated recommendation results
- renders returned results to the user

Recommendation validation and normalization are backend responsibilities.

---

# Media Handling

The mobile app may capture and submit media such as clothing images or listing images.

Media-related responsibilities include:

- selecting images from the device
- capturing images using device capabilities
- uploading media through backend APIs
- displaying backend-managed media references

The mobile app does not directly define storage structure or media ownership.

Media-related canonical behavior must remain aligned with the Media domain and canonical specifications.

---

# Local State Responsibilities

The mobile app may keep local state for temporary interaction purposes.

Examples include:

- screen state
- form state
- loading state
- cached response data
- authentication session state

Local client state is not the authoritative source of truth for domain data.

Persistent truth remains in backend services and canonical specifications.

---

# Error Handling Responsibility

The mobile app must handle backend errors consistently.

Examples include:

- authentication failure
- invalid request data
- unavailable backend service
- failed recommendation request
- failed media upload request

Error response structures must follow:

- docs/canonical/api_contract.md

The mobile layer must not introduce alternative API error formats.

---

# Scope Boundaries

The mobile application specification must remain aligned with canonical system scope.

The mobile mobile layer must not introduce:

- non-canonical domain entities
- non-canonical services
- undocumented API endpoints
- direct AI workflows outside backend orchestration

This rule is especially important for AI-assisted development.

---

# Relationship to Other Documents

This document provides the high-level mobile application architecture.

Related documents include:

- navigation_structure.md
- screen_spec.md
- state_management.md
- ui_component_guidelines.md

Related cross-section documents include:

- docs/02_architecture/mobile_app_architecture.md
- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md

---

# Summary

The WearHouse mobile application architecture follows these principles:

- the mobile client is a backend-driven application layer
- backend services remain authoritative for persistent data
- canonical specifications define entities, services, and API contracts
- the mobile app may render and submit canonical data but must not redefine it
- recommendation and media workflows must remain backend-orchestrated

These principles support stable and safe AI-assisted mobile development.