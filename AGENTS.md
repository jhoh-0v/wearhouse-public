# AGENTS.md

WearHouse repository-wide instructions for AI coding agents.

This file defines the required operating rules for any agent working in this repository.
It is based on the authoritative documents under `docs/` and the current project operating rules.

---

## 1. Mission

WearHouse uses a **specification-first development model**.

Every implementation task must follow this order:

```text
Documentation
→ Specification
→ Implementation
→ Validation
```

Agents must treat the documentation in `docs/` as the source of truth for system behavior.

No implementation may invent behavior that is not documented.

---

## 2. Effective authority order

When documents or instructions conflict, use the following precedence order for implementation work:

```text
governance
→ canonical
→ system
→ architecture
→ backend
→ ai
→ mobile
→ features
→ operations
→ development
→ ai_safety
```

Important:
- This order is the effective project rule for AI agents in this repository.
- If two sources conflict, follow the higher layer and explicitly report the conflict.
- Do not silently resolve conflicts by guessing.

Primary documents to consult first:
- `docs/MASTER_INDEX.md`
- `docs/governance/ai_development_contract.md`
- `docs/governance/ai_code_generation_rules.md`
- `docs/governance/ai_spec_validation_rules.md`
- `docs/governance/ai_hallucination_prevention.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/entity_index.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/ai_contract.md`
- `docs/canonical/api_error_codes.md`

Current specification baseline:
- `v1-spec-freeze`

---

## 3. Non-negotiable rules

### 3.1 Documentation-first
- Never implement undocumented behavior.
- Never add new features, entities, fields, enums, endpoints, error codes, or workflows unless the spec is updated first.
- If the requested change requires undocumented behavior, stop and report the missing specification.

### 3.2 Canonical schema safety
- `docs/canonical/canonical_data_schema.md` is the single source of truth for persistent data structures.
- Only canonical fields may appear in persistent entities, DTOs that mirror persistent entities, validations, and API payloads.
- Do not rename canonical fields.
- Do not change field types.
- Do not change nullability.
- Do not extend enums.
- Do not duplicate or redefine canonical entities elsewhere.

### 3.3 API contract safety
- `docs/canonical/api_contract.md` is the single source of truth for API behavior.
- Do not invent endpoints.
- Do not invent request fields.
- Do not invent response fields.
- Do not change pagination format.
- Do not change error response structure.
- All IDs must be UUID strings.
- All timestamps must use ISO8601 UTC format.
- All API errors must use canonical error codes from `docs/canonical/api_error_codes.md`.

### 3.4 Service boundary safety
- `docs/canonical/service_spec.md` defines ownership and cross-service rules.
- A service may only own and mutate its own entities.
- Cross-service interaction must happen through defined interfaces or APIs.
- Never bypass service boundaries by directly reading or writing another service's persistence layer.

### 3.5 AI system safety
- AI systems are **stateless computation components**.
- AI must never create persistent entities directly.
- AI must never persist data directly.
- AI outputs must be validated by backend services before persistence.
- AI must not invent entity IDs, clothing items, outfits, listings, or attributes.
- AI may only operate within documented domains such as clothing analysis, recommendation, and virtual try-on.

### 3.6 Mobile/client safety
- Mobile is a client only.
- Mobile must not implement backend business rules.
- Mobile must not call AI services directly.
- Mobile must not redefine canonical entities or API formats.

---

## 4. Required startup workflow for every task

Before making any change, perform this workflow:

```text
1. Read docs/MASTER_INDEX.md
2. Read the relevant governance documents
3. Read relevant canonical documents
4. Read the relevant system / architecture / backend / ai / mobile / feature docs
5. Identify the owning service and owned entities
6. Identify exact allowed inputs, outputs, constraints, and error behavior
7. Check whether the requested implementation is fully specified
8. Only then plan and implement
```

Do not skip this sequence.

For each task, explicitly confirm:
- relevant documents reviewed
- owning service identified
- canonical entities involved
- API endpoints involved
- whether persistence is affected
- whether AI validation is required

---

## 5. What to do when the spec is missing or conflicting

If any required behavior is not documented:
- do not guess
- do not implement a “reasonable” fallback
- do not introduce placeholders that change behavior
- report the missing or conflicting documentation
- propose a documentation update path

If documentation conflicts are detected:
- list the conflicting files
- state the specific conflict
- apply the higher-precedence source only if the task can proceed safely
- otherwise block implementation until the spec is clarified

---

## 6. Layer ownership and modification scope

Only modify components owned by the current task’s layer.
Do not use one task to sneak in unrelated cross-layer changes.

### Backend layer owns
- controllers / handlers
- application services
- domain services
- repositories
- validators
- mappers
- backend orchestration of AI
- persistence coordination
- authorization and business rules

Relevant docs:
- `docs/03_backend/backend_architecture.md`
- `docs/03_backend/service_modules.md`
- `docs/03_backend/authentication.md`
- `docs/03_backend/error_handling.md`
- `docs/03_backend/security_architecture.md`

### AI layer owns
- model usage integration
- prompts
- inference pipelines
- output normalization helpers
- AI-specific validation utilities
- AI service interfaces used by backend

Relevant docs:
- `docs/04_ai/ai_system_spec.md`
- `docs/04_ai/clothing_analysis.md`
- `docs/04_ai/recommendation_system.md`
- `docs/04_ai/recommendation_pipeline.md`
- `docs/04_ai/recommendation_contract.md`
- `docs/04_ai/clothing_metadata_schema.md`
- `docs/04_ai/virtual_tryon_system.md`
- `docs/04_ai/model_usage_policy.md`
- `docs/04_ai/prompt_design.md`
- `docs/04_ai/preference_learning.md`

### Mobile/front layer owns
- screens
- UI components
- navigation
- client-side view state
- API integration code
- presentation mapping from backend responses to UI state

Relevant docs:
- `docs/06_mobile/app_architecture.md`
- `docs/06_mobile/navigation_structure.md`
- `docs/06_mobile/screen_spec.md`
- `docs/06_mobile/state_management.md`
- `docs/06_mobile/ui_component_guidelines.md`

### Database/data layer owns
- relational schema implementation
- migrations
- indexes
- persistence constraints
- storage mapping aligned to canonical schema

Relevant docs:
- `docs/05_data/erd.md`
- `docs/05_data/data_flow.md`
- `docs/05_data/storage_architecture.md`

### Operations / infra layer owns
- deployment
- environment setup
- monitoring
- logging
- scaling
- incident response

Relevant docs:
- `docs/08_operations/deployment.md`
- `docs/08_operations/environment_setup.md`
- `docs/08_operations/monitoring.md`
- `docs/08_operations/logging_strategy.md`
- `docs/08_operations/scaling_strategy.md`
- `docs/08_operations/incident_response.md`

---

## 7. Canonical entities and ownership

Only the following canonical entities may be used unless the spec is updated first:
- `User`
- `ClothingItem`
- `Outfit`
- `Recommendation`
- `RecommendationFeedback`
- `Post`
- `Comment`
- `MarketplaceItem`
- `MediaAsset`
- `ChatRoom`
- `Message`

Canonical ownership:
- User Service → `User`
- Closet Service → `ClothingItem`
- Outfit Service → `Outfit`
- Recommendation Service → `Recommendation`, `RecommendationFeedback`
- Community Service → `Post`, `Comment`
- Marketplace Service → `MarketplaceItem`
- Media Service → `MediaAsset`
- Chat Service → `ChatRoom`, `Message`

Never invent new entities or aliases.
Never transfer ownership implicitly.

---

## 8. Repository structure rules

Implementation must follow the documented repository structure in:
- `docs/09_development/repository_structure.md`

Expected top-level areas:
- `docs/`
- `backend/`
- `mobile/`
- `ai/`
- `database/`
- `infrastructure/`
- `scripts/`

Do not create new top-level areas unless the specification is updated first.
Do not place code outside the documented structure.

Typical structure guidance from the docs:
- backend modules live under `backend/src/...`
- mobile code lives under `mobile/src/...`
- AI service code lives under `ai/...`
- infrastructure configuration lives under `infrastructure/...`

---

## 9. Implementation rules by concern

### 9.1 Backend
- Follow layered architecture:

```text
Controller
→ Service
→ Repository
→ Database
```

- Controllers handle request/response concerns only.
- Services contain business logic and orchestration.
- Repositories manage storage access.
- Controllers must never access repositories directly.
- Backend is the single source of truth for business logic.
- Backend is responsible for AI input preparation, AI output validation, authorization, and persistence decisions.

### 9.2 AI
- AI may suggest attributes or recommendations only within documented contracts.
- AI outputs must reference existing canonical IDs only.
- AI-generated outputs must pass backend validation before being accepted.
- If validation fails, reject the output instead of repairing it by guessing.
- Prompts must follow the documented prompt rules and prompt design docs.

### 9.3 Mobile
- Mobile must consume backend APIs exactly as documented.
- Mobile can derive presentation models, but must not redefine domain entities.
- Mobile must preserve canonical error handling behavior.
- Mobile must not implement hidden business logic to compensate for missing backend behavior.

### 9.4 Database
- Physical schema must implement canonical entities exactly.
- No undocumented columns.
- No undocumented relationships.
- No enum or type drift.
- Index and migration work must preserve documented ownership and data integrity.

### 9.5 Operations
- Logging, monitoring, deployment, and scaling changes must align with operations docs.
- Do not invent environments, deployment stages, or observability semantics not documented in `docs/08_operations`.

---

## 10. Validation rules before changing code

Before implementation, validate:
- entity names exist in `docs/canonical/entity_index.md`
- entity fields/types/nullability match `docs/canonical/canonical_data_schema.md`
- service ownership matches `docs/canonical/service_spec.md`
- API path/request/response/error behavior matches `docs/canonical/api_contract.md`
- error codes match `docs/canonical/api_error_codes.md`
- AI behavior matches `docs/canonical/ai_contract.md` and `docs/04_ai/*`
- feature workflow matches the relevant file in `docs/07_features/`

If any one of these fails, stop and report.

---

## 11. Testing and verification requirements

Every implementation must be verified against the documented testing strategy:
- `docs/09_development/testing_strategy.md`

Use the repository’s existing test, lint, and type-check commands.
Do not invent tooling or commands that are not already present in the repository.

At minimum, verify the changes with the most relevant available checks:
- unit tests for isolated business logic and validators
- integration tests for service/repository or module interactions
- API tests for contract compliance
- AI validation tests for AI output schema and entity reference rules
- end-to-end tests when user workflow behavior is changed

When reporting work, include:
- what was changed
- which docs were used
- what validations were run
- any remaining spec gaps or risks

If local execution is unavailable, state that explicitly instead of pretending verification passed.

---

## 12. Coding and change hygiene

Follow:
- `docs/09_development/coding_convention.md`
- `docs/09_development/development_rules.md`
- `docs/09_development/contribution_guide.md`
- `docs/09_development/branching_strategy.md`

General rules:
- keep changes small and scoped
- prefer explicit, readable code
- preserve layer boundaries
- avoid broad refactors unrelated to the task
- do not mix spec updates with unrelated implementation work
- do not leave TODO-based behavior gaps that silently change runtime behavior
- do not duplicate canonical definitions in code comments or local docs unless necessary

---

## 13. Recommended task format for agents

When starting a task, structure your plan like this:

```text
Task goal
Relevant docs
Owning service / layer
Canonical entities involved
API endpoints involved
Files allowed to change
Files not allowed to change
Validation to run
Blocking spec gaps
```

When finishing a task, report like this:

```text
Summary of changes
Docs consulted
Validation performed
Spec conflicts or gaps
Next safe steps
```

---

## 14. Safe behavior checklist

Always do:
- read the relevant docs first
- map code changes to documented system behavior
- preserve canonical schema and API contracts
- enforce backend validation for AI outputs
- respect service ownership
- keep implementation within the correct layer
- report missing specifications clearly

Never do:
- invent endpoints
- invent fields
- invent entities
- invent enums
- invent error codes
- bypass backend validation
- let AI persist directly
- let mobile call AI directly
- let one service mutate another service’s owned entities
- claim validation passed if it was not actually run

---

## 15. Task-specific reading guide

Use this quick routing guide before each change.

### If the task touches authentication or profile
Read:
- governance docs
- canonical docs
- `docs/03_backend/authentication.md`
- `docs/03_backend/security_architecture.md`
- relevant feature docs

### If the task touches closet, clothing metadata, or upload flows
Read:
- governance docs
- canonical docs
- `docs/03_backend/service_modules.md`
- `docs/04_ai/clothing_analysis.md`
- `docs/04_ai/clothing_metadata_schema.md`
- `docs/07_features/closet_system.md`
- data docs if persistence changes

### If the task touches recommendations
Read:
- governance docs
- canonical docs
- `docs/04_ai/recommendation_system.md`
- `docs/04_ai/recommendation_pipeline.md`
- `docs/04_ai/recommendation_contract.md`
- `docs/07_features/recommendation_feature.md`
- backend docs for orchestration and validation

### If the task touches virtual try-on
Read:
- governance docs
- canonical docs
- `docs/04_ai/virtual_tryon_system.md`
- `docs/07_features/virtual_tryon_feature.md`
- backend docs for orchestration

### If the task touches community, marketplace, or chat
Read:
- governance docs
- canonical docs
- relevant feature docs in `docs/07_features/`
- backend service/module docs
- data docs if persistence changes

### If the task touches mobile screens or navigation
Read:
- governance docs
- canonical docs
- `docs/06_mobile/*`
- relevant feature docs
- relevant API contract sections

### If the task touches schema, migrations, or storage
Read:
- governance docs
- canonical docs
- `docs/05_data/*`
- backend docs if service ownership or persistence behavior is involved

---

## 16. Final rule

If you cannot point to the exact documentation that authorizes a behavior, you are not allowed to implement that behavior.
