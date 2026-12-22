# WearHouse Documentation Index

This document provides the main navigation entry point for the WearHouse specification repository.

All system specifications, architectural documents, AI system documentation, and operational guidelines are organized within the `docs` directory.

This index helps developers and AI agents understand the structure of the repository and locate authoritative specifications.

---

# Documentation Philosophy

The WearHouse documentation repository follows a **specification-driven development model**.

All system behavior must be defined in documentation before implementation.

Development workflow:

```
documentation
→ specification
→ implementation
```

AI agents and developers must treat this repository as the **single source of truth** for the system.

---

# Specification Hierarchy

When documentation conflicts occur, higher layers always take precedence.

Hierarchy:

```
1. governance
2. canonical
3. system
4. architecture
5. backend
6. ai
7. mobile
8. features
9. operations
10. development
11. ai_safety
```

AI agents must always defer to higher-level specifications.

---

# Canonical Specifications

Canonical documents define the authoritative data structures and API contracts used throughout the system.

Location:

```
docs/canonical
```

Documents:

- canonical_data_schema.md
- api_contract.md
- service_spec.md
- entity_index.md
- ai_contract.md
- api_error_codes.md

Rules:

- canonical schemas define all persistent data structures
- API contracts must conform to canonical entity definitions
- implementations must not introduce undocumented fields

These documents form the **core specification authority** of the platform.

---

# Governance

Governance documents define development rules, AI constraints, and project roles.

Location:

```
docs/governance
```

Documents:

- ai_development_contract.md
- ai_hallucination_prevention.md
- team_roles.md

These documents define:

- AI development constraints
- hallucination prevention policies
- documentation authority rules
- team responsibilities

---

# System Documentation

System-level documents describe the conceptual model of the WearHouse platform.

Location:

```
docs/system
```

Documents:

- system_spec.md
- domain_model.md

These documents describe:

- system layers
- conceptual architecture
- entity relationships
- high-level system behavior

---

# Project Documentation

Project-level documentation describes the goals and planning of the platform.

Location:

```
docs/01_project
```

Documents:

- project_overview.md
- requirement_spec.md
- roadmap.md

These documents describe:

- product goals
- project roadmap
- development planning
- requirement definitions

---

# Architecture Documentation

Architecture documentation defines the structural design of the system.

Location:

```
docs/02_architecture
```

Documents include:

- system_architecture.md
- service_architecture.md
- infrastructure_architecture.md
- mobile_app_architecture.md
- ai_architecture.md
- current_system_structure_diagram.md
- poster_system_structure_diagram_ko.md

These documents define:

- service boundaries
- infrastructure layout
- component responsibilities
- system interactions

---

# Backend Documentation

Backend documentation describes server-side system implementation.

Location:

```
docs/03_backend
```

Documents include:

- backend_bootstrap.md
- backend_architecture.md
- service_modules.md
- authentication.md
- security_architecture.md
- error_handling.md
- backend_v1_completion_report.md

These documents define:

- backend bootstrap baseline
- backend system structure
- authentication and authorization
- service modules
- error handling rules
- canonical backend integration-test execution environment for Testcontainers-backed tests
- backend v1 completion and handoff status for the current repository state

---

# AI System Documentation

AI documentation defines the AI systems used within the platform.

Location:

```
docs/04_ai
```

Documents include:

- ai_system_spec.md
- recommendation_system.md
- recommendation_pipeline.md
- recommendation_contract.md
- clothing_analysis.md
- preference_learning.md
- prompt_design.md
- model_usage_policy.md
- virtual_tryon_system.md
- clothing_metadata_schema.md
- recommendation_prompt_template.md

These documents define:

- AI architecture
- recommendation logic
- AI processing pipelines
- model usage policies
- AI system constraints

---

# Data Documentation

Data documentation describes storage architecture and data flow.

Location:

```
docs/05_data
```

Documents include:

- data_flow.md
- erd.md
- storage_architecture.md

These documents define:

- system data flow
- database relationships
- storage architecture

---

# Mobile Application Documentation

Mobile documentation defines the mobile app structure and UI system.

Location:

```
docs/06_mobile
```

Documents include:

- app_architecture.md
- commercial_fashion_ux_plan.md
- frontend_alignment_status.md
- frontend_rebuild_plan.md
- frontend_v1_completion_report.md
- navigation_structure.md
- screen_spec.md
- state_management.md
- ui_component_guidelines.md

These documents define:

- mobile architecture
- navigation flow
- screen definitions
- state management
- UI component design
- frontend v1 completion and verified local demo/runtime status

---

# Feature Specifications

Feature documentation describes platform functionality.

Location:

```
docs/07_features
```

Documents include:

- closet_system.md
- outfit_feature.md
- recommendation_feature.md
- community_feature.md
- marketplace_feature.md
- chat_feature.md
- virtual_tryon_feature.md

These documents define:

- feature workflows
- feature constraints
- related entities
- service responsibilities

---

# Operations Documentation

Operations documentation describes deployment, monitoring, and operational response.

Location:

```
docs/08_operations
```

Documents include:

- backend_v1_operations_checklist.md
- aws_release_candidate_infra_handoff.md
- deployment.md
- environment_setup.md
- frontend_v1_operations_checklist.md
- mobile_expo_release_pipeline.md
- mobile_release_candidate_gate_note.md
- realtime_chat_aws_runbook.md
- monitoring.md
- logging_strategy.md
- incident_response.md

These documents define:

- deployment processes
- operational infrastructure
- system monitoring
- logging strategies
- incident response procedures
- backend v1 operations and run checklist guidance
- frontend v1 local run and verified flow checklist guidance
- mobile Expo EAS build, submit, update, and store-readiness guidance
- realtime chat AWS deployment and smoke validation guidance

---

# Development Documentation

Development documentation defines coding standards and repository structure.

Location:

```
docs/09_development
```

Documents include:

- development_rules.md
- coding_convention.md
- project_state_lock.md
- developer_handoff_2026-03-26.md
- codex_handoff_ai_backend_recommendation_virtual_tryon.md
- codex_handoff_frontend_recommendation_virtual_tryon.md
- codex_handoff_infra_ai_weather_media.md
- codex_handoff_clothing_recognition_tagging.md
- codex_handoff_ui_community_outfit_linking.md
- codex_handoff_ui_post_overflow_privacy_report.md
- codex_handoff_ui_post_hide_discovery.md
- recommendation_preference_retraining_runbook.md
- recognition_recommendation_actual_photo_qa_20260604.md
- repository_structure.md

These documents define:

- coding standards
- state-lock, cleanup, and local demo baseline guidance
- developer handoff baseline for the current repository state
- development workflows
- repository organization

---

# AI Safety Documentation

AI safety documentation defines runtime AI safety mechanisms.

Location:

```
docs/10_ai_safety
```

Documents include:

- hallucination_prevention.md
- ai_validation_pipeline.md
- ai_development_rules.md
- prompt_rules.md

These documents define:

- AI safety policies
- AI output validation
- hallucination prevention mechanisms
- prompt constraints

---

# Using This Repository

Recommended reading order:

```
1. MASTER_INDEX.md
2. docs/governance/
3. docs/canonical/
4. docs/system/
5. docs/02_architecture/
6. docs/03_backend/
7. docs/04_ai/
8. docs/06_mobile/
9. docs/07_features/
10. docs/08_operations/
11. docs/09_development/
12. docs/10_ai_safety/
13. docs/05_data/
14. docs/01_project/
```

This order ensures a correct understanding of system specifications before implementation.

---

# Summary

The WearHouse documentation repository defines the complete specification of the platform.

Key principles:

- documentation-first development
- canonical schema authority
- strict API contracts
- AI safety enforcement
- layered system architecture

All implementations must follow these specifications.
