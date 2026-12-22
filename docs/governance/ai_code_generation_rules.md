# AI Code Generation Rules

This document defines the rules that AI systems must follow when generating code, documentation, or implementation artifacts for the WearHouse platform.

These rules ensure that AI-assisted development remains consistent with the system's canonical specifications and prevents hallucinated behavior or undocumented system modifications.

This document applies to:

- AI code generation
- AI-assisted development
- AI documentation generation
- AI architecture proposals

These rules apply to all AI agents interacting with the WearHouse specification repository.

---

# Purpose

AI systems can accelerate development but may introduce errors such as:

- hallucinated APIs
- invented entity fields
- undocumented services
- schema inconsistencies
- architectural violations

This document prevents those issues by enforcing **specification-driven AI development**.

---

# Specification Authority

AI agents must treat the following documents as the **authoritative source of system truth**.

```
docs/canonical
```

Canonical documents:

- canonical_data_schema.md
- api_contract.md
- service_spec.md
- entity_index.md

These documents define:

- canonical entity schemas
- API contracts
- service ownership
- entity relationships

AI must never contradict these documents.

---

# Specification-Driven Development

All AI-generated implementation must follow this workflow.

```
specification
→ review
→ implementation
```

AI must never introduce behavior that is not defined in documentation.

If a requested feature is not defined in documentation:

1. AI must request specification updates.
2. AI must not generate speculative implementation.

---

# Canonical Schema Safety Rules

The canonical schema defines the structure of all persistent data.

AI must follow these rules:

- only fields defined in `canonical_data_schema.md` may appear in entities
- entity field names must match exactly
- field types must not be modified
- enum values must not be extended
- nullability must not be changed

AI must never:

- invent entity fields
- rename canonical fields
- embed canonical entities where IDs are expected
- generate undocumented attributes

---

# API Contract Safety Rules

All API behavior is defined in:

```
docs/canonical/api_contract.md
```

AI-generated APIs must follow these rules:

- endpoints must match canonical definitions
- request schemas must match documented structures
- response schemas must follow canonical entity definitions
- undocumented endpoints must not be introduced

AI must never:

- invent new endpoints
- modify response structures
- introduce undocumented request fields
- remove canonical fields from responses

If a new API is required, the documentation must be updated first.

---

# Service Boundary Rules

Service ownership is defined in:

```
docs/canonical/service_spec.md
```

AI must follow service ownership boundaries.

AI must never:

- modify entities owned by another service
- bypass service boundaries
- access another service's database directly

Allowed pattern:

```
Service A → API → Service B
```

Forbidden pattern:

```
Service A → Database of Service B
```

---

# Entity Safety Rules

AI must only use entities defined in:

```
docs/canonical/entity_index.md
```

AI must never:

- invent new entities
- rename entities
- introduce entity aliases
- change entity ownership

All entity relationships must match canonical definitions.

---

# AI System Restrictions

AI systems must be treated as **stateless computation components**.

AI systems must never:

- create persistent entities directly
- modify canonical entities
- generate database writes
- invent entity identifiers

All AI outputs must be validated by backend services before persistence.

---

# Documentation Consistency Rules

AI-generated documentation must remain consistent with the specification hierarchy.

Hierarchy:

```
governance
canonical
system
architecture
backend
ai
features
operations
development
ai_safety
```

If documentation conflicts occur, higher-level documents take precedence.

AI must not override higher-level specifications.

---

# Hallucination Prevention

AI must actively avoid hallucination when generating code.

Common hallucination patterns include:

- undocumented APIs
- invented schema fields
- speculative architecture changes
- inferred entity relationships

AI must verify every generated artifact against canonical specifications before producing output.

---

# Implementation Safety Rules

AI-generated implementation must follow these constraints.

AI must not:

- introduce hidden business logic
- bypass validation pipelines
- skip authorization checks
- directly persist AI outputs without validation

All persistent operations must pass backend validation layers.

---

# Code Generation Scope

AI-generated code may include:

- service implementations
- API handlers
- validation logic
- data mapping layers
- infrastructure configuration
- test scaffolding

AI-generated code must always reflect documented system behavior.

---

# Handling Missing Specifications

If required behavior is not defined in documentation:

AI must not invent implementation details.

Instead AI must respond with:

1. specification gap explanation
2. suggested documentation update
3. implementation blocked until specification update

---

# Repository Navigation Rules for AI

AI agents should explore documentation in the following order.

```
MASTER_INDEX.md
→ canonical
→ governance
→ system
→ architecture
→ backend
→ ai
→ features
→ operations
→ development
→ ai_safety
```

This order ensures AI systems understand system constraints before generating implementation.

---

# Enforcement

All AI-generated artifacts must satisfy these conditions:

- consistent with canonical schema
- consistent with API contract
- consistent with service ownership
- consistent with entity definitions
- consistent with documentation hierarchy

If violations occur, the generated output must be rejected.

---

# Summary

The WearHouse platform follows **specification-driven AI-assisted development**.

AI agents must treat documentation as the authoritative system definition.

AI must never:

- invent system behavior
- introduce undocumented APIs
- modify canonical schemas
- violate service boundaries

All system behavior must originate from documented specifications.