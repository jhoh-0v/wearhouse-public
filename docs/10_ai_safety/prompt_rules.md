# Prompt Rules

## Purpose

This document defines rules for designing prompts used by AI systems in the WearHouse platform.

Prompt design must enforce strict adherence to canonical schemas, entity constraints, and domain boundaries.

Proper prompt design reduces hallucination risk and improves the reliability of AI-generated outputs.

---

# Input Boundary Rule

AI models must generate outputs only from provided input data.

AI must not:

- assume additional user data
- retrieve external information
- infer unknown clothing items
- access external catalogs

All AI outputs must be derived from explicit input context.

---

# Schema-Constrained Generation

Prompts must instruct AI systems to produce outputs that follow strict schema structures.

Authoritative schema definitions are located in:

docs/canonical/canonical_data_schema.md  
docs/04_ai/recommendation_contract.md  

AI responses must always conform to these schema definitions.

Prompts should clearly specify the required output structure.

---

# Canonical Entity Usage

Prompts must instruct AI systems to use only canonical entities.

Allowed entities include:

User  
ClothingItem  
Outfit  
Recommendation  
RecommendationFeedback  
Post  
MarketplaceItem  
Comment
ChatRoom
Message
MediaAsset  

Prompts must explicitly forbid generating unknown entity types.

---

# Closet-Based Recommendation Constraint

Recommendation prompts must enforce closet-based recommendations.

Prompts must clearly instruct the AI model to:

- use only clothing items provided in the input
- avoid referencing external clothing catalogs
- avoid generating fictional clothing items
- avoid generating items not owned by the user

These constraints prevent recommendation hallucination.

---

# Structured Output Requirement

Prompts must require structured outputs.

Recommended formats include:

- JSON responses
- schema-constrained objects
- deterministic field structures

Prompts must avoid requesting free-form text outputs for system-facing AI operations.

Structured responses simplify validation and reduce schema errors.

---

# Explicit Field Definitions

Prompts should define the required output fields explicitly.

Examples include:

- item identifiers
- outfit composition
- recommendation metadata
- confidence scores if required

Field names must match canonical schema definitions.

Prompts must not introduce new field names.

---

# Prompt Determinism

Prompts should minimize output variability.

Strategies include:

- clearly defining output formats
- listing allowed entities
- specifying field requirements
- enforcing deterministic structures

Deterministic prompts improve validation reliability.

---

# Forbidden Prompt Behavior

Prompts must explicitly forbid the following behaviors:

- generating unknown entities
- inventing schema fields
- referencing external clothing catalogs
- producing unstructured responses
- generating data outside canonical schemas

These restrictions reduce hallucination risk.

---

# Prompt and Backend Validation

Even well-designed prompts cannot guarantee valid outputs.

Backend services must always validate AI outputs.

Prompt rules reduce hallucination risk but do not replace backend validation.

AI outputs must pass backend validation before persistence or user exposure.

---

# Summary

Prompt rules guide the safe design of AI prompts within the WearHouse system.

Key principles include:

- enforcing canonical schema usage
- restricting entity generation
- requiring structured outputs
- minimizing output variability
- preventing hallucinated domain objects

These rules support safe and reliable AI integration in the WearHouse platform.