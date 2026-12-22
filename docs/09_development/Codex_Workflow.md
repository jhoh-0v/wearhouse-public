# Codex Workflow Guide

WearHouse AI‑Assisted Development Workflow

This document defines the **operational workflow for using Codex as a
development agent** in the WearHouse repository.

The goal is to ensure: - specification‑first development - strict
compliance with canonical schema and API contracts - safe multi‑agent
parallel development - predictable AI‑assisted implementation

This document complements **AGENTS.md**, which defines global repository
rules.

------------------------------------------------------------------------

# 1. Core Development Philosophy

WearHouse uses a **Specification‑First Development Model**.

All work must follow this sequence:

Documentation\
→ Specification\
→ Planning\
→ Implementation\
→ Validation\
→ Review

Agents must **never implement undocumented behavior**.

If any requirement is missing from documentation: - stop
implementation - report missing specification - request documentation
update

------------------------------------------------------------------------

# 2. Codex Operating Modes

Codex should operate in two primary modes.

## Planning Mode

Used when: - starting a new feature - modifying cross‑service behavior -
changing persistence or APIs

Tasks in planning mode: - read relevant documentation - identify
affected services - identify canonical entities - identify API
endpoints - identify validation rules - propose a safe implementation
plan

Planning output must include:

Task goal\
Relevant documentation\
Affected services\
Canonical entities\
API endpoints\
Files to modify\
Validation strategy\
Risk assessment

Implementation must **not begin until the plan is validated**.

------------------------------------------------------------------------

## Implementation Mode

Used once the plan is approved.

Rules: - follow layer ownership - respect repository structure - respect
canonical schema - respect API contract - implement only the scoped task

Implementation should be **small and incremental**.

------------------------------------------------------------------------

# 3. Required Task Startup Workflow

Before starting any task, the agent must execute this sequence:

1.  Read `docs/MASTER_INDEX.md`
2.  Read relevant governance rules
3.  Read canonical documentation
4.  Read system / architecture documentation
5.  Read feature documentation
6.  Identify owning service
7.  Identify canonical entities
8.  Identify API endpoints
9.  Verify the task is fully specified

If any step fails: STOP and report.

------------------------------------------------------------------------

# 4. Safe Task Structure

Every Codex task should follow this structure.

Task goal\
Relevant docs\
Owning service\
Canonical entities\
API endpoints\
Files allowed to change\
Files prohibited from change\
Validation to run\
Potential spec gaps

Example:

Task goal: Implement clothing analysis result validation.

Relevant docs: docs/04_ai/clothing_analysis.md\
docs/canonical/canonical_data_schema.md\
docs/canonical/service_spec.md

Owning service: Closet Service

Canonical entities: ClothingItem

API endpoints: POST /clothing/analyze

Files allowed: backend/src/modules/clothing_analysis/\*

Validation: AI output schema validation Unit tests

------------------------------------------------------------------------

# 5. Task Size Rules

Tasks must remain **small and verifiable**.

Preferred size:

1--5 files modified\
Single service affected\
Single API endpoint affected

Avoid tasks that:

modify many services\
modify both backend and mobile simultaneously\
change schema and API together

Large features must be split into smaller tasks.

------------------------------------------------------------------------

# 6. Parallel Task Execution

Codex supports parallel development safely when tasks modify **separate
areas**.

Safe parallel examples:

Backend feature implementation\
Mobile UI implementation\
Database indexing work\
AI prompt optimization

Unsafe parallel examples:

Multiple tasks editing same DTO\
Multiple tasks editing same entity schema\
Multiple tasks editing same API endpoint

Avoid file conflicts across tasks.

------------------------------------------------------------------------

# 7. Feature Development Workflow

Each feature should follow this sequence.

Step 1 --- Spec Review\
Verify documentation completeness.

Step 2 --- Planning\
Produce implementation plan.

Step 3 --- Backend Implementation\
Implement services, validation, persistence orchestration.

Step 4 --- AI Integration\
Implement inference pipelines and output normalization.

Step 5 --- Database Integration\
Apply migrations or indexes if required.

Step 6 --- Mobile Integration\
Connect UI to backend APIs.

Step 7 --- Validation\
Run tests and verification.

------------------------------------------------------------------------

# 8. Layer‑Specific Workflows

## Backend Tasks

Typical flow:

Controller\
→ Service\
→ Repository\
→ Database

Backend responsibilities: - business logic - AI orchestration -
validation - persistence decisions

Controllers must never access repositories directly.

------------------------------------------------------------------------

## AI Tasks

AI tasks include:

model usage\
prompt design\
inference pipelines\
output normalization

AI must: - remain stateless - reference existing canonical IDs - produce
outputs matching schema

AI must never: persist data\
generate new entities

------------------------------------------------------------------------

## Mobile Tasks

Mobile responsibilities:

UI\
navigation\
state management\
API integration

Mobile must: consume APIs exactly as documented not implement business
logic not call AI services directly

------------------------------------------------------------------------

## Database Tasks

Database responsibilities:

schema implementation\
migrations\
indexes\
constraints

Database changes must exactly match canonical schema.

------------------------------------------------------------------------

# 9. Validation Workflow

Before completing a task, run relevant checks.

Possible validation steps:

Unit tests\
Integration tests\
API tests\
AI validation tests\
Type checks\
Lint checks

If validation tools are unavailable locally: report explicitly.

Never claim validation passed if it was not executed.

------------------------------------------------------------------------

# 10. Spec Compliance Check

Before modifying code, verify:

Entity names exist in canonical schema\
Entity fields match canonical schema\
Service ownership matches service spec\
API matches API contract\
Error codes match canonical definitions

If any mismatch exists: stop implementation.

------------------------------------------------------------------------

# 11. Task Completion Report

After finishing a task, report:

Summary of changes\
Documentation used\
Validation performed\
Remaining risks\
Potential spec gaps

Example:

Summary: Implemented clothing analysis validation service.

Docs used: docs/04_ai/clothing_analysis.md\
docs/canonical/canonical_data_schema.md

Validation: unit tests passed

Risks: AI output schema may require future extension.

------------------------------------------------------------------------

# 12. Multi‑Agent Coordination

If multiple agents are used simultaneously:

Assign agents by layer:

Backend agent\
AI agent\
Database agent\
Mobile agent\
Review agent

Each agent should operate within its own layer.

Cross‑layer changes must be coordinated through planning tasks.

------------------------------------------------------------------------

# 13. Conflict Handling

If conflicts occur:

Identify conflicting documentation\
List files involved\
Apply higher precedence document\
If unsafe, block implementation

Never silently resolve conflicts.

------------------------------------------------------------------------

# 14. Recommended Codex Prompt Pattern

Use structured prompts.

Example:

Implement the clothing analysis validation layer.

Follow: AGENTS.md docs/canonical/canonical_data_schema.md
docs/04_ai/clothing_analysis.md

Scope: backend/src/modules/clothing_analysis

Requirements: validate AI output schema map to ClothingItem fields
reject invalid attributes

Do not: modify canonical schema invent fields

------------------------------------------------------------------------

# 15. Final Safety Principle

If the documentation does not explicitly authorize a behavior, the agent
must not implement it.

Prefer: explicit validation\
documented behavior\
safe failure modes

Avoid: guessing\
implicit assumptions\
speculative implementation
