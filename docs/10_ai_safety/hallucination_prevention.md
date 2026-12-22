# Hallucination Prevention

## Purpose

This document defines how the WearHouse platform prevents hallucinated outputs from AI systems.

Hallucination occurs when an AI model generates information that does not correspond to valid system entities, schema structures, or domain rules.

Preventing hallucination is essential for maintaining system correctness and protecting data integrity.

---

# Types of Hallucination

AI hallucination can occur in several forms.

## Entity Hallucination

The AI generates references to entities that do not exist in the system.

Examples include:

- clothing items that are not present in the user's closet
- unknown entity types
- invalid entity identifiers

---

## Schema Hallucination

The AI generates outputs that do not follow canonical schemas.

Examples include:

- unknown fields
- incorrect data structures
- malformed recommendation results

AI outputs must not introduce fields that are not defined in canonical schemas.

---

## Domain Hallucination

The AI generates outputs referencing features that do not exist in the system.

Examples include:

- unsupported messaging capabilities
- external clothing catalogs
- unknown services

---

# Closet-Only Recommendation Rule

Recommendation generation must use only clothing items from the user's closet.

AI must never reference:

- clothing items outside the provided input
- external clothing catalogs
- clothing items owned by other users

All recommended ClothingItem entities must exist in the user's closet.

Backend services must verify this constraint.

---

# Canonical Entity Validation

AI outputs must be validated against canonical entity definitions.

Authoritative entity definitions are located in:

docs/canonical/canonical_data_schema.md

Validation includes:

- verifying entity identifiers exist
- verifying entity ownership
- verifying schema compliance

If validation fails, the AI output must be rejected.

---

# Recommendation Output Validation

Recommendation outputs must follow the recommendation contract.

Authoritative rules are defined in:

docs/04_ai/recommendation_contract.md

Backend validation must ensure:

- referenced ClothingItem entities exist
- referenced ClothingItem entities belong to the user
- schema format matches canonical structures
- no unknown entities appear in the output

Invalid results must not be stored or returned to the client.

---

# AI Output Safety Pipeline

All AI outputs must pass through a validation pipeline.

The correct processing sequence is:

AI generation  
→ backend validation  
→ canonical entity normalization  
→ persistence  

AI outputs must never bypass backend validation.

---

# Handling Invalid AI Output

AI output may be invalid for several reasons.

Examples include:

- unknown item identifiers
- schema violations
- missing required fields
- model runtime failures

Backend services must detect these failures and reject invalid results.

The system must remain stable even if AI services produce incorrect outputs.

---

# Backend Responsibility

Backend services are responsible for enforcing hallucination prevention.

Responsibilities include:

- validating entity references
- validating schema compliance
- rejecting invalid AI outputs
- ensuring canonical entity usage

AI systems must not be trusted to enforce these rules independently.

---

# Summary

WearHouse prevents hallucination through strict validation.

Key principles include:

- AI outputs must reference only canonical entities
- recommendation results must use existing clothing items
- backend services validate AI outputs
- invalid AI results must be rejected
- canonical schemas define valid data structures