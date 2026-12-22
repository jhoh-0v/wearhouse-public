# Codex Project Context

WearHouse Repository Context for AI Development Agents

This document provides **global project context** for AI agents (such as
Codex) operating in the WearHouse repository.

While `AGENTS.md` defines **rules**, and other development docs define
**workflows**, this document explains:

-   repository structure
-   architecture overview
-   service boundaries
-   AI pipeline structure
-   data flow
-   build and development environment

Agents should read this document **before exploring the repository**.

------------------------------------------------------------------------

# 1. Project Overview

WearHouse is an AI-assisted fashion platform that supports:

-   clothing management
-   outfit creation
-   AI-based clothing analysis
-   AI recommendation system
-   virtual try-on
-   community interaction
-   marketplace features
-   messaging

The system uses a **specification-first architecture**.

All behavior must follow documentation stored in the `docs/` directory.

------------------------------------------------------------------------

# 2. System Architecture Overview

The system is composed of the following layers:

Mobile Client\
Backend Services\
AI Services\
Database Layer\
Infrastructure Layer

High-level architecture:

Mobile App\
→ Backend API\
→ AI Services\
→ Persistence Layer

Backend services orchestrate all operations.

AI services never persist data directly.

------------------------------------------------------------------------

# 3. Repository Structure

Expected repository layout:

docs/ backend/ mobile/ ai/ database/ infrastructure/ scripts/

Descriptions:

docs/\
Authoritative system documentation.

backend/\
Backend services implementing APIs and business logic.

mobile/\
Mobile application UI and client state.

ai/\
AI pipelines, prompts, model integrations.

database/\
Schema implementation, migrations, indexes.

infrastructure/\
Deployment, environment configuration, monitoring.

scripts/\
Utility scripts for development and automation.

------------------------------------------------------------------------

# 4. Backend Architecture

Backend follows a **layered architecture**.

Controller\
→ Service\
→ Repository\
→ Database

Responsibilities:

Controllers\
Handle HTTP requests and responses.

Services\
Contain business logic and orchestration.

Repositories\
Manage persistence access.

Validators\
Enforce schema and business constraints.

Backend also orchestrates AI inference pipelines.

------------------------------------------------------------------------

# 5. AI System Architecture

AI services are **stateless computation components**.

AI responsibilities:

-   clothing analysis
-   recommendation generation
-   virtual try-on processing

AI outputs must always be validated by backend before persistence.

Typical pipeline:

Backend request\
→ AI pipeline execution\
→ structured output generation\
→ backend validation\
→ persistence decision

AI must never generate persistent entities or IDs.

------------------------------------------------------------------------

# 6. Data Architecture

The system uses a **canonical schema** defined in:

docs/canonical/canonical_data_schema.md

This schema defines:

-   entity names
-   fields
-   types
-   relationships
-   enums

Database implementation must exactly match canonical schema.

No undocumented fields or relationships may be introduced.

------------------------------------------------------------------------

# 7. Service Ownership

Each service owns specific entities.

Example ownership:

User Service → User\
Closet Service → ClothingItem\
Outfit Service → Outfit\
Recommendation Service → Recommendation, RecommendationFeedback\
Community Service → Post, Comment\
Marketplace Service → MarketplaceItem\
Media Service → MediaAsset\
Chat Service → ChatRoom, Message

Services must not modify entities owned by other services.

------------------------------------------------------------------------

# 8. API Architecture

All API endpoints must follow:

docs/canonical/api_contract.md

Rules:

-   request schemas must match documentation
-   response schemas must match documentation
-   error codes must match canonical definitions

API responses must use:

UUID strings for IDs\
ISO8601 UTC timestamps

------------------------------------------------------------------------

# 9. Mobile Architecture

Mobile applications:

-   consume backend APIs
-   render UI
-   manage navigation
-   manage client-side state

Mobile must not:

implement backend business logic\
call AI services directly

------------------------------------------------------------------------

# 10. AI Pipeline Context

Key AI pipelines include:

Clothing Analysis Pipeline\
Recommendation Pipeline\
Virtual Try-On Pipeline

Each pipeline includes:

input preparation\
model inference\
output normalization\
schema validation

Backend must validate AI outputs before use.

------------------------------------------------------------------------

# 11. Data Flow Example

Example: clothing analysis workflow

User uploads clothing image\
→ backend receives request\
→ backend sends image to AI analysis pipeline\
→ AI generates structured clothing attributes\
→ backend validates attributes\
→ backend stores validated ClothingItem

------------------------------------------------------------------------

# 12. Development Environment

Typical development workflow:

read documentation\
plan implementation\
write code\
run tests\
validate spec compliance

Agents must use existing build and test tooling.

Do not invent new build commands or tools.

------------------------------------------------------------------------

# 13. Testing Strategy

Testing requirements include:

unit tests\
integration tests\
API contract tests\
AI validation tests\
end-to-end tests

Testing strategy is defined in:

docs/09_development/testing_strategy.md

------------------------------------------------------------------------

# 14. Safety Principles

AI agents must always follow these safety rules:

documentation-first development\
canonical schema enforcement\
API contract compliance\
backend validation of AI outputs\
layer ownership boundaries

Agents must never guess undocumented behavior.

------------------------------------------------------------------------

# 15. Quick Orientation for Agents

Before modifying code:

1.  Read AGENTS.md
2.  Read this document
3.  Read MASTER_INDEX.md
4.  Identify relevant feature docs
5.  Identify canonical schema definitions
6.  Confirm API contracts
7.  Confirm service ownership

Only then proceed with planning and implementation.

------------------------------------------------------------------------

# 16. Final Principle

Documentation defines the system.

Code must implement the documentation.

If documentation does not authorize a behavior, the agent must not
implement it.
