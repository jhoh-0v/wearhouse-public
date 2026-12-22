# Recommendation Pipeline

This document describes the pipeline used to generate outfit recommendations in the WearHouse platform.

The recommendation pipeline defines the sequence of processing steps used to produce validated recommendations for a user.

The authoritative recommendation output contract is defined in:

- docs/04_ai/recommendation_contract.md

The canonical schema for stored recommendations is defined in:

- docs/canonical/canonical_data_schema.md

This document focuses only on the **processing flow** of recommendation generation.

---

# Pipeline Overview

The recommendation pipeline consists of the following stages:

1. user context loading
2. candidate clothing selection
3. AI recommendation generation
4. backend validation
5. canonical normalization
6. recommendation persistence
7. API response generation

Each stage has clearly defined responsibilities.

---

# Stage 1 — User Context Loading

The backend loads the data required to generate recommendations.

This includes:

- user clothing items
- optional source outfit owned by the authenticated user
- optional visible source post used as style context
- optional active marketplace listing used as fixed styling context
- clothing metadata
- historical recommendation data
- preference signals

All loaded data must follow canonical schemas defined in:

- docs/canonical/canonical_data_schema.md

Clothing metadata attributes follow:

- docs/04_ai/clothing_metadata_schema.md

---

# Stage 2 — Candidate Clothing Selection

The backend selects a subset of clothing items that may be used for recommendation generation.

Selection criteria may include:

- clothing category
- seasonal suitability
- color compatibility
- style tags
- previous recommendation history

For Recommendation Core v1, clothing items linked to non-removed marketplace listings must be removed from the
candidate set before AI generation. This includes `draft`, `active`, `reserved`, and `sold` marketplace listings.
Only marketplace listings with `status = removed` release the referenced clothing item back into the recommendation
candidate pool.

This step reduces the number of clothing combinations the AI system must evaluate.

For Recommendation Core v1, candidate selection may apply deterministic compatibility scoring before invoking the AI
engine. Compatibility scoring may consider:

- documented category combinations
- seasonal suitability
- weather context
- color coordination
- style tag overlap
- clothing title cues such as shorts, blazer, suit, sneaker, or boot
- recent feedback signals

Compatibility scores are transient ranking signals only.
They must not be persisted as canonical entity fields or returned as API response fields.

When `style_tags` are sparse or missing, candidate ranking and compatibility scoring may derive conservative transient
style signals from existing clothing `title` metadata.
These derived signals must not be persisted and must not create new canonical tags or fields.

When ML Core v1 preference weights are configured, candidate selection may add the learned preference score to the same
transient ranking step.
When `preferred_style` is provided, candidate selection and compatibility scoring may apply a style-prior overlay using
the existing clothing `title` and `style_tags` metadata.
When the context is formal, business, interview, meeting, or work, candidate ranking and validation should strongly
prefer formal, business, classic, and minimal signals and reject clearly casual-only combinations such as shorts or
sport-only outfits when they conflict with the requested context. Clearly casual formal-context blockers include shorts,
t-shirts, hoodies, training wear, sandals, slippers, and sport-only items unless future documented policy explicitly
allows them for a specific context.
For other explicit occasions, backend validation should reject combinations that are dominated by clearly incompatible
style signals when the outfit contains no matching occasion or preferred-style signal. Exercise contexts should not
accept formal, business, or date-dominant outfits without sporty or outdoor signals. Date contexts should not accept
sporty or outdoor-dominant outfits without date, classic, minimal, or formal signals. Travel contexts should not accept
formal or business-dominant outfits without casual, outdoor, or sporty signals unless the requested preferred style
itself supplies a compatible business/formal signal. School contexts should not accept formal or date-dominant outfits
without casual, minimal, or street signals.
For travel, trip, or weekend contexts, candidate ranking and deterministic compatibility scoring should favor practical
support items such as travel, crossbody, backpack, outdoor, or casual bags and walking-friendly footwear when those
items exist in the user's available closet. Generic classic, formal, or date-oriented support items should not outrank
clear travel-ready items for travel contexts unless the requested preferred style explicitly calls for them.
When weather context indicates cold or chilly conditions, or rain/snow with low temperature, candidate ranking should
favor compatible `outerwear`. If a compatible `outerwear` candidate exists and an AI output omits it for a cold-weather
context, backend validation may reject that intermediate output so the deterministic fallback can produce a safer
weather-aware combination.
When `source_marketplace_item_id` is present, the referenced active marketplace clothing item is treated as already
included in the outfit during ranking and compatibility validation. Candidate ranking should favor complementary
authenticated-user closet items and avoid duplicate visual slots against the marketplace source item. The marketplace
source item must not be added to the candidate output set and must not appear in `recommended_item_ids`.
If an intermediate AI output fails deterministic compatibility validation, the backend may attempt a deterministic
fallback from the already validated candidate set before returning a recommendation-generation failure. The fallback must
still pass all canonical item-reference checks and hard outfit skeleton validation.
When ML Core v1 outfit-compatibility weights are configured, backend validation may add the learned compatibility score
to the deterministic compatibility score after hard category skeleton checks pass.
The learned score may use only existing recommendation context, feedback, clothing metadata defined in canonical
schemas, and approved local external outfit dataset-derived compatibility features documented in
`docs/04_ai/preference_learning.md`.
The learned score must not create new request fields, response fields, persisted columns, or canonical entities.
If the learned-weight artifact is disabled or unavailable, the pipeline must continue with deterministic compatibility
ranking.
Preference-weight artifacts are trained offline from canonical feedback snapshots or database reads. They are loaded
only as transient ranking configuration and must not be recomputed inside recommendation request handling.
Offline recommendation quality gates should include context-incompatible metadata perturbations, such as replacing a
formal-context item's title and style signals with shorts, t-shirt, training, sandal, or slipper cues. This ensures that
scorecards catch regressions where a recommendation appears structurally valid but conflicts with the requested occasion,
weather, or preferred style.

---

# Stage 3 — AI Recommendation Generation

The backend sends candidate clothing data to the AI recommendation engine.

The AI system generates candidate outfit combinations.

AI-generated outputs may use internal intermediate formats.

Example intermediate model output (illustrative only):

    {
      "top_item_id": "550e8400-e29b-41d4-a716-446655440001",
      "bottom_item_id": "550e8400-e29b-41d4-a716-446655440002",
      "outer_item_id": "550e8400-e29b-41d4-a716-446655440003",
      "shoes_item_id": "550e8400-e29b-41d4-a716-446655440004",
      "reason": "balanced casual outfit"
    }

These outputs are considered **intermediate model outputs**.

They are not authoritative system data structures.

Intermediate model outputs must never be stored directly.

---

# Stage 4 — Backend Validation

The backend validates AI-generated outputs.

Validation includes:

- verifying that clothing item IDs exist
- verifying that clothing items belong to the requesting user
- verifying that clothing items are not linked to non-removed marketplace listings
- verifying that `excluded_item_ids`, when provided, belong to the requesting user
- verifying that `excluded_item_ids`, when provided, do not contain duplicates
- verifying that `source_outfit_id`, when provided, belongs to the requesting user
- verifying that `source_post_id`, when provided, is visible to the requesting user
- verifying that `source_marketplace_item_id`, when provided, references an active marketplace listing
- verifying that source post clothing references do not become allowed recommendation outputs unless they belong to the requesting user
- verifying that marketplace source clothing references do not become allowed recommendation outputs unless they are also present as authenticated-user recommendation candidates
- checking category compatibility
- rejecting combinations that do not satisfy the minimum outfit skeleton
- preventing duplicate items
- ensuring `recommended_item_ids` contains one or more items

Invalid recommendations must be rejected.
Learned ML compatibility scores must not override hard validation failures.

The minimum outfit skeleton for Recommendation Core v1 is:

- top + bottom, optionally with outerwear, shoes, bag, or accessory
- dress, optionally with outerwear, shoes, bag, or accessory
- a single primary garment only when the available closet is sparse and no full skeleton can be produced

Combinations made only of support categories such as shoes, bag, accessory, or outerwear are invalid.
Combinations that include duplicate core categories in one recommendation are invalid.
Shoes and boots are optional and must not be required for a valid recommendation.

---

# Stage 5 — Canonical Normalization

Validated AI outputs are converted into the canonical `Recommendation` entity format.

The canonical schema is defined in:

- docs/canonical/canonical_data_schema.md

Normalization may include:

- converting slot-based outputs into a list of clothing item IDs
- assigning recommendation metadata such as occasion and season
- generating recommendation identifiers
- attaching confidence scores
- assigning `recommendation_type = outfit_suggestion` for v1 generation

Intermediate AI output formats must not be persisted.

Only canonical recommendation objects may be stored.

---

# Stage 6 — Recommendation Persistence

After normalization, the backend may store the recommendation.

Stored recommendations may be used for:

- recommendation history
- preference learning
- recommendation evaluation

All stored records must follow the canonical `Recommendation` schema.

---

# Stage 7 — API Response Generation

The backend returns recommendations through the API layer.

All responses must follow the API contract defined in:

- docs/canonical/api_contract.md

Recommendation responses must contain canonical recommendation objects.

Intermediate AI output structures must never appear in API responses.

---

# Pipeline Constraints

The recommendation pipeline must enforce the following rules.

Recommendations must only reference clothing items owned by the user.

When `source_outfit_id` is provided, it must reference an outfit owned by the user.

When `source_post_id` is provided, it must reference a post visible to the user and may only influence style context.

When `source_marketplace_item_id` is provided, it must reference an active MarketplaceItem and may only influence fixed-item context.

When `excluded_item_ids` are provided, they must reference clothing items owned by the user and must not contain duplicates.

AI must not generate clothing items that do not exist.

For v1, generated `recommended_item_ids` must contain one or more unique authenticated-user clothing item IDs.

Intermediate model outputs must not be stored.

All recommendation outputs must be normalized into canonical schema format.

Backend validation must occur before persistence.

---

# AI Safety Rules

The recommendation pipeline must follow AI safety rules defined in:

- docs/governance/ai_hallucination_prevention.md

These rules ensure that AI-generated outputs do not violate system constraints.

---

# Summary

The recommendation pipeline ensures safe and consistent AI-assisted outfit generation.

The pipeline guarantees that:

- AI outputs are validated
- canonical schemas are enforced
- user data integrity is preserved
- v1 recommendation generation returns `outfit_suggestion` results only
- recommendation results remain consistent

All recommendation generation must follow the pipeline defined in this document.
