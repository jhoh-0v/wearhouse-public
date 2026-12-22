# Codex Task Templates

WearHouse AI-Assisted Development Task Templates

This document defines **standardized task templates** for Codex agents
working in the WearHouse repository.

The purpose of these templates is to:

-   enforce specification-first development
-   prevent undocumented behavior
-   keep tasks small and verifiable
-   maintain strict compliance with canonical schema and API contracts
-   support safe parallel agent execution

All tasks must follow the **rules defined in `AGENTS.md`**.

------------------------------------------------------------------------

# 1. General Task Structure

Every task must include the following sections:

Task Goal\
Relevant Documentation\
Owning Service / Layer\
Canonical Entities Involved\
API Endpoints Involved\
Allowed Files to Modify\
Prohibited Files to Modify\
Validation Requirements\
Possible Spec Gaps

------------------------------------------------------------------------

# 2. Spec Check Task Template

Purpose: Verify whether a requested feature is fully specified.

Template:

Task Goal: Verify specification completeness for the requested feature.

Relevant Documentation: docs/MASTER_INDEX.md\
docs/governance/\*\
docs/canonical/\*\
docs/system/\*\
docs/07_features/\*

Tasks: - Identify relevant documentation - Identify owning service -
Identify canonical entities - Identify API endpoints - Verify schema
fields exist - Verify API contracts exist - Identify missing
specification

Output: Specification completeness report.

Do Not: Implement code in this step.

------------------------------------------------------------------------

# 3. Backend Implementation Template

Purpose: Implement backend functionality according to specification.

Task Goal: Implement backend functionality for the specified feature.

Relevant Documentation: docs/canonical/canonical_data_schema.md\
docs/canonical/service_spec.md\
docs/canonical/api_contract.md\
docs/03_backend/\*\
docs/07_features/\*

Owning Layer: Backend

Canonical Entities: List entities used.

API Endpoints: List affected endpoints.

Allowed Files: backend/src/controllers/* backend/src/services/*
backend/src/repositories/* backend/src/validators/*

Prohibited Files: mobile/* ai/* database/migrations (unless explicitly
required)

Validation Requirements: - unit tests - API contract validation - schema
validation

Do Not: invent new fields invent new endpoints change canonical schema

------------------------------------------------------------------------

# 4. AI Implementation Template

Purpose: Implement AI-related pipelines and model integration.

Task Goal: Implement AI inference pipeline for the specified feature.

Relevant Documentation: docs/04_ai/\*\
docs/canonical/ai_contract.md\
docs/04_ai/prompt_design.md

Owning Layer: AI

Allowed Files: ai/pipelines/* ai/prompts/* ai/models/* ai/validators/*

AI Constraints: - AI must remain stateless - AI must not persist data -
AI must reference canonical IDs - AI output must match defined schema

Validation Requirements: - AI output schema validation - backend
validation compatibility

Do Not: generate persistent entities write directly to database

------------------------------------------------------------------------

# 5. Database Task Template

Purpose: Implement database schema work aligned with canonical schema.

Task Goal: Implement database persistence changes.

Relevant Documentation: docs/canonical/canonical_data_schema.md\
docs/05_data/erd.md\
docs/05_data/storage_architecture.md

Owning Layer: Database

Allowed Files: database/schema/* database/migrations/*
database/indexes/\*

Rules: - schema must match canonical schema exactly - no undocumented
columns - no undocumented relationships

Validation Requirements: - migration tests - schema verification

Do Not: modify canonical schema

------------------------------------------------------------------------

# 6. Mobile / Frontend Task Template

Purpose: Implement UI and API integration.

Task Goal: Implement mobile UI or API integration.

Relevant Documentation: docs/06_mobile/\*\
docs/canonical/api_contract.md\
docs/07_features/\*

Owning Layer: Mobile

Allowed Files: mobile/src/screens/* mobile/src/components/*
mobile/src/api/* mobile/src/state/*

Rules: - mobile consumes backend APIs exactly as documented - mobile
must not implement backend logic - mobile must not call AI services
directly

Validation Requirements: - UI tests - API response handling validation

------------------------------------------------------------------------

# 7. Review Task Template

Purpose: Verify that implementation complies with documentation.

Task Goal: Review implementation for spec compliance.

Checklist:

Documentation Compliance: - canonical schema respected - API contract
respected - service boundaries respected

Code Quality: - correct layer ownership - readable code - no
undocumented behavior

Validation: - tests exist - validation logic exists - errors handled
correctly

Output: Implementation compliance report.

------------------------------------------------------------------------

# 8. Refactor Task Template

Purpose: Improve internal code quality without changing behavior.

Task Goal: Refactor existing code while preserving behavior.

Rules: - no schema changes - no API changes - no feature changes

Validation: - tests must still pass - behavior must remain identical

------------------------------------------------------------------------

# 9. Testing Task Template

Purpose: Add missing tests.

Task Goal: Implement tests for specified components.

Test Types:

Unit Tests Integration Tests API Contract Tests AI Validation Tests
End-to-End Tests

Allowed Files: tests/\*

------------------------------------------------------------------------

# 10. Safe Parallel Task Examples

Safe to run simultaneously:

Backend implementation\
Mobile UI work\
AI prompt tuning\
Database indexing

Unsafe parallel tasks:

Multiple tasks modifying same DTO\
Multiple tasks modifying canonical entity\
Multiple tasks modifying same API endpoint

------------------------------------------------------------------------

# 11. Recommended Prompt Example

Example prompt for Codex:

Implement clothing analysis validation.

Follow: AGENTS.md docs/04_ai/clothing_analysis.md
docs/canonical/canonical_data_schema.md

Scope: backend/src/modules/clothing_analysis

Requirements: validate AI output map to ClothingItem entity

Do Not: invent fields modify canonical schema

------------------------------------------------------------------------

# 12. Task Completion Report Format

After finishing a task report:

Summary of changes\
Docs consulted\
Validation executed\
Remaining risks\
Spec gaps

Example:

Summary: Implemented clothing analysis validation.

Docs: docs/04_ai/clothing_analysis.md

Validation: unit tests passed

Risks: AI schema may require extension later.

------------------------------------------------------------------------

# 13. Final Rule

If documentation does not authorize a behavior, the task must not
implement that behavior.

Always prefer:

explicit validation\
documented contracts\
safe failure modes
