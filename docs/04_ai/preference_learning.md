# Preference Learning System

This document describes the preference learning system used in the WearHouse platform.

The preference learning system improves recommendation quality by learning from user feedback on generated outfit recommendations.

The system analyzes feedback signals to better understand user style preferences.

This document explains how feedback is collected and used to improve future recommendations.

---

# Purpose

The preference learning system allows the platform to adapt recommendations to each user's personal style.

Without preference learning, recommendations would rely only on static compatibility rules.

Preference learning enables the system to:

adapt to user taste  
improve recommendation ranking  
learn long-term user style patterns  
improve overall recommendation quality

---

# Feedback Collection

Users may provide feedback on generated recommendations.

Feedback signals are associated with a specific recommendation record.

Feedback data is stored using the canonical entity defined in:

docs/canonical/canonical_data_schema.md

The `RecommendationFeedback` entity records user responses to recommendations.

---

# Feedback Types

The system supports the following feedback types.

like  
dislike  
neutral

These feedback signals represent the user's evaluation of the recommended outfit.

Additional feedback signals must not be introduced without updating the canonical schema.

---

# Feedback Processing

When feedback is received, the backend records the feedback event.

The preference learning system processes feedback data to update internal preference models.

This may include:

adjusting recommendation ranking signals  
learning preferred clothing combinations  
detecting disliked clothing patterns  
learning seasonal preferences

Feedback processing may occur asynchronously.

For Recommendation Core v1, feedback may also be used synchronously as a transient ranking signal during candidate
selection. This allows recent likes, dislikes, and neutral responses to influence candidate ordering without adding new
canonical feedback fields.

The system must not infer additional feedback dimensions such as situation fit, coordination quality, or personal style
preference unless those dimensions are added to the canonical schema first.

---

# ML Core v1

ML Core v1 is limited to offline preference-ranking and outfit-compatibility experiments that use existing canonical
data or approved external outfit datasets as local training/evaluation inputs.

Allowed inputs:

- `Recommendation.recommended_item_ids`
- `Recommendation.context`
- `RecommendationFeedback.feedback_type`
- referenced `ClothingItem` metadata

Allowed supplemental external inputs for cold-start compatibility training:

- public or academic outfit datasets with documented license terms
- outfit-level compatible/incompatible labels
- item category names or IDs that can be mapped to WearHouse Clothing Category enum values
- item names or descriptions used only for local tag/category normalization

External outfit datasets are not canonical WearHouse data.
Raw external datasets must not be committed to the repository.
Raw external datasets must stay under ignored local paths such as `ai/.local_data/`.
Derived model artifacts may be committed only when the dataset license permits derived artifacts and the artifact does
not expose raw user-generated outfit records, raw images, or non-canonical fields.

For Recommendation ML Core v1, the approved external cold-start dataset is:

- Polyvore outfit compatibility data from `xthan/polyvore-dataset`, subject to its repository license and citation notes

External labels must be normalized into internal training examples before model training.
External categories must be mapped into:

- `top`
- `bottom`
- `outerwear`
- `dress`
- `shoes`
- `bag`
- `accessory`

External labels or categories that cannot be mapped safely must be skipped.

Allowed feedback labels are only:

- `like`
- `dislike`
- `neutral`

ML Core v1 must not introduce new feedback dimensions such as situation fit, coordination quality, or personal style
preference.

The first implementation may generate synthetic local training examples to test ranking behavior without calling paid
AI APIs.
Synthetic training data must represent a documented simulated user preference policy.
It must not be treated as real user data.

The local training pipeline may produce a deployable weight artifact used by recommendation ranking.
That artifact is an internal model/configuration artifact, not a canonical entity.
It must not add fields to `User`, `ClothingItem`, `Recommendation`, or `RecommendationFeedback`.

Offline retraining workflow for Recommendation ML Core v1:

1. Collect canonical feedback data from `Recommendation`, `RecommendationFeedback`, and referenced `ClothingItem` records.
2. Convert each feedback record into item-level ranking examples using only canonical recommendation context and clothing metadata.
3. Train a local feature-weight ranking model.
4. Write a JSON weight artifact containing only learned feature weights, aggregate counts, and validation metrics.
5. Configure the backend to read the generated artifact through environment-backed preference-learning settings.

The retraining pipeline may combine real canonical feedback examples with a synthetic cold-start prior when the feedback
dataset is small. Synthetic examples must remain documented simulated preference data and must not be presented as real
user feedback.

The retraining artifact must not include raw user IDs, raw recommendation records, raw clothing item records, personal
measurements, media URLs, or generated images. Only aggregate training metadata and feature weights may be stored.

Backend usage rules:

- learned weights may adjust candidate ranking before AI recommendation generation
- learned outfit-compatibility weights may adjust the transient compatibility score after hard category validation
- learned or configured style-prior weights may adjust ranking when the request includes the existing nullable
  `Recommendation.context.preferred_style` field
- learned weights are transient ranking signals only
- learned scores must not be persisted as new entity fields
- learned scores must not be added to API responses
- style-prior weights must use the documented `style_tags` vocabulary and must not introduce new style fields on
  `User` or any other canonical entity
- learned scores must not allow invalid outfit skeletons, duplicate core categories, support-only outfits, unknown
  clothing IDs, or ownership violations to pass validation
- if the learned-weight artifact is unavailable, recommendation generation must continue using deterministic ranking

Operational rules:

- retraining may be run manually during development
- retraining may be automated by infrastructure as a scheduled offline job
- retraining must not run inside a user request path
- a newly generated artifact must be validated before enabling it in the backend
- enabling or replacing an artifact must be reversible by disabling preference-learning environment settings

Style-prior behavior for Recommendation Core v1:

- onboarding or recommendation UI may collect a controlled preferred-style selection from the documented v1 style
  vocabulary
- the selected value may be sent only through the existing `preferred_style` recommendation context field
- the selection is a cold-start ranking prior, not a persisted user preference profile
- explicit recommendation feedback should outweigh the onboarding prior over time

Runtime configuration for ML Core v1 may use environment-backed backend settings such as:

- `RECOMMENDATION_PREFERENCE_LEARNING_ENABLED`
- `RECOMMENDATION_PREFERENCE_WEIGHTS_PATH`
- `RECOMMENDATION_PREFERENCE_SCORE_MULTIPLIER`
- `RECOMMENDATION_COMPATIBILITY_LEARNING_ENABLED`
- `RECOMMENDATION_COMPATIBILITY_WEIGHTS_PATH`
- `RECOMMENDATION_COMPATIBILITY_SCORE_MULTIPLIER`

The default runtime behavior must keep preference-learning weights disabled unless explicitly configured.

Production user-specific model storage, embedding storage, model registry entities, experiment tracking entities, and
new preference profile fields are outside ML Core v1.
Those capabilities require canonical schema and API review before implementation.

---

# Relationship with Recommendation System

The preference learning system interacts with the recommendation system.

The workflow typically follows this pattern.

Recommendation generated  
User views recommendation  
User provides feedback  
Feedback stored  
Preference model updated  
Future recommendations adjusted

The recommendation generation process is described in:

docs/04_ai/recommendation_pipeline.md

---

# Learning Signals

Preference learning may analyze the following signals.

explicit feedback signals  
historical recommendation outcomes  
user clothing usage patterns

These signals help the system learn long-term style preferences.

---

# Backend Responsibilities

The backend is responsible for:

storing recommendation feedback  
ensuring feedback references valid recommendation IDs  
providing feedback data to learning systems  
maintaining data integrity

AI systems do not write feedback data directly.

---

# Safety Constraints

The preference learning system must follow strict safety constraints.

Feedback must reference valid recommendation records.

Learning models must not modify canonical entity schemas.

AI systems must not create new feedback types outside the canonical schema.

All feedback processing must follow rules defined in:

docs/governance/ai_hallucination_prevention.md

---

# Model Independence

Preference learning algorithms may evolve over time.

Different learning approaches may be used, including:

ranking adjustment  
collaborative filtering  
embedding-based similarity

Regardless of the model used, the system must respect the feedback contract defined by the canonical schema.

---

# Summary

The preference learning system continuously improves recommendation quality using user feedback.

The system ensures that:

user preferences are learned over time  
recommendation ranking improves  
personal style patterns are recognized

All preference learning processes must follow the rules defined in this document.
