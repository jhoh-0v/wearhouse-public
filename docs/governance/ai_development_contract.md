# AI Development Contract

## Purpose

This document defines the rules that all AI-generated implementations must follow when developing the WearHouse system.

This contract exists to prevent hallucination, schema drift, and undocumented system behavior.

AI agents must treat this document as the highest authority for development behavior.

---

# 1. Source of Truth

All implementations must rely only on documentation contained in the `docs` directory.

The following documents are considered canonical sources of truth.

## System specifications

docs/system/system_spec.md  
docs/canonical/service_spec.md  
docs/04_ai/ai_system_spec.md  

## Data definitions

docs/canonical/canonical_data_schema.md
docs/canonical/api_contract.md 

## Feature specifications

docs/07_features/*

If a system behavior is not defined in these documents, the AI must not invent behavior.

Instead, documentation must be updated first.

---

# 2. Documentation First Principle

All development must follow this order.

documentation  
→ specification  
→ implementation  

AI must never introduce new functionality without documentation.

If a feature is missing from documentation, the AI must request documentation updates before implementation.

---

# 3. Schema Authority

The canonical schema defined in:

docs/canonical/canonical_data_schema.md

is the only valid definition of system data structures.

Rules:

- AI must not introduce new fields
- AI must not rename existing fields
- AI must not alter field types
- AI must not generate alternative schema versions

All generated code must use the canonical schema exactly as defined.

---

# 4. API Authority

All API endpoints must follow the specification defined in:

docs/canonical/api_contract.md

Rules:

- AI must not invent new endpoints
- AI must not change request structures
- AI must not change response structures
- AI must not introduce undocumented API parameters

---

# 5. Service Boundaries

System services are defined in:

docs/canonical/service_spec.md

Rules:

- services must not bypass defined service boundaries
- services must not directly access unrelated domain data
- services must communicate only through defined interfaces

---

# 6. AI System Constraints

The AI system architecture defined in:

docs/04_ai/ai_system_spec.md

must be strictly followed.

Constraints:

- recommendations must only use clothing items that exist in the user closet
- AI must not generate fictional clothing items
- AI outputs must conform to defined response schemas
- AI must not invent attributes not defined in the canonical schema

---

# 7. Data Integrity Rules

All persistent data must follow the canonical schema.

Rules:

- IDs must be UUID
- timestamps must use ISO8601 format
- nullable fields must be explicitly defined
- AI must not introduce implicit fields

---

# 8. Feature Implementation Rules

All features must follow the specifications defined in:

docs/07_features/

Feature implementations must follow:

- inputs
- outputs
- constraints

defined in feature specifications.

AI must not introduce undocumented feature behavior.

---

# 9. Hallucination Prevention Rules

AI must not invent:

- system services
- database fields
- API endpoints
- feature behavior
- AI model capabilities

If documentation is incomplete, the AI must request documentation updates.

Implementation must never precede specification.

---

# 10. Implementation Validation

All generated code must satisfy the following checks:

- schema validation
- API contract validation
- service boundary validation

Any generated code that violates documentation must be rejected.

---

# 11. Modification Rules

When updating the system:

documentation must be updated first

then implementation may follow

AI must never change system behavior without updating documentation.

## Specification Hierarchy

The WearHouse documentation repository follows a strict specification hierarchy.

When specifications conflict, the higher layer always takes precedence.

Hierarchy:

1. governance
2. canonical
3. system
4. architecture
5. ai
6. backend
7. mobile
8. features
9. operations

AI agents must always defer to higher-layer specifications when conflicts occur.

## AI Modification Scope

AI agents may modify implementation-oriented documentation such as:

- features
- backend
- mobile
- ai implementation details

AI agents must NOT modify authoritative specification layers including:

- governance
- canonical
- api_contract
- service_spec

## Explicit Owner Override

For time-sensitive implementation tasks, the repository owner may explicitly authorize an AI agent to implement behavior before the corresponding canonical documentation is updated.

This override is allowed only when all of the following conditions are met:

- the repository owner explicitly names the requested behavior in the conversation
- the requested behavior does not add or modify persistent canonical entities or fields
- the requested behavior does not weaken authentication, authorization, validation, or service ownership rules
- the implementation remains within existing service ownership boundaries
- the agent must clearly report which canonical documentation must be updated after implementation
- the override applies only to the current requested task and must not be treated as a general permission for future tasks

This override does not permit:
- inventing new persistent entities
- changing canonical entity fields, types, nullability, or enums
- bypassing backend validation
- bypassing service ownership
- exposing private or credential data
- weakening authentication or authorization
- modifying AI persistence boundaries