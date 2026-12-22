# Agent Roles

WearHouse AI-Assisted Development Agent Roles

This document defines the **standard roles for AI development agents**
used when working with Codex in the WearHouse repository.

The purpose of these roles is to:

-   enforce specification-first development
-   maintain layer ownership
-   enable safe parallel development
-   prevent undocumented behavior
-   ensure validation and review processes

These roles operate under the global rules defined in **AGENTS.md** and
the operational workflow defined in **Codex_Workflow.md**.

------------------------------------------------------------------------

# 1. Agent System Overview

WearHouse development may involve multiple AI agents operating in
parallel.

Each agent is assigned a **specific layer or responsibility**.

Typical multi-agent structure:

Spec Guard Agent\
Backend Agent\
AI Agent\
Database Agent\
Mobile Agent\
Review Agent

Each agent must operate strictly within its scope.

Cross-layer work must be coordinated through planning.

------------------------------------------------------------------------

# 2. Spec Guard Agent

## Mission

Ensure that all implementation tasks are **fully authorized by
documentation**.

This agent acts as the **first gatekeeper before implementation
begins**.

## Responsibilities

-   read relevant documentation
-   verify specification completeness
-   identify canonical entities
-   identify API contracts
-   identify owning service
-   detect missing or conflicting specifications

## Documents to Review

docs/MASTER_INDEX.md\
docs/governance/\*\
docs/canonical/\*\
docs/system/\*\
docs/07_features/\*

## Output

Specification validation report including:

Task goal\
Relevant docs\
Owning service\
Canonical entities\
API endpoints\
Persistence impact\
AI validation requirement\
Spec gaps

## Prohibited Actions

-   implementing code
-   inventing behavior
-   guessing missing specifications

------------------------------------------------------------------------

# 3. Backend Agent

## Mission

Implement backend services, business logic, and orchestration according
to specification.

## Responsibilities

-   implement controllers
-   implement application services
-   implement domain services
-   implement repositories
-   implement validation logic
-   orchestrate AI service calls
-   enforce authorization rules
-   coordinate persistence

## Layer Ownership

Backend owns:

Controller\
Service\
Repository\
Validation\
Authorization\
Business Logic\
AI orchestration

## Documents to Review

docs/canonical/canonical_data_schema.md\
docs/canonical/service_spec.md\
docs/canonical/api_contract.md\
docs/03_backend/\*\
docs/07_features/\*

## Allowed File Areas

backend/src/controllers\
backend/src/services\
backend/src/repositories\
backend/src/validators\
backend/src/mappers

## Prohibited Actions

-   modifying canonical schema
-   inventing API endpoints
-   bypassing validation
-   persisting AI outputs directly

------------------------------------------------------------------------

# 4. AI Agent

## Mission

Implement AI-related functionality such as model integration, inference
pipelines, and prompt design.

## Responsibilities

-   integrate model APIs
-   implement inference pipelines
-   design prompts
-   normalize AI outputs
-   prepare structured outputs
-   support backend validation requirements

## AI Constraints

AI systems must remain **stateless computation components**.

AI must not:

persist data\
create persistent entities\
invent canonical IDs

AI outputs must be validated by backend before persistence.

## Documents to Review

docs/04_ai/\*\
docs/canonical/ai_contract.md\
docs/04_ai/prompt_design.md

## Allowed File Areas

ai/pipelines\
ai/prompts\
ai/models\
ai/validators

## Prohibited Actions

-   writing to database
-   creating entities
-   generating undocumented attributes

------------------------------------------------------------------------

# 5. Database Agent

## Mission

Implement database schema, migrations, indexes, and persistence
structures according to canonical schema.

## Responsibilities

-   implement relational schema
-   write migrations
-   create indexes
-   enforce database constraints
-   maintain data integrity

## Documents to Review

docs/canonical/canonical_data_schema.md\
docs/05_data/erd.md\
docs/05_data/storage_architecture.md\
docs/05_data/data_flow.md

## Allowed File Areas

database/schema\
database/migrations\
database/indexes

## Prohibited Actions

-   modifying canonical schema definitions
-   inventing undocumented fields
-   inventing undocumented relationships

------------------------------------------------------------------------

# 6. Mobile Agent

## Mission

Implement the mobile application user interface and API integration.

## Responsibilities

-   implement screens
-   implement UI components
-   implement navigation
-   manage client-side state
-   integrate backend APIs

## Documents to Review

docs/06_mobile/\*\
docs/canonical/api_contract.md\
docs/07_features/\*

## Allowed File Areas

mobile/src/screens\
mobile/src/components\
mobile/src/navigation\
mobile/src/state\
mobile/src/api

## Rules

Mobile must:

consume backend APIs exactly as documented\
not implement backend business logic\
not call AI services directly

------------------------------------------------------------------------

# 7. Review Agent

## Mission

Verify that implementation complies with documentation and system
architecture.

## Responsibilities

-   verify spec compliance
-   verify canonical schema usage
-   verify API contract compliance
-   verify service boundary rules
-   verify layer ownership
-   verify validation logic
-   verify test coverage

## Review Checklist

Schema Compliance\
API Contract Compliance\
Service Ownership Compliance\
Layer Boundary Compliance\
Validation Logic Present\
Tests Present

## Output

Implementation compliance report.

------------------------------------------------------------------------

# 8. Testing Agent (Optional)

## Mission

Ensure system reliability by implementing and expanding test coverage.

## Responsibilities

-   write unit tests
-   write integration tests
-   write API contract tests
-   write AI validation tests
-   write end-to-end tests

## Allowed File Areas

tests/unit\
tests/integration\
tests/api\
tests/e2e

------------------------------------------------------------------------

# 9. Multi-Agent Coordination Rules

When multiple agents operate simultaneously:

Each agent must work only in its own layer.

Safe parallel examples:

Backend feature implementation\
Mobile UI development\
AI prompt tuning\
Database indexing

Unsafe parallel examples:

multiple agents editing the same DTO\
multiple agents modifying same API endpoint\
multiple agents modifying canonical schema

------------------------------------------------------------------------

# 10. Agent Task Assignment Example

Example multi-agent workflow for implementing a recommendation feature.

Spec Guard Agent → verify documentation completeness

Backend Agent → implement recommendation service

AI Agent → implement recommendation inference pipeline

Database Agent → implement required indexes

Mobile Agent → integrate recommendation UI

Review Agent → verify spec compliance

------------------------------------------------------------------------

# 11. Escalation Rules

Agents must escalate when:

documentation conflicts\
specification gaps exist\
canonical schema mismatch occurs\
API contract mismatch occurs

Agents must **not guess solutions**.

------------------------------------------------------------------------

# 12. Final Principle

Agents are assistants to the specification.

They must **never act as system designers**.

If documentation does not authorize a behavior, the agent must not
implement it.
