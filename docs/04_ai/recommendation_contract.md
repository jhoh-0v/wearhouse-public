# Recommendation Contract

This document defines the authoritative contract for recommendation generation in the WearHouse platform.

The contract specifies:

- the canonical recommendation output format
- validation rules
- normalization rules for model outputs
- feedback signals used for preference learning

All recommendation outputs used by the system must follow the rules defined in this document.

---

# Authoritative Schema Source

The canonical recommendation entity is defined in:

docs/canonical/canonical_data_schema.md

All persisted recommendations and all API responses must conform to that schema.

This document defines additional behavioral rules for how recommendations are produced and validated.

---

# Recommendation Output Model

Recommendations represent AI-generated outfit suggestions for a specific user.

A recommendation must reference only existing ClothingItem entities owned by the user.

Recommendations must never introduce new clothing items.

For v1 Recommendation Core, recommendation generation is limited to:

- `recommendation_type = outfit_suggestion`

---

# Canonical Recommendation Structure

The canonical structure of a recommendation is defined by the `Recommendation` entity.

Key fields include:

- id
- user_id
- recommendation_type
- context
- recommended_item_ids
- rationale
- confidence_score
- status
- generated_at

The canonical schema definition must always be used as the authoritative structure.

---

# Model Output Normalization

AI models may produce intermediate output formats during recommendation generation.

Examples include slot-based outfit structures such as:

- top_item_id
- bottom_item_id
- outer_item_id
- shoes_item_id

These formats are considered **internal model output formats**.

They are not authoritative system contracts.

Before storing a recommendation or returning it through an API response, the backend must normalize model outputs into the canonical `Recommendation` entity format.

---

# Backend Validation Rules

Before a recommendation is accepted by the system, the backend must validate the following:

1. All referenced clothing item IDs exist.
2. All referenced clothing items belong to the requesting user.
3. All referenced clothing items are currently available for recommendation.
4. Clothing items linked to non-removed marketplace listings are unavailable for recommendation.
5. No duplicate clothing items appear in the recommendation.
6. `recommended_item_ids` contains one or more items.
7. `excluded_item_ids`, when provided, contain only existing ClothingItem IDs owned by the requesting user.
8. `excluded_item_ids`, when provided, do not contain duplicates.
9. `source_outfit_id`, when provided, references an existing Outfit owned by the requesting user.
10. `source_post_id`, when provided, references a Post visible to the requesting user.
11. Source post references may be used as style context only and must not expand the allowed output item set.
12. `source_marketplace_item_id`, when provided, references an active MarketplaceItem and is used only as a fixed styling context.
13. Source marketplace references must not expand the allowed output item set; outputs must still contain only authenticated-user ClothingItem IDs.
14. All fields follow the canonical schema definition.

If validation fails, the recommendation must be rejected.

---

# Recommendation Storage Rules

Recommendations may be stored for the following purposes:

- recommendation history
- user preference learning
- recommendation quality evaluation

All stored recommendation records must use the canonical `Recommendation` entity format.

Intermediate model outputs must never be stored directly.

---

# Recommendation Feedback

User feedback on recommendations is used to improve the recommendation system.

Feedback is stored as the `RecommendationFeedback` entity defined in the canonical schema.

Supported feedback types include:

- like
- dislike
- neutral

Feedback signals may be used for:

- preference learning
- recommendation ranking adjustments
- model evaluation

For v1 Recommendation Core:

- feedback may only be submitted for a `Recommendation` owned by the authenticated user
- feedback is idempotent per `recommendation_id` and authenticated user
- repeated feedback submission updates the existing `RecommendationFeedback.feedback_type` instead of creating a duplicate record

---

# AI Safety Constraints

AI models generating recommendations must follow these constraints:

AI must not generate clothing items that do not exist.

AI must only reference clothing items present in the user's closet.

When a visible community post is used as source context, AI must still only reference clothing items from the requesting user's available closet.

When an active marketplace listing is used as fixed source context, AI must recommend only complementary items from the requesting user's available closet and must not return the marketplace listing's ClothingItem ID.

AI must not introduce undefined schema fields.

AI must not modify canonical entity structures.

All AI outputs must pass backend validation before being accepted.

---

# Summary

The recommendation system operates under the following contract:

- canonical schema defines the authoritative data structure
- backend validation enforces system constraints
- v1 recommendation generation is limited to `outfit_suggestion`
- AI model outputs are normalized before storage
- user feedback supports continuous learning

All AI-generated recommendations must comply with this contract.
