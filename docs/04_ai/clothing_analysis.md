# Clothing Analysis System

This document describes the clothing analysis system used in the WearHouse platform.

The clothing analysis system extracts structured metadata from clothing images uploaded by users.

The extracted metadata is used for:

- closet organization
- recommendation generation
- preference learning
- clothing search and filtering

This document explains the purpose and behavior of the clothing analysis system.

The authoritative clothing metadata schema is defined in:

docs/04_ai/clothing_metadata_schema.md

---

# Purpose

The clothing analysis system converts raw clothing images into structured metadata.

This process enables the platform to understand clothing characteristics that are important for outfit generation and wardrobe organization.

Without structured metadata, AI recommendation systems cannot reliably combine clothing items into outfits.

---

# System Responsibilities

The clothing analysis system performs the following tasks.

Detect clothing category  
Identify dominant clothing color  
Assign style tags  
Estimate seasonal suitability

The system produces structured attributes that describe the clothing item.

These attributes are stored as clothing metadata in the system.

For Recognition Core v1, automatic analysis is limited to:

- category detection
- dominant color recognition from the cropped or masked clothing region
- seasonal suitability estimation
- style tag assignment from the controlled v1 vocabulary

Automatic image-based material and pattern inference is out of scope for Recognition Core v1.
The canonical fields remain nullable and may be populated only by validated user input, manual correction, or a later
documented recognition specification.

---

# Input Data

The clothing analysis system receives the following inputs.

Clothing image uploaded by the user  
Optional user-provided metadata

Images are provided through the backend after being stored in the media storage system.

The AI system does not interact directly with client applications.

---

# Metadata Extraction

The AI model analyzes the clothing image and generates metadata attributes.

Examples of extracted attributes include:

category  
color  
style tags  
season

The full metadata specification is defined in:

docs/04_ai/clothing_metadata_schema.md

The clothing analysis system must follow that schema.

When a user image contains multiple garments, the recognition pipeline must identify item-level regions before metadata
extraction.
Color and style analysis should be performed on each clothing item crop, not on the full original image.
Bounding boxes may be used for the initial crop, but segmentation masks are preferred when available because they reduce
background and skin-color contamination.
Closet upload workflows may apply deterministic image normalization before storage and analysis to remove obvious
phone-capture UI, empty borders, and non-garment whitespace. This preprocessing is part of backend-controlled upload
orchestration and must not create persistent crop metadata or non-canonical API response fields. If preprocessing cannot
confidently isolate a useful item region, the workflow must fall back to the original validated image.

For backend-integrated Recognition Core v1, the clothing analysis provider is selected by runtime configuration.
The default local provider is a deterministic fallback intended for offline development and lightweight tests.
When `CLOTHING_ANALYSIS_PROVIDER=openai`, the backend may invoke an OpenAI vision-capable model through the existing
backend-controlled upload workflow.

The OpenAI provider must:

- receive the uploaded image only through the backend
- return structured output constrained to `category`, `color`, `season`, `style_tags`, and optional `brand`
- use the controlled category, color, season, and style vocabulary defined in `docs/04_ai/clothing_metadata_schema.md`
- classify visible layer-over-top registration targets such as waistcoats, vests, jackets, coats, blazers, and cardigans
  as `outerwear` when they are the dominant item, even if an inner shirt is also visible
- classify booties, ankle boots, heeled boots, lace-up boots, and higher-shaft footwear as `boots`; `boots` is a
  canonical category and must not be emitted as a style tag
- leave `material` and `pattern` unset for automatic image recognition
- allow user-provided `category` or `season` request values to override model suggestions
- rely on backend validation before any `ClothingItem` is persisted

OpenAI provider errors must not create partial clothing records.
If metadata validation fails, the upload follows the existing Closet Upload Core v1 failure behavior.

---

# Recognition Dataset Core v1

Recognition Core v1 may use external public or academic fashion datasets to improve clothing detection, crop quality,
category mapping, and metadata normalization.

Allowed dataset uses:

- training or evaluating clothing item detection and crop extraction
- mapping external clothing categories into canonical WearHouse categories
- evaluating crop or segmentation quality
- evaluating normalized color extraction
- testing closed-vocabulary style tag assignment

External dataset use must follow these rules:

- dataset license and usage restrictions must be checked before download, training, or redistribution
- raw external datasets must not be committed to the repository
- derived artifacts must not contain user data or copyrighted source images unless redistribution is explicitly allowed
- external labels must be normalized into the Recognition Core v1 vocabulary before backend persistence
- external dataset categories, attributes, masks, bounding boxes, confidence values, and raw labels are transient training
  or evaluation data only
- external dataset fields must not become canonical entity fields unless the canonical schema is updated first

If external labels cannot be safely mapped to canonical `category`, Recognition Core v1 must exclude those samples from
training or send them to manual review instead of inventing new categories.

Recognition Core v1 may train a local category-classification artifact from normalized external labels.
This artifact is an AI-internal model artifact only.
It may use cropped clothing image embeddings as input and may output only the canonical v1 `category` values.
Local category-classification artifact training should default to a CPU-safe linear probe that does not require an
accelerated tensor runtime. GPU-backed training may be used only for deliberate local experiments when the developer
explicitly opts in through the relevant training command or environment configuration.
The classifier training entry point must also default its embedding-generation model loads to CPU so that a direct
training command cannot unexpectedly saturate or destabilize a developer GPU. CUDA or auto device selection may be used
only when explicitly selected by a developer for a deliberate local experiment.
The artifact must not introduce new persisted fields, subcategories, confidence columns, API response fields, or database
schema changes.
Raw source images and downloaded dataset files must remain outside the repository, for example under `ai/.local_data/`.
Any checked-in derived artifact must include dataset source, license, category mapping summary, and validation metrics.
When a learned category artifact is enabled, Recognition Core v1 should use it conservatively with the existing
closed-vocabulary vision scores instead of blindly replacing the baseline classifier. For example, footwear/boots
resolution may remain with the stronger zero-shot footwear signal while the learned artifact corrects high-confidence
`outerwear` versus `top` boundary cases.
If product-shot data degrades person-worn recognition quality, Recognition Core v1 may train and evaluate a local
manifest-only classifier from approved item-level person-worn crops. Such an artifact is still AI-internal and must
remain disabled until it improves the held-out recognition pipeline evaluation.
Once enabled, it must still be treated as a conservative assistive signal until it satisfies the production gate below.
The current promoted development artifact improves the local cropped Fashionpedia held-out split from 278/350 to 293/350
category-correct examples, but it is not yet production-grade.

Recognition Core v1 may also compute transient fine-grained recognition hints for AI quality control, recommendation
ranking, crop preparation, and virtual try-on prompt preparation.
Allowed transient hints include:

- `subtype`, such as sneaker, loafer, sandal, ankle boot, coat, blazer, cardigan, jeans, skirt, romper, tote bag, scarf, or belt
- `tryon_slot_hint`, such as upper body, lower body, outer layer, full body, low footwear, high-shaft footwear, or carried item
- crop, mask, segmentation, source-class, confidence, quality, and review flags

These hints are AI-internal outputs only.
They must not be persisted as canonical `ClothingItem` fields, must not be returned as canonical API response fields,
and must not be exposed as user-facing style tags unless the canonical schema and API contract are updated first.
For example, the pipeline may classify a footwear crop as a high-shaft footwear input for virtual try-on, but clients
must still display that item within the shoes category according to the current user-facing category rule.

Production readiness for category recognition requires a held-out evaluation manifest, not only a small smoke set.
Before running model inference, the held-out manifest should be audited without model loading to verify local image file
availability, canonical category coverage, source/license notes, duplicate item rows, and optional subtype or try-on slot
expectation coverage.
When source annotations include segmentation polygons, evaluation manifests should prefer masked item crops on a neutral
background over raw bounding-box crops.
Evaluation manifests should also record transient crop-quality metadata, such as crop dimensions, mask coverage, and
quality flags, so tiny or poorly isolated samples can be excluded from production quality gates.
If an external source label is known to be coarser than WearHouse's canonical recognition categories, the manifest may
declare local-only acceptable categories for evaluation.
For example, Fashionpedia's generic `shoe` label may accept both `shoes` and `boots` predictions because the source label
does not reliably separate low footwear from high-shaft footwear.
These acceptable categories are evaluation metadata only; they must not change canonical persistence or API response
fields.
The production gate should measure overall accuracy, per-category accuracy, per-category sample coverage, and dominant
confusion pairs. A smoke manifest may use smaller thresholds for development, but a release candidate should target:

- overall category accuracy of at least 95%
- per-category category accuracy of at least 90%
- at least 50 held-out samples per canonical category
- no single wrong confusion pair above 10% of the evaluation set

Cropped item-level recognition accuracy is not sufficient by itself for person-worn upload readiness.
Recognition Core v1 must also measure detector and crop recall on the original person-worn source image whenever a
manifest contains `original_file` plus annotation bounding boxes.
This evaluation should run the detector once per source image, match detected item regions back to expected item boxes,
and report both raw region recall and category-compatible recall, per-category recall, failure reasons such as missing
compatible category detections or low IoU, and the source detector class used for each match.
When the source detector uses a coarse class that intentionally covers multiple canonical clothing categories, Recognition
Core v1 may run the existing cropped recognition pipeline on the detected crop and report a separate crop-refined
category-compatible recall.
This crop-refined pass may evaluate the raw detector crop plus deterministic padded variants when the report preserves
which final category was used for matching.
For example, a detector source class of `shoe` may locate both low footwear and boot regions, but the cropped recognition
pipeline must still decide whether the canonical output is `shoes` or `boots`.
The report must preserve the raw detector category, the crop-refined category, and the final category used for matching
so that a crop-refined pass is not mistaken for proof that the detector itself has a native boot class.
Actual-photo upload smoke reports must also evaluate normalized color accuracy when validation metadata such as source
`base_colour`, `expected_color`, or local-only acceptable color values is present. These color expectations are evaluation
metadata only and must not be passed into the analyzer input.
For low-cost local smoke coverage, Recognition Core v1 may build an actual-photo upload manifest from public product
photography datasets that provide both image pixels and source color labels. Such manifests must be labeled as
product-photo evaluation evidence and must remain under `ai/.local_data/`. They may be used to exercise category and
dominant-color normalization without paid provider calls, but they must not be treated as proof of person-worn detection
or release readiness. Person-worn readiness still requires the separate original-image detector and crop-recall gates
defined in this document.
Before a release candidate, person-worn detection recall should target at least 90% overall and 85% per category with at
least 50 held-out samples per category.
Lower thresholds may be used only for local smoke reports.
The detector runtime must honor the local AI device setting, such as `WEARHOUSE_AI_DEVICE=cpu`, so quality checks can run
without unexpectedly saturating a developer GPU.
The detector confidence threshold is an AI runtime parameter, not canonical data.
Recognition Core v1 may lower the threshold when held-out person-worn evaluation proves higher recall without reducing
category-compatible detection quality; the value must remain configurable for local and deployment environments.
The detector weights path is also an AI runtime parameter for local fine-tuned detector evaluation.
It may be configured for evaluation or worker smoke runs, but the selected detector must still satisfy the same held-out
person-worn recall gates before production use.
If the configured detector's source classes do not cover a canonical category, threshold tuning must not be treated as a
valid production fix for that category.
For example, a detector that has shirt, jacket, pants, dress, shoe, and bag classes but no hat, scarf, belt, glove, watch,
or glasses classes cannot satisfy accessory readiness without a separate detector, fine-tuning dataset, manual crop
fallback, or a documented change to the automatic-recognition scope.
Likewise, if the selected held-out person-worn source maps footwear only to a generic shoe label and contains no
canonical `boots` examples, a passing shoes score must not be used as proof of boots readiness. The evaluation report
must preserve that coverage gap and require a supplemental boots-capable source before production readiness is claimed.
Recognition Core v1 may use Open Images V7 as such a supplemental boots-capable source because it provides manually
annotated bounding boxes for the `Boot` object class. Open Images-derived manifests must still keep image files local,
record the source license note, and prefer person-context filtering so product-shot boots are not mistaken for
person-worn upload readiness evidence.
When multiple held-out sources are needed to cover the full canonical category set, Recognition Core v1 must produce a
combined readiness summary from the individual detector reports.
The combined summary should aggregate `matched`, `region_matched`, `total`, category recall, region recall, and source
coverage per canonical category.
Release readiness must be judged from this combined summary, not from a single source report that is missing one or more
canonical categories.
Each source report used for release readiness must include diagnostic evidence for dominant category confusion pairs,
failure pairs, and crop-refinement effects.
Older detector reports that lack these diagnostic fields must be regenerated before they can be used as release evidence,
because absence of the fields does not prove absence of dominant confusion.
Recognition Core v1 may export local YOLO-style detector fine-tuning datasets from approved Fashionpedia annotations,
including accessory labels, as long as raw images and labels remain local-only until redistribution is reviewed.
Detector training readiness must be audited before additional training runs are treated as meaningful.
The audit should verify target-category train and validation sample counts, source-label diversity, bounding-box scale,
held-out detector comparison results, and target-category improvement requirements.
Small object categories such as accessories may require higher-resolution training, tiling, category-specific crops, or
additional datasets instead of simply increasing epochs on a coarse full-image detector.
Recognition Core v1 may generate local-only YOLO tile datasets around target annotations and may evaluate auxiliary
detectors with tiled inference when a target category is too small in the full original image. Tile images, labels,
training reports, and tiled detector comparison reports are AI-internal development artifacts and must remain outside
backend persistence and canonical API responses.
When tiled auxiliary detections are used for tiny items, Recognition Core v1 may evaluate padded transient crop bounds so
overly tight boxes do not fail crop readiness solely because the item needs surrounding visual context.
When the default detector has strong recall for most categories but lacks a category such as accessory, Recognition Core
v1 may evaluate a local auxiliary detector as an additive source for only those missing or weak categories.
An auxiliary detector must not replace default detector outputs unless held-out comparison proves that it improves the
target category and does not regress overall or per-category person-worn detection recall.
After that comparison passes, the auxiliary detector may be enabled only through AI runtime configuration for the proven
target categories. The auxiliary detector path, categories, confidence threshold, tile size, overlap, and padding are
runtime parameters and must not become canonical fields or API response fields.
When a validated user-provided or backend-provided `category` hint is present and the detector finds no compatible
region for that category, Recognition Core v1 should avoid selecting an unrelated larger garment.
It may fall back to a category-focused classical crop and mark the crop with a transient review warning instead of
persisting detector output from the wrong category.

When the held-out manifest contains person-worn images or virtual try-on readiness samples, it may also include
`expected_subtype` and `expected_tryon_slot` values.
These values evaluate internal crop and rendering quality only; they do not change canonical persistence.
The production evaluation should report these optional accuracies separately so that cases like shoes versus high-shaft
footwear, jacket versus coat, or skirt versus trousers can be caught before virtual try-on generation.
When a manifest expectation uses a generic try-on slot such as `outer_layer`, `lower_body`, `full_body`, or
`carried_item`, evaluation may treat more specific child slots such as `outer_layer_long`, `lower_body_skirt`,
`full_body_pants`, or `carried_item_back` as compatible.
Specific expectations such as `footwear_high_shaft` or `outer_layer_long` must still require the matching rendering slot
because those differences can visibly change virtual try-on placement.

Fashionpedia-style person-worn datasets are suitable candidates for this evaluation because they include item-level
fashion annotations and segmentation-style labels.
Before using them, the team must check the annotation license and the original image-source terms.
For Fashionpedia specifically, annotations and ontology are licensed under CC BY 4.0, while images remain subject to the
original source terms; therefore raw images, crops, and generated manifests should remain local-only until
redistribution is reviewed.

---

# Backend Validation

The backend validates all AI-generated metadata before storing it in the system.

Validation ensures that:

metadata fields follow the defined schema  
enumeration values are valid  
required fields are present  
invalid values are rejected

If metadata fails validation, the backend may discard or request correction.

For Closet Upload Core v1:

- image uploads are stored first through Media Service-managed storage
- the upload workflow creates a canonical `MediaAsset`
- the final `ClothingItem.image_url` is derived from the same stored object as that `MediaAsset`
- `ClothingItem.image_url` must be stable and reusable across sessions
- `ClothingItem.image_url` must not store a signed or time-limited `MediaAsset.storage_url`
- `season` defaults to `all_season` if validated metadata and optional request input do not provide it
- `style_tags` defaults to `[]` if validated metadata does not provide it
- `category` and `color` remain required for successful persistence
- if upload succeeds but metadata validation fails, the `MediaAsset` remains stored and the `ClothingItem` is not created

---

# Relationship with Clothing Items

Clothing metadata is attached to a canonical clothing item record.

The canonical clothing item entity is defined in:

docs/canonical/canonical_data_schema.md

The clothing analysis system does not create clothing item records directly.

The backend is responsible for:

creating clothing items  
attaching validated canonical metadata  
persisting the final record

The backend is also responsible for rejecting invalid AI output with canonical closet metadata validation behavior instead of inventing repairs.

Transient internal AI attributes may be used for normalization or ranking, but they must not be persisted unless they are added to the canonical schema first.

---

# Relationship with Recommendation System

Clothing metadata provides the feature space used by the recommendation system.

Metadata attributes help determine:

clothing compatibility  
color coordination  
style similarity  
seasonal suitability

Recommendation logic is described in:

docs/04_ai/recommendation_system.md

---

# System Constraints

The clothing analysis system must follow strict system constraints.

AI must not introduce metadata fields that are not defined in the metadata schema.

AI must not modify canonical clothing item fields.

AI must not bypass backend validation.

All metadata must be validated before storage.

Additional hallucination prevention rules are defined in:

docs/governance/ai_hallucination_prevention.md

---

# Model Independence

The clothing analysis system is model-independent.

Different models may be used for image analysis as long as they produce outputs that conform to the defined metadata schema.

Model usage policies are defined in:

docs/04_ai/model_usage_policy.md

---

# Summary

The clothing analysis system converts clothing images into structured metadata used by the WearHouse platform.

This metadata enables:

reliable outfit recommendation  
consistent closet organization  
AI-driven fashion insights

All clothing metadata must follow the schema defined in the AI metadata specification.
