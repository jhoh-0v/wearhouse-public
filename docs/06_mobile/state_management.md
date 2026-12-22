# State Management

## Purpose

This document describes how the WearHouse mobile application manages client-side state.

It explains how UI state, network data, and user interaction state are handled within the mobile client.

This document is **explanatory** and does not define authoritative schemas, entities, or backend workflows.

Authoritative system definitions are located in:

- docs/canonical/api_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/service_spec.md

If conflicts occur, canonical specifications always take precedence.

---

# State Management Principles

Mobile state management follows several core principles.

- backend services remain the source of truth for domain data
- the mobile client may cache or temporarily store backend responses
- local client state must not redefine canonical entities
- mobile state must remain synchronized with backend responses

The mobile client should avoid implementing domain logic that belongs in backend services.

---

# Categories of State

The mobile application manages several types of state.

These categories separate UI concerns from backend-driven data.

---

# UI State

UI state represents temporary interface conditions.

Examples include:

- loading indicators
- form input state
- selected clothing items during outfit creation
- navigation state
- modal visibility
- confirmation dialog visibility and selected outcome

UI state exists only during screen interaction and is not persisted.

Confirmation dialog state is presentation-only. A dialog may temporarily block the next UI action until the user chooses an outcome, but it must not create domain state or bypass backend validation. When a dialog is dismissed through Android hardware back, modal request-close, or a safe cancel action, the protected operation must not run. When a confirming action is selected, the mobile client may then call the already documented backend API for that operation.

---

# Network Response State

Network state represents data returned from backend APIs.

Examples include:

- clothing item lists
- outfit lists
- recommendation results
- community feed posts
- marketplace listings

This state originates from backend services and must follow canonical API contracts.

The mobile client may cache these responses temporarily for display.

---

# Session State

Session state represents the authenticated user session.

Examples include:

- authentication tokens
- current user identity
- login status

Authentication behavior must follow:

docs/canonical/api_contract.md

The mobile client must not redefine authentication structures.

---

# Form State

Form state represents user input before submission.

Examples include:

- clothing item creation forms
- outfit creation forms
- post creation forms
- marketplace listing forms
- profile update forms

Form data is validated by backend services after submission.

The mobile client may perform basic UI validation but must not enforce domain rules.

---

# Cached Data State

The mobile client may temporarily cache certain API responses to improve performance.

Examples include:

- previously loaded clothing items
- previously loaded outfits
- recommendation results
- community feed pages

Cached data must be refreshed when backend updates occur.

The backend remains the authoritative data source.

For primary browsing surfaces, the mobile client may use an in-memory stale-while-revalidate strategy for authenticated `GET` API responses.

This cache may:

- reuse a fresh response while navigating between screens
- return a recently resolved response immediately while a background refresh updates it
- deduplicate concurrent requests for the same authenticated path
- prefetch the first page of likely next screens after authentication

This cache must:

- be scoped by authenticated access token or anonymous context
- be cleared after mutating API requests or upload requests
- be cleared when the authenticated session is cleared
- remain runtime-only unless a separate persistence specification is added
- never become the authoritative source for canonical domain data

Screens should keep already loaded backend response state visible during background refresh.
Full-screen or full-list skeleton placeholders should be reserved for initial loading when no usable cached or in-memory data is available.
When a cached response is displayed and a refresh fails, screens may keep the last successful response visible while showing the canonical API error message.

---

# Domain Data Representation

The mobile application may represent canonical entities for UI display.

Examples include:

User  
ClothingItem  
Outfit  
Recommendation  
RecommendationFeedback  
Post  
MarketplaceItem  
ChatRoom
Message
MediaAsset  

These entities are defined only in:

docs/canonical/canonical_data_schema.md

Mobile UI models may adapt canonical data for presentation purposes.

However, mobile code must not redefine canonical entity structures.

---

# Recommendation State

Recommendation data displayed in the mobile app originates from backend services.

The mobile client may store recommendation results temporarily for UI rendering.

Recommendation generation and validation follow:

docs/04_ai/recommendation_contract.md

The mobile client must not generate recommendation logic locally.
The mobile client may keep an onboarding preferred-style selection as local request state.
That local value may only be sent through the existing `preferred_style` field when requesting recommendations.
It must not be treated as a canonical profile field or submitted through User APIs.

---

# Media Upload State

During media upload operations the mobile client may manage temporary upload state.

Examples include:

- upload progress indicators
- selected image previews
- upload retry state

Media files are uploaded through backend APIs.

The mobile client does not manage media storage directly.

Media ownership and storage rules follow canonical MediaAsset definitions.

---

# Error State

The mobile client must handle API error responses.

Examples include:

- failed login
- failed media upload
- failed recommendation request
- network connectivity issues

Error responses must follow:

docs/canonical/api_contract.md

The mobile client must not define alternative error response formats.

---

# Synchronization with Backend

Client state must remain synchronized with backend data.

Typical synchronization actions include:

- refreshing lists after updates
- invalidating stale cached data
- refreshing cached data in the background while keeping existing screen content visible
- reloading data after failed operations
- updating UI after successful API responses

Backend services remain the authoritative source of truth.

---

# Scope Boundaries

Client-side state management must not introduce new domain concepts.

The mobile client must not create:

- new entities outside canonical specifications
- new backend services
- alternative API structures
- local business logic that replaces backend validation

These rules are especially important for AI-assisted development.

---

# Relationship to Other Mobile Documents

This document describes state management behavior.

Related mobile documents include:

- app_architecture.md
- navigation_structure.md
- screen_spec.md
- ui_component_guidelines.md

These documents describe other aspects of the mobile application.

---

# Summary

The WearHouse mobile application manages temporary client-side state for UI interaction and API responses.

Key principles include:

- backend services remain the source of truth
- mobile state may cache backend responses
- canonical entities must not be redefined
- recommendation logic must remain backend-driven

These rules ensure consistent and safe mobile application behavior.
