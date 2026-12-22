# Hallucination Prevention Policy

This document defines rules that prevent hallucination in AI-assisted development of the WearHouse system.

Hallucination in this context means generating system behavior, APIs, schemas, services, or data that are not defined in the official documentation.

All AI agents interacting with the WearHouse codebase must strictly follow the rules defined here.

This document works together with the following canonical specifications:

- docs/governance/ai_development_contract.md
- docs/canonical/canonical_data_schema.md
- docs/canonical/api_contract.md
- docs/canonical/service_spec.md
- docs/04_ai/ai_system_spec.md

These documents together form the authoritative specification of the system.

---

# Definition of Hallucination

Hallucination occurs when an AI agent generates any of the following without documentation support:

- new API endpoints
- new database fields
- undocumented services
- undocumented feature behavior
- invented clothing attributes
- invented recommendation logic
- fabricated data relationships

Hallucinated behavior must never be implemented.

---

# Source of Truth

The following documents define the complete system specification.

AI must only rely on these documents.

System specification

docs/canonical/service_spec.md

Data schema

docs/canonical/canonical_data_schema.md

API contract

docs/canonical/api_contract.md

AI system specification

docs/04_ai/ai_system_spec.md

If a behavior is not defined in these documents, the AI must not invent it.

Instead, documentation must be updated first.

---

# Documentation First Rule

The system follows a strict documentation-first workflow.

All development must follow this order.

documentation  
→ specification  
→ implementation  

AI must never introduce implementation changes without updating documentation.

---

# Schema Hallucination Prevention

The canonical schema defined in:

docs/canonical/canonical_data_schema.md

is the only valid definition of system data structures.

AI must not:

- create new fields
- rename fields
- change field types
- introduce alternative schema structures

All persistent data must follow the canonical schema exactly.

---

# API Hallucination Prevention

The API contract defined in:

docs/canonical/api_contract.md

is the only valid API definition.

AI must not:

- invent endpoints
- change request structure
- change response structure
- introduce undocumented parameters

All API implementations must strictly follow the contract.

---

# Service Architecture Hallucination Prevention

Service boundaries are defined in:

docs/canonical/service_spec.md

AI must not:

- create new services
- bypass service boundaries
- directly access another service's data
- merge service responsibilities

All backend implementations must respect the defined service architecture.

---

# AI Capability Hallucination Prevention

AI system behavior is defined in:

docs/04_ai/ai_system_spec.md

AI must not invent:

- new AI capabilities
- new clothing attributes
- new recommendation outputs
- new analysis fields

AI outputs must always follow the canonical schema.

---

# Data Integrity Enforcement

All generated data must pass validation rules.

Validation rules include:

- schema validation
- ID validation
- entity relationship validation
- API contract validation

Any output that fails validation must be rejected.

---

# Recommendation Safety Rules

Recommendation generation must follow strict rules.

AI must only recommend clothing items that exist in the user's closet.

AI must not generate clothing items that do not exist.

If no valid recommendation is possible, the system must return an empty result.

Fabricated outfits are not allowed.

---

# Error Handling Policy

If documentation is incomplete, AI must not guess system behavior.

Instead, AI must:

1. identify the missing specification
2. request documentation update
3. wait for specification before implementation

Guessing behavior is considered hallucination.

---

# Validation Before Implementation

Before implementing any feature, the following must be verified.

1. schema definition exists
2. API contract exists
3. service responsibility exists
4. AI behavior constraints exist

If any of these are missing, implementation must not proceed.

---

# Documentation Update Process

System evolution must follow this order.

1. update documentation
2. update schema if necessary
3. update API contract if necessary
4. update service specification
5. implement code changes

Code must never diverge from documentation.

---

# Enforcement Policy

All generated code must be checked against documentation.

Violations include:

- undocumented API usage
- undocumented schema fields
- undocumented service logic

Violations must be rejected and corrected before integration.

---

# Summary

The WearHouse system enforces strict hallucination prevention through:

- canonical schema authority
- API contract enforcement
- service boundary rules
- AI capability constraints
- documentation-first development

AI must always treat documentation as the single source of truth.