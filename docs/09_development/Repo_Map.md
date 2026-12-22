# Repository Map

WearHouse Repository Structure Map for AI Development Agents

This document provides a **structural map of the repository** so that AI
agents (such as Codex) can quickly understand where code and
responsibilities are located.

This file complements:

-   AGENTS.md
-   Codex_Project_Context.md
-   Codex_Workflow.md

It focuses specifically on **code locations and architectural
boundaries**.

Agents should read this file when:

-   exploring the repository
-   implementing new features
-   locating modules
-   understanding layer ownership

------------------------------------------------------------------------

# 1. Top-Level Repository Layout

Expected repository structure:

docs/ backend/ ai/ mobile/ database/ infrastructure/ scripts/

Descriptions:

docs/ System documentation and specifications.

backend/ Backend services implementing APIs and business logic.

ai/ AI pipelines, prompts, and model integrations.

mobile/ Mobile application UI and API integration.

database/ Database schema implementation and migrations.

infrastructure/ Deployment configuration and environment setup.

scripts/ Utility scripts for development and automation.

------------------------------------------------------------------------

# 2. Documentation Directory

docs/

Contains the **authoritative system specification**.

Key areas:

docs/canonical/ Defines canonical schema, entities, and API contracts.

docs/system/ Defines system-level architecture.

docs/03_backend/ Backend architecture and service structure.

docs/04_ai/ AI system design and pipelines.

docs/05_data/ Database and storage architecture.

docs/06_mobile/ Mobile app architecture and UI guidelines.

docs/07_features/ Feature-level specifications.

docs/08_operations/ Operational infrastructure.

docs/09_development/ Development rules and conventions.

docs/development/ AI development operational documents.

------------------------------------------------------------------------

# 3. Backend Code Structure

backend/

Typical layout:

backend/src/ backend/src/controllers/ backend/src/services/
backend/src/repositories/ backend/src/validators/ backend/src/mappers/
backend/src/modules/

Descriptions:

controllers/ HTTP request handlers.

services/ Business logic and orchestration.

repositories/ Persistence layer access.

validators/ Input and schema validation.

mappers/ DTO and entity mapping.

modules/ Feature-specific backend modules.

------------------------------------------------------------------------

# 4. AI System Structure

ai/

Typical layout:

ai/pipelines/ ai/prompts/ ai/models/ ai/validators/ ai/utils/

Descriptions:

pipelines/ AI inference pipelines.

prompts/ Prompt templates and design.

models/ Model integration code.

validators/ AI output validation helpers.

utils/ Shared utilities for AI processing.

------------------------------------------------------------------------

# 5. Mobile Application Structure

mobile/

Typical layout:

mobile/src/ mobile/src/screens/ mobile/src/components/
mobile/src/navigation/ mobile/src/state/ mobile/src/api/

Descriptions:

screens/ UI screens.

components/ Reusable UI components.

navigation/ App navigation structure.

state/ Client-side state management.

api/ Backend API integration.

------------------------------------------------------------------------

# 6. Database Structure

database/

Typical layout:

database/schema/ database/migrations/ database/indexes/ database/seeds/

Descriptions:

schema/ Database schema definitions.

migrations/ Database migration scripts.

indexes/ Database index definitions.

seeds/ Development seed data.

------------------------------------------------------------------------

# 7. Infrastructure Structure

infrastructure/

Typical layout:

infrastructure/deployment/ infrastructure/config/
infrastructure/monitoring/ infrastructure/logging/

Descriptions:

deployment/ Deployment configurations.

config/ Environment configuration.

monitoring/ Observability and monitoring.

logging/ Logging configuration.

------------------------------------------------------------------------

# 8. Script Utilities

scripts/

Contains utility scripts such as:

development setup data migration helpers testing automation maintenance
tools

------------------------------------------------------------------------

# 9. Backend Module Mapping

Typical backend modules may include:

auth/ closet/ outfit/ recommendation/ community/ marketplace/ media/
chat/

Each module typically includes:

controllers services repositories validators mappers

------------------------------------------------------------------------

# 10. AI Pipeline Mapping

Major AI pipelines include:

Clothing Analysis Pipeline Recommendation Pipeline Virtual Try-On
Pipeline

Each pipeline includes:

input preparation model inference output normalization schema validation

------------------------------------------------------------------------

# 11. Feature-to-Code Mapping

Example mapping:

Clothing Analysis Feature → backend/src/modules/closet/ →
ai/pipelines/clothing_analysis/

Recommendation Feature → backend/src/modules/recommendation/ →
ai/pipelines/recommendation/

Virtual Try-On Feature → backend/src/modules/virtual_tryon/ →
ai/pipelines/virtual_tryon/

Mobile UI features map to:

mobile/src/screens/

------------------------------------------------------------------------

# 12. Safe Navigation Rules for Agents

When exploring the repository:

1.  Start from docs/
2.  Identify the feature specification
3.  Identify the owning service
4.  Navigate to backend module
5.  Locate related AI pipelines
6.  Locate database schema if persistence is involved

Agents must avoid modifying unrelated modules.

------------------------------------------------------------------------

# 13. File Modification Safety

Agents should modify only the relevant layer.

Examples:

Backend tasks: backend/src/\*

AI tasks: ai/\*

Mobile tasks: mobile/src/\*

Database tasks: database/\*

Infrastructure tasks: infrastructure/\*

Cross-layer modifications must be carefully planned.

------------------------------------------------------------------------

# 14. Common Navigation Examples

Example: implementing recommendation logic

1.  Read docs/07_features/recommendation_feature.md
2.  Read docs/04_ai/recommendation_pipeline.md
3.  Locate backend module:

backend/src/modules/recommendation/

4.  Locate AI pipeline:

ai/pipelines/recommendation/

5.  Verify schema in canonical docs.

------------------------------------------------------------------------

# 15. Final Principle

The repository structure reflects the system architecture.

Agents must follow:

documentation layer ownership canonical schema API contracts

when navigating or modifying code.
