# Codex Skills

WearHouse AI Development Skills Library

This document defines **reusable operational skills** for Codex agents
working in the WearHouse repository.

Skills are **repeatable workflows** that Codex can execute consistently
when performing development tasks.

They ensure:

-   specification-first development
-   canonical schema compliance
-   API contract compliance
-   safe layer ownership
-   predictable validation

These skills operate under:

-   AGENTS.md
-   Codex_Workflow.md
-   Codex_Task_Templates.md

Agents must **always respect AGENTS.md rules** when executing any skill.

------------------------------------------------------------------------

# 1. What is a Codex Skill

A skill is a **repeatable development workflow** that can be applied
across many tasks.

Example skills:

spec-check\
backend-feature-implementation\
ai-pipeline-implementation\
database-migration\
test-generation\
code-review\
bug-fix

Skills reduce:

-   hallucinated implementations
-   inconsistent workflows
-   specification violations

------------------------------------------------------------------------

# 2. Skill Execution Format

Every skill should execute in the following sequence:

1.  Read relevant documentation
2.  Confirm specification completeness
3.  Identify system boundaries
4.  Implement scoped change
5.  Run validation
6.  Produce completion report

------------------------------------------------------------------------

# 3. Spec Check Skill

Purpose: Verify that a requested feature is fully specified.

Steps:

1.  Read docs/MASTER_INDEX.md
2.  Read governance documents
3.  Read canonical schema
4.  Identify relevant feature docs
5.  Identify owning service
6.  Identify canonical entities
7.  Identify API endpoints
8.  Identify persistence impact
9.  Identify AI validation requirements

Output:

Specification report including:

-   relevant docs
-   entities
-   endpoints
-   spec gaps
-   conflict detection

Implementation must **not begin** if specification gaps exist.

------------------------------------------------------------------------

# 4. Backend Feature Implementation Skill

Purpose: Implement backend functionality according to documentation.

Steps:

1.  Run Spec Check Skill
2.  Identify controller requirements
3.  Implement service logic
4.  Implement repository access
5.  Implement validation logic
6.  Implement API handlers
7.  Add unit tests

Constraints:

-   follow canonical schema
-   follow API contract
-   maintain service boundaries

Validation:

-   unit tests
-   API contract verification

------------------------------------------------------------------------

# 5. AI Pipeline Skill

Purpose: Implement AI inference pipelines.

Steps:

1.  Run Spec Check Skill
2.  Prepare model input format
3.  Execute inference pipeline
4.  Normalize output structure
5.  Produce schema-compatible output
6.  Validate output compatibility with backend

Constraints:

AI must remain stateless.

AI must not:

-   persist data
-   create entities
-   generate canonical IDs

Validation:

-   schema validation
-   backend compatibility validation

------------------------------------------------------------------------

# 6. Database Migration Skill

Purpose: Implement database schema changes aligned with canonical
schema.

Steps:

1.  Run Spec Check Skill
2.  Compare canonical schema with database schema
3.  Write migration
4.  Create indexes if required
5.  Verify relational integrity

Constraints:

-   schema must match canonical schema
-   no undocumented columns
-   no undocumented relationships

Validation:

-   migration test
-   schema verification

------------------------------------------------------------------------

# 7. Mobile Feature Skill

Purpose: Implement mobile UI features.

Steps:

1.  Run Spec Check Skill
2.  Identify relevant screens
3.  Implement UI components
4.  Connect backend API
5.  Implement state management
6.  Add UI tests

Constraints:

Mobile must not:

-   implement backend logic
-   call AI services directly

Validation:

-   UI tests
-   API response validation

------------------------------------------------------------------------

# 8. Bug Fix Skill

Purpose: Fix bugs safely without introducing new behavior.

Steps:

1.  Identify root cause
2.  Confirm intended behavior from documentation
3.  Implement minimal fix
4.  Add regression test
5.  Validate system behavior

Constraints:

-   no feature changes
-   no schema changes

------------------------------------------------------------------------

# 9. Refactor Skill

Purpose: Improve code quality without changing behavior.

Steps:

1.  Identify refactor targets
2.  Simplify code structure
3.  Remove duplication
4.  Improve readability
5.  Maintain behavior
6.  run existing tests

Constraints:

-   no schema changes
-   no API changes

------------------------------------------------------------------------

# 10. Test Generation Skill

Purpose: Improve system reliability.

Steps:

1.  Identify untested modules
2.  generate unit tests
3.  generate integration tests if necessary
4.  verify API contract tests

Validation:

tests must pass.

------------------------------------------------------------------------

# 11. Code Review Skill

Purpose: Verify implementation compliance.

Checklist:

-   canonical schema respected
-   API contract respected
-   service boundaries respected
-   validation logic exists
-   tests exist
-   no undocumented behavior

Output:

Code review report.

------------------------------------------------------------------------

# 12. Architecture Analysis Skill

Purpose: Understand system architecture before major changes.

Steps:

1.  read Codex_Project_Context.md
2.  read system docs
3.  identify services
4.  identify dependencies
5.  identify data flow

Output:

Architecture summary.

------------------------------------------------------------------------

# 13. Safety Audit Skill

Purpose: Detect violations of AGENTS.md rules.

Checks:

-   undocumented endpoints
-   undocumented fields
-   schema drift
-   service boundary violations
-   missing validation

Output:

Safety audit report.

------------------------------------------------------------------------

# 14. Skill Composition

Complex tasks may combine multiple skills.

Example workflow:

spec-check → backend-feature → ai-pipeline → database-migration →
mobile-feature → code-review → test-generation

------------------------------------------------------------------------

# 15. Final Principle

Skills are operational tools.

They must always follow:

documentation\
canonical schema\
API contracts\
layer ownership

If a skill execution would violate documentation, the agent must stop
and report the issue.
