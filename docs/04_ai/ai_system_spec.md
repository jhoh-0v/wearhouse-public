# AI System Specification

This document defines the top-level specification for AI systems used in the WearHouse platform.

It describes:

- the responsibilities of AI systems
- the major AI components used by the platform
- interaction rules between AI systems and backend services
- validation rules for AI outputs
- safety constraints for AI-assisted development

This document acts as the primary reference for all AI-related functionality.

---

# Scope of This Document

This document defines the **structure and responsibilities of the AI layer**.

This document does not define:

- canonical data schemas
- API request/response formats
- service ownership rules
- infrastructure deployment

Those specifications are defined in the following documents:

- `docs/canonical/canonical_data_schema.md`
- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`

---

# AI System Responsibilities

The AI layer provides intelligent capabilities for the WearHouse platform.

AI systems are responsible for:

- analyzing clothing images
- generating outfit recommendations
- learning user style preferences
- generating virtual try-on visualizations

AI systems must operate under strict validation and safety rules defined in this repository.

---

# AI System Components

The WearHouse AI layer includes the following major components.

## Clothing Analysis System

The clothing analysis system extracts structured metadata from clothing images.

Responsibilities include:

- clothing category detection
- color identification
- pattern recognition
- style tag generation
- seasonal suitability estimation

The metadata schema used by clothing analysis is defined in:

`docs/04_ai/clothing_metadata_schema.md`

---

## Recommendation System

The recommendation system generates outfit suggestions for users.

Responsibilities include:

- selecting compatible clothing items
- generating outfit combinations
- ranking candidate recommendations
- adapting recommendations using preference learning

Recommendation output rules are defined in:

`docs/04_ai/recommendation_contract.md`

Recommendation generation processes are described in:

`docs/04_ai/recommendation_pipeline.md`

---

## Preference Learning System

The preference learning system updates recommendation behavior based on user feedback.

Responsibilities include:

- learning user style preferences
- adjusting recommendation ranking
- improving long-term personalization

Preference learning uses feedback signals defined in:

`docs/04_ai/recommendation_contract.md`

Additional learning logic is described in:

`docs/04_ai/preference_learning.md`

---

## Virtual Try-On System

The virtual try-on system generates visual previews of outfits.

Responsibilities include:

- combining clothing images with user body models
- generating outfit visualizations
- producing media assets for preview

Virtual try-on processing is described in:

`docs/04_ai/virtual_tryon_system.md`

---

# AI System Interaction Model

AI systems operate as backend-invoked services.

AI systems must not be accessed directly by client applications.

All AI interactions follow this flow:

Mobile Application  
→ Backend API  
→ Backend Service  
→ AI Service  
→ Backend Validation  
→ Database Storage  
→ API Response

AI systems must never bypass backend validation.

---

# AI Output Validation

All AI-generated outputs must be validated before being accepted by the system.

The backend is responsible for validating:

- schema correctness
- referenced entity IDs
- user ownership constraints
- canonical schema compliance

Invalid AI outputs must be rejected.

---

# AI Quality Readiness

Before claiming that the AI layer is ready for release-level validation, local quality gates must summarize the major
AI capabilities together rather than relying on isolated smoke checks.

The readiness summary should include:

- person-worn clothing detection and crop readiness across all canonical recognition categories
- recommendation scorecard coverage for situation, weather, preferred style, excluded items, and feedback-sensitive
  robustness cases
- virtual try-on garment preparation readiness, including positive product-like references and blocked ambiguous
  person-worn crops such as truncated garments or footwear crops that cannot preserve boot shaft evidence
- local closet-shaped smoke coverage that verifies representative authenticated-user closet items can flow through
  recommendation evaluation and virtual try-on preparation decisions without calling paid AI providers
- actual-photo smoke coverage when local QA artifacts are available, including recognition upload results generated from
  real clothing photos, recommendation checks over the resulting closet-shaped metadata, metadata-perturbation
  robustness checks, and optional generated virtual-try-on media artifact validation with basic nonblank and
  visual-detail checks

Actual-photo recognition upload results must be generated from image pixels only.
Local QA metadata such as `expected_category`, source filenames, source dataset labels, or product titles may be stored
in the report for validation and traceability, but must not be passed into the analyzer that predicts category, color,
season, style tags, subtype, or try-on slot.
Actual-photo smoke reports should record whether category hints were used so release evidence cannot accidentally pass
by copying manifest expectations into predicted fields.

Actual-photo smoke checks may use a small local QA set, but their default recognition thresholds should still reflect
the release-quality direction: at least 95% overall category accuracy and at least 90% category accuracy for every
category represented in the smoke set.
Small smoke sets do not replace the larger held-out person-worn readiness gate, but they must surface weak categories
such as outerwear or boot-like footwear instead of hiding them behind a high overall score.

The summary is an AI-internal quality artifact.
It must not create canonical fields, database columns, API response fields, or user-facing quality labels.
Raw dataset images and generated intermediate images must remain outside the repository unless redistribution is
explicitly allowed.

For service-grade AI readiness, the local quality summary must be treated as necessary but not sufficient.
A separate AI-internal service readiness summary should distinguish:

- offline quality gates that can run without paid provider calls
- fresh current-provider smoke evidence for clothing analysis, recommendation generation, and virtual try-on generation
- local CPU-safe training or evaluation runtime availability
- optional GPU training-runtime readiness, including ROCm or Windows DirectML evidence when available

Dry-run provider plans are useful for cost control, but they must not be treated as evidence that the currently
configured paid providers are healthy.
GPU readiness failures must be reported separately from recommendation or recognition quality so the system can keep
using CPU-safe evaluation gates while a developer fixes local hardware, driver, or runtime issues.

---

# AI Data Access Rules

AI systems may receive structured inputs from backend services.

These inputs may include:

- clothing metadata
- user closet contents
- recommendation history
- contextual information

AI systems must not access databases directly.

All required data must be provided by backend services.

---

# AI Safety Rules

AI systems must follow the safety constraints defined in:

`docs/governance/ai_hallucination_prevention.md`

Key safety rules include:

AI must not generate entities that do not exist.

AI must not introduce fields outside canonical schemas.

AI must not bypass backend validation.

AI must not modify canonical entity definitions.

---

# AI Model Usage

AI models used by the system must follow policies defined in:

`docs/04_ai/model_usage_policy.md`

This includes rules for:

- model selection
- external model usage
- output validation
- system integration

---

# AI Document Structure

The AI specification layer is organized as follows.

Core AI specification:

- `ai_system_spec.md`

AI capability specifications:

- `clothing_analysis.md`
- `recommendation_system.md`
- `virtual_tryon_system.md`

AI pipeline documentation:

- `recommendation_pipeline.md`

AI contracts:

- `recommendation_contract.md`
- `clothing_metadata_schema.md`

AI learning systems:

- `preference_learning.md`

AI prompt design:

- `prompt_design.md`
- `recommendation_prompt_template.md`

AI operational policies:

- `model_usage_policy.md`

---

# AI System Evolution

Changes to AI systems must follow the documentation-first workflow.

The recommended process is:

1. update AI documentation
2. update AI contracts if necessary
3. update canonical schema if required
4. update backend validation rules
5. update model pipelines
6. implement system changes

Documentation must always be updated before implementation.

---

# Summary

The WearHouse AI system provides intelligent capabilities while maintaining strict system constraints.

The AI layer is governed by:

- canonical data schemas
- recommendation output contracts
- backend validation rules
- hallucination prevention policies

All AI systems must comply with the rules defined in this specification.
