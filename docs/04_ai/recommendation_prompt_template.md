# Recommendation Prompt Template

This document defines the prompt template used by the WearHouse recommendation system.

The template describes:

- the structure of inputs sent to the AI model
- the expected intermediate output format
- constraints applied to recommendation generation

This document defines the **LLM prompt format only**.

The authoritative recommendation output contract is defined in:

- docs/04_ai/recommendation_contract.md

The canonical recommendation schema is defined in:

- docs/canonical/canonical_data_schema.md

---

# Purpose

The prompt template ensures that the AI model generates structured and valid outfit recommendations.

The template is designed to:

- minimize hallucination
- restrict output structure
- ensure references to valid clothing items
- maintain compatibility with backend validation

The AI model must follow the constraints defined in this document.

---

# Input Structure

The recommendation model receives structured input from the backend.

Typical input data includes:

- user clothing items
- clothing metadata
- contextual information
- optional recommendation constraints

The backend is responsible for preparing and validating all input data before invoking the AI system.

---

# Clothing Item Input Format

Each clothing item provided to the AI model follows this structure.

    {
      "item_id": "UUID",
      "title": "string",
      "category": "top | bottom | outerwear | dress | shoes | boots | bag | accessory",
      "color": "string",
      "pattern": "string",
      "style_tags": ["string"],
      "season": "string"
    }

The metadata fields follow the schema defined in:

- docs/04_ai/clothing_metadata_schema.md

---

# Context Input

The backend may provide additional context to guide recommendation generation.

Context may include:

- occasion
- season
- weather conditions
- user preference signals
- preferred style

Example context input:

    {
      "occasion": "casual",
      "season": "spring"
    }

Context information is optional but may improve recommendation quality.

---

# Expected Model Output

The AI model generates **intermediate outfit suggestions**.

The output structure is used only within the recommendation pipeline.

Example intermediate output:

    {
      "top_item_id": "item_1",
      "bottom_item_id": "item_2",
      "outer_item_id": "item_3",
      "shoes_item_id": "item_4",
      "reason": "balanced casual outfit"
    }

This structure is an **intermediate model output format**.

It is not the canonical recommendation schema.

The backend will normalize this structure into the canonical `Recommendation` entity.

---

# Output Constraints

The AI model must follow these rules when generating recommendations.

The model must only reference clothing items that appear in the provided input.

The model must not generate new clothing item IDs.

The model must not introduce fields outside the defined structure.

The model must not output clothing combinations that violate category compatibility.

For formal contexts such as `interview`, `meeting`, `work`, `business`, or preferred styles such as `business`,
`formal`, and `classic`, the model must prefer items tagged or titled as business, formal, classic, or minimal.
It must avoid clearly casual-only pieces such as shorts, gym wear, outdoor wear, or street/sport-only items when a more
formal candidate exists.

For rain, snow, chilly, or cold contexts, the model should include one compatible `outerwear` item when the candidate
set contains one.
For temperatures at or below 15°C, the model must not omit compatible `outerwear` when it is available.
For hot contexts above 27°C, the model should avoid `outerwear` unless the occasion explicitly requires it.

---

# Allowed Categories per Outfit

Typical outfit compositions may include:

- one top
- one bottom
- optional outerwear
- optional shoes
- optional accessories

The model may omit optional items when necessary.
Shoes and boots are optional support categories; an otherwise valid outfit must not fail simply because no footwear item
exists in the candidate set.

---

# Hallucination Prevention Rules

The AI model must follow strict hallucination prevention constraints.

The model must not:

- invent clothing items
- generate unknown item IDs
- introduce new schema fields
- produce recommendations referencing items outside the input list

All generated outputs will be validated by the backend before acceptance.

---

# Backend Normalization

The backend converts intermediate AI outputs into canonical recommendation objects.

The canonical schema is defined in:

- docs/canonical/canonical_data_schema.md

The backend performs the following tasks:

- verifying item IDs
- validating item ownership
- converting slot-based output into a list of clothing item IDs
- attaching recommendation metadata
- generating recommendation identifiers

Intermediate model outputs must never be stored directly.

---

# Prompt Design Guidelines

The prompt used by the AI model should:

- clearly list available clothing items
- include relevant metadata
- specify output format requirements
- enforce strict output constraints

Prompt construction principles are described in:

- docs/04_ai/prompt_design.md

---

# Summary

The recommendation prompt template ensures that AI-generated outfit suggestions follow strict system constraints.

The template guarantees that:

- AI outputs remain structured
- hallucination is minimized
- recommendation generation remains compatible with backend validation

All recommendation prompts must follow the template defined in this document.
