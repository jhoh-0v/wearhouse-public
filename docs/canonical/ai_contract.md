# AI Contract

This document defines the canonical interaction contract between AI systems and the WearHouse platform.

AI systems are not part of the core backend services.

AI systems operate as external processing components that generate suggestions or analysis results.

AI systems must follow strict rules to prevent schema violations, entity corruption, and hallucinated data.

This document defines:

- allowed AI capabilities
- forbidden AI behaviors
- AI input and output constraints
- validation requirements
- hallucination prevention rules

If conflicts occur, the following documents take precedence:

1. `canonical_data_schema.md`
2. `service_spec.md`
3. `api_contract.md`

---

# AI System Definition

In the WearHouse architecture, an AI system is defined as:

A stateless processing component that analyzes input data and returns suggestions.

AI systems do not own persistent data.

AI systems do not directly modify database records.

AI outputs must always be validated by backend services before persistence.

---

# AI System Capabilities

AI systems may perform the following tasks.

Clothing analysis  
Outfit recommendation  
Style suggestion  
Media analysis

AI systems must never perform tasks outside these domains.

---

# AI Allowed Operations

AI systems may generate the following outputs.

## Clothing Attribute Suggestions

AI may analyze an image and suggest clothing attributes.

Examples:

- color
- category
- pattern
- material
- style tags

All returned attributes must match fields defined in the canonical schema.

Example output:

```json
{
  "category": "top",
  "color": "black",
  "pattern": "solid",
  "material": "cotton",
  "style_tags": ["casual"]
}
```

These attributes must correspond to the canonical `ClothingItem` schema.

---

## Outfit Suggestions

AI may suggest combinations of clothing items.

AI must reference existing clothing items only.

Example output:

```json
{
  "recommended_item_ids": [
    "UUID",
    "UUID"
  ],
  "rationale": "Minimal casual outfit for mild weather.",
  "confidence_score": 0.88
}
```

AI must never invent clothing items.

AI must never generate new item identifiers.

---

## Recommendation Generation

AI may generate recommendation outputs used by the Recommendation Service.

Example output:

```json
{
  "recommendation_type": "outfit_suggestion",
  "recommended_item_ids": ["UUID", "UUID"],
  "rationale": "Balanced spring outfit.",
  "confidence_score": 0.92
}
```

The backend service must validate all referenced IDs.

---

# AI Input Constraints

AI input data must follow canonical schemas.

Allowed inputs include:

ClothingItem metadata  
Outfit metadata  
Recommendation context  
MediaAsset metadata  

AI must not receive private chat data unless explicitly authorized.

AI must not receive authentication credentials.

---

# AI Output Validation Rules

All AI outputs must pass validation before persistence.

Validation rules:

- referenced entity IDs must exist
- referenced entity IDs must belong to the correct user when applicable
- schema fields must match canonical definitions
- enums must match canonical enum values

If validation fails, AI output must be rejected.

---

# AI Forbidden Behaviors

AI systems must never perform the following actions.

Create new entities  
Modify canonical entity fields directly  
Invent entity identifiers  
Invent schema fields  
Persist data directly to the database  
Access another service's database  
Modify user profiles  
Modify clothing items directly  
Modify marketplace listings  
Generate chat messages

These actions must only be performed by backend services.

---

# AI Hallucination Prevention Rules

AI systems must follow strict hallucination prevention rules.

AI must not:

- invent clothing items
- invent outfits
- invent marketplace listings
- generate non-existent entity IDs
- produce attributes not defined in canonical schema

AI outputs must only reference existing canonical entities.

---

# Backend Validation Responsibility

Backend services must enforce validation before accepting AI outputs.

Validation responsibilities include:

schema validation  
entity existence checks  
ownership verification  
enum validation

AI outputs must never bypass backend validation.

---

# AI Logging Requirements

All AI interactions must be logged.

Logs must include:

- input metadata
- AI output
- validation results
- persistence decisions

AI logs must not store sensitive authentication data.

---

# AI Model Independence

AI systems must not be tied to a specific model implementation.

Examples of acceptable AI providers:

OpenAI  
local ML models  
third-party AI services

The platform must remain model-agnostic.

AI providers may change without modifying canonical schemas.

---

# AI System Architecture Rule

AI systems must be stateless.

AI systems must not maintain internal state about users, outfits, or clothing items.

All state must be stored in backend services.

---

# AI Evolution Rules

When introducing new AI capabilities:

1. update this document
2. review AI safety constraints
3. validate compatibility with canonical schema
4. implement backend validation

AI capabilities must not be introduced without updating this document.

---

# AI Safety Summary

AI systems must always follow these rules.

AI may analyze data.  
AI may suggest results.  

AI must never control persistent data.

Backend services remain the single authority over system state.