# Codex Prompt Library

WearHouse AI‑Assisted Development Prompt Library

This document provides **ready‑to‑use prompt templates** for interacting
with Codex while developing the WearHouse system.

These prompts are designed to: - enforce specification‑first
development - reduce hallucinated implementations - ensure canonical
schema and API contract compliance - maintain layer ownership - produce
consistent task execution

All prompts assume that **AGENTS.md rules are enforced**.

------------------------------------------------------------------------

# 1. General Prompt Structure

All prompts should follow this structure:

Task\
Relevant Documentation\
Scope\
Requirements\
Constraints\
Validation

Example structure:

Task: Implement backend service for clothing analysis validation.

Relevant Docs: docs/04_ai/clothing_analysis.md\
docs/canonical/canonical_data_schema.md\
docs/canonical/service_spec.md

Scope: backend/src/modules/clothing_analysis

Requirements: validate AI output schema map attributes to ClothingItem
fields

Constraints: do not modify canonical schema do not invent API fields

Validation: unit tests schema validation

------------------------------------------------------------------------

# 2. Specification Check Prompt

Purpose: Verify that a feature is fully specified before implementation.

Prompt:

Analyze the specification for the following feature.

Follow: AGENTS.md\
docs/MASTER_INDEX.md\
docs/governance/\*\
docs/canonical/\*

Tasks: - identify relevant documentation - identify owning service -
identify canonical entities - identify API endpoints - detect missing
specification - report spec conflicts

Do not implement code.

Output: specification completeness report.

------------------------------------------------------------------------

# 3. Backend Feature Implementation Prompt

Purpose: Implement backend functionality safely.

Prompt:

Implement the backend feature described in the documentation.

Follow: AGENTS.md\
docs/canonical/canonical_data_schema.md\
docs/canonical/service_spec.md\
docs/canonical/api_contract.md\
docs/03_backend/\*

Scope: backend/src/

Requirements: implement controller implement service implement
repository implement validation logic

Constraints: do not invent endpoints do not invent entity fields do not
change canonical schema

Validation: unit tests API contract compliance

------------------------------------------------------------------------

# 4. AI Pipeline Implementation Prompt

Purpose: Create AI pipelines safely.

Prompt:

Implement the AI inference pipeline for the specified feature.

Follow: AGENTS.md\
docs/04_ai/\*\
docs/canonical/ai_contract.md

Scope: ai/

Requirements: prepare model input execute inference normalize outputs
produce structured schema output

Constraints: AI must remain stateless AI must not persist data AI must
reference canonical IDs

Validation: AI output schema validation backend validation compatibility

------------------------------------------------------------------------

# 5. Database Implementation Prompt

Purpose: Create database migrations and schema safely.

Prompt:

Implement database schema changes required by the specification.

Follow: AGENTS.md\
docs/canonical/canonical_data_schema.md\
docs/05_data/\*

Scope: database/

Requirements: implement migrations implement indexes match canonical
schema exactly

Constraints: do not invent columns do not change canonical schema
definitions

Validation: migration verification schema checks

------------------------------------------------------------------------

# 6. Mobile Feature Implementation Prompt

Purpose: Implement UI features.

Prompt:

Implement the mobile UI feature according to documentation.

Follow: AGENTS.md\
docs/06_mobile/\*\
docs/canonical/api_contract.md

Scope: mobile/src/

Requirements: create screens create UI components integrate API calls

Constraints: mobile must not implement backend logic mobile must not
call AI services directly

Validation: UI tests API response handling validation

------------------------------------------------------------------------

# 7. Bug Fix Prompt

Purpose: Fix defects safely without introducing unintended changes.

Prompt:

Fix the following bug while preserving system behavior.

Follow: AGENTS.md\
relevant feature documentation

Scope: limit changes to affected module

Requirements: identify root cause fix bug add regression test

Constraints: do not introduce new features do not modify canonical
schema

Validation: tests must pass

------------------------------------------------------------------------

# 8. Refactor Prompt

Purpose: Improve code quality without altering behavior.

Prompt:

Refactor the specified module for clarity and maintainability.

Follow: AGENTS.md

Requirements: improve structure reduce duplication maintain existing
behavior

Constraints: no schema changes no API changes

Validation: existing tests must pass

------------------------------------------------------------------------

# 9. Test Generation Prompt

Purpose: Increase test coverage.

Prompt:

Generate tests for the specified module.

Follow: docs/09_development/testing_strategy.md

Requirements: unit tests integration tests if applicable

Constraints: tests must follow repository conventions

------------------------------------------------------------------------

# 10. Code Review Prompt

Purpose: Verify that implementation follows specification.

Prompt:

Review the implementation for specification compliance.

Check: canonical schema usage API contract compliance layer ownership
validation logic test coverage

Output: review report with risks and improvements.

------------------------------------------------------------------------

# 11. Architecture Analysis Prompt

Purpose: Understand system architecture before making major changes.

Prompt:

Analyze the current architecture relevant to the following feature.

Follow: AGENTS.md\
Codex_Project_Context.md\
docs/system/\*

Tasks: identify services identify data flow identify dependencies

Output: architecture summary.

------------------------------------------------------------------------

# 12. Safety Audit Prompt

Purpose: Detect violations of project rules.

Prompt:

Audit the repository for violations of AGENTS.md rules.

Check: undocumented fields undocumented endpoints schema drift service
boundary violations

Output: safety audit report.

------------------------------------------------------------------------

# 13. Final Principle

Prompts must always prioritize:

documentation canonical schema API contracts layer ownership validation

If a prompt requests behavior that violates documentation, the agent
must refuse implementation.
