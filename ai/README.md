# WearHouse AI Local Pipelines

This directory contains local AI pipeline helpers that do not own or persist canonical entities.

## Recommendation Preference Weights

Generate the local synthetic preference-learning artifact:

```bash
python ai/pipelines/train_preference_weights.py --output ai/artifacts/recommendation_preference_weights.json
```

Retrain with a canonical feedback JSON snapshot:

```bash
python ai/pipelines/train_preference_weights.py \
  --feedback-data ai/.local_data/recommendation_feedback_training_data.json \
  --output ai/artifacts/recommendation_preference_weights.json
```

Retrain directly from a PostgreSQL database URL:

```bash
python ai/pipelines/train_preference_weights.py \
  --database-url "$DATABASE_URL" \
  --output ai/artifacts/recommendation_preference_weights.json
```

On Windows PowerShell, the wrapper script can be used:

```powershell
.\scripts\train_recommendation_preference_weights.ps1 `
  -DatabaseUrl $env:DATABASE_URL `
  -Output ai/artifacts/recommendation_preference_weights.json
```

Run AI pipeline and offline evaluator tests:

```bash
python -m unittest discover -s ai/tests
```

Run the CPU-safe AI quality gate bundle:

```powershell
.\scripts\evaluate_ai_quality_gates_low_load.ps1
```

This writes local-only quality reports under `ai/.local_data/quality_gates/`, including recommendation scorecard,
recommendation robustness, virtual try-on preparation readiness, local closet-shaped AI smoke, person-worn detection
readiness, the combined `ai_quality_readiness_report.json`, and the service-readiness evidence summary
`ai_service_grade_readiness_report.json`.
When an actual-photo manifest is provided, the gate also refreshes a no-cost fresh-provider smoke dry-run plan for the
same selected images.
The service-readiness summary is expected to remain failed until a fresh current-provider smoke has actually run with
paid calls enabled; dry-run smoke plans are recorded but do not prove the active provider configuration.
The gate refreshes a CPU training-runtime probe by default, so CPU-only local quality checks do not depend on stale GPU
probe files. DirectML evidence is opt-in. To include a metadata-only DirectML probe, pass `-RunDirectMlProbe`; to include
a deliberately tiny DirectML compute check, opt in explicitly:

```powershell
.\scripts\evaluate_ai_quality_gates_low_load.ps1 -RunDirectMlProbe
.\scripts\evaluate_ai_quality_gates_low_load.ps1 -RunDirectMlMatmul
```

When actual-photo QA artifacts are available locally, include them without making new paid provider calls:

```powershell
$env:WEARHOUSE_ACTUAL_PHOTO_MANIFEST = "C:\path\to\actual-clothing-manifest.json"
$env:WEARHOUSE_ACTUAL_PHOTO_VIRTUAL_TRYON_ARTIFACT = "C:\path\to\generated-tryon.jpg"
.\scripts\evaluate_ai_quality_gates_low_load.ps1 `
  -BuildLocalActualPhotoUploadResults `
  -RequireActualPhotoVirtualTryOnArtifact
```

For a no-cost product-photo category/color smoke set, build a local manifest from
`ashraq/fashion-product-images-small`, run the local precision pipeline against it, and optionally build a deterministic
local virtual try-on QA artifact from the selected item images:

```powershell
.\scripts\evaluate_ai_quality_gates_low_load.ps1 `
  -BuildFashionProductActualPhotoManifest `
  -BuildLocalActualPhotoUploadResults `
  -BuildLocalActualPhotoVirtualTryOnArtifact `
  -SkipPytest
```

This product-photo smoke is useful for low-load category and normalized-color checks, but it is not person-worn release
evidence. Person-worn readiness still comes from the Fashionpedia/Open Images detector and crop-recall reports.
The local virtual try-on artifact is also not paid-provider generation evidence. It is a deterministic composition used
to keep the actual-photo smoke's nonblank/visual-detail artifact check exercised without API cost.

This writes `local_precision_upload_results.json`, `local_actual_photo_virtual_tryon_artifact.jpg`,
`actual_photo_ai_smoke_report.json`, and includes the smoke report in the combined readiness summary when present.
The local precision mode reads existing local QA artifacts only; it does not upload images or call OpenAI.
It also keeps manifest expectations out of the analyzer input: `expected_category`, product titles, source filenames, and
source labels are validation metadata only, and the report records `category_hints_used: false`.
The actual-photo smoke evaluates both category accuracy and normalized color accuracy when validation color metadata such
as `base_colour`, `expected_color`, or `acceptable_colors` is available. Color validation metadata is used only after
analysis; it must not be passed into the analyzer.

To evaluate an existing provider-upload result instead, pass it explicitly:

```powershell
$env:WEARHOUSE_ACTUAL_PHOTO_MANIFEST = "C:\path\to\actual-clothing-manifest.json"
$env:WEARHOUSE_ACTUAL_PHOTO_UPLOAD_RESULTS = "C:\path\to\openai-upload-results.json"
.\scripts\evaluate_ai_quality_gates_low_load.ps1
```

Summarize the current service-grade evidence explicitly:

```powershell
python -m ai.pipelines.summarize_ai_service_grade_readiness `
  --ai-quality-report ai/.local_data/quality_gates/ai_quality_readiness_report.json `
  --provider-smoke-report ai/.local_data/quality_gates/fresh_provider_ai_smoke_dry_run_report.json `
  --training-runtime-report ai/.local_data/quality_gates/training_runtime_cpu_probe_report.json `
  --output ai/.local_data/quality_gates/ai_service_grade_readiness_report.json `
  --allow-fail
```

Use `--require-gpu-training` only when a local GPU training runtime is intentionally part of the current release claim.
When GPU evidence is intentionally part of a run, pass the generated DirectML or ROCm runtime report explicitly.
When service-grade readiness fails, inspect `next_actions` first. It separates paid provider smoke approval,
optional `torch-directml` runtime setup, and Windows discrete-GPU visibility fixes when the evidence allows that
distinction.
Capability-level `passed` values describe that capability's actual state. A GPU section can therefore report
`passed: false` while the overall report is allowed to continue when GPU training is optional.

Fresh current-provider smoke can be planned without spending API budget:

```powershell
.\scripts\smoke_ai_provider_fresh.ps1 `
  -BaseUrl http://localhost:8080/api `
  -ImageManifestPath "C:\path\to\actual-clothing-manifest.json" `
  -IncludeVirtualTryOn
```

The script defaults to dry-run and writes the selected images plus estimated provider call sites.
With `-IncludeVirtualTryOn`, manifest selection prioritizes a top+bottom skeleton, optional outerwear, and shoes or boots
so the paid smoke is more likely to exercise the garment-preservation paths that matter for try-on quality.
For paid release evidence, missing top+bottom or dress coverage fails the smoke, and missing footwear coverage fails when
virtual try-on is included.
To actually call the configured backend AI providers, pass `-AllowPaidProviderCalls` together with a test account
identifier and password:

```powershell
.\scripts\smoke_ai_provider_fresh.ps1 `
  -BaseUrl http://localhost:8080/api `
  -Identifier ppp `
  -Password "<test-password>" `
  -ImageManifestPath "C:\path\to\actual-clothing-manifest.json" `
  -IncludeVirtualTryOn `
  -AllowPaidProviderCalls
```

Only use the paid-call flag deliberately; the upload step may invoke clothing analysis, recommendation may invoke the
configured recommendation provider, and virtual try-on may invoke image generation.
When manifest rows include `expected_category`, the paid smoke records `upload_validation` and fails the report if the
provider returns a different canonical category for any selected image.
The expectation stays local to validation; upload titles use neutral ordinal values such as
`fresh_provider_smoke_item_01`, not the filename or expected category.
Multipart upload filenames use the same neutral ordinal strategy, so source filenames such as `boots_001.jpg` are not
forwarded as filename metadata.
The paid smoke also records `recommendation_validation` and fails if the recommendation does not include at least one
item uploaded during the same smoke run.
For virtual try-on, the paid smoke records `virtual_tryon_validation`, including whether a canonical media asset ID,
signed storage URL, image MIME type, and positive dimensions were returned. It records only `has_storage_url`, not the
signed URL value. When a storage URL is returned, the script fetches the generated image in memory and records only
bounded visual-quality metrics such as byte length, dimensions, channel standard deviation, and thumbnail unique-color
count. It does not persist the generated image, signed URL, raw image bytes, or provider response body.
Paid smoke exits with a non-zero status whenever the report has an error finding, so it can be used directly in a
release checklist or CI-style gate after provider cost is approved.

Evaluate an ad hoc JSON scenario file:

```bash
python -m ai.pipelines.evaluate_recommendation_scenarios path/to/recommendation_cases.json
```

Run the checked-in scorecard fixture:

```bash
python -m ai.pipelines.evaluate_recommendation_scenarios ai/tests/fixtures/recommendation_scorecard_cases.json
```

Evaluate tag-metadata robustness against the scorecard fixture:

```bash
python -m ai.pipelines.evaluate_recommendation_robustness ai/tests/fixtures/recommendation_scorecard_cases.json
```

Estimate AI cost from configurable token assumptions:

```bash
python -m ai.pipelines.estimate_ai_costs ai/tests/fixtures/ai_cost_profile.example.json
```

The generated artifact is an internal ranking artifact for ML Core v1.
It must not introduce new API fields, database columns, or canonical entities.

To enable the artifact in the backend, set:

```bash
RECOMMENDATION_PREFERENCE_LEARNING_ENABLED=true
RECOMMENDATION_PREFERENCE_WEIGHTS_PATH=/absolute/path/to/ai/artifacts/recommendation_preference_weights.json
RECOMMENDATION_PREFERENCE_SCORE_MULTIPLIER=1.0
```

Leave preference learning disabled when the artifact path is unavailable.

## Outfit Compatibility Weights

Generate the local outfit-compatibility artifact from the approved local Polyvore dataset copy:

```bash
python ai/pipelines/train_outfit_compatibility_weights.py --polyvore-dir ai/.local_data/polyvore --output ai/artifacts/recommendation_outfit_compatibility_weights.json
```

The generated artifact includes a small style-prior overlay for controlled `preferred_style` selections.
Tune it with `--style-prior-strength` when regenerating the artifact.

The script can also download the approved dataset into the ignored local data directory:

```bash
python ai/pipelines/train_outfit_compatibility_weights.py --download-polyvore --output ai/artifacts/recommendation_outfit_compatibility_weights.json
```

The raw dataset must remain under `ai/.local_data/` and must not be committed.
To enable the compatibility artifact in the backend, set:

```bash
RECOMMENDATION_COMPATIBILITY_LEARNING_ENABLED=true
RECOMMENDATION_COMPATIBILITY_WEIGHTS_PATH=/absolute/path/to/ai/artifacts/recommendation_outfit_compatibility_weights.json
RECOMMENDATION_COMPATIBILITY_SCORE_MULTIPLIER=1.0
```

Leave compatibility learning disabled when the artifact path is unavailable.

## Clothing Category Classifier

Train a local Recognition Core v1 category classifier over FashionSigLIP embeddings:

```bash
python ai/pipelines/train_clothing_category_classifier.py \
  --train-per-category 240 \
  --validation-per-category 60 \
  --allow-augmentation \
  --output ai/artifacts/clothing_category_classifier.json
```

The default dataset is `ashraq/fashion-product-images-small` and its local dataset card is CC0-1.0.
Raw downloaded images and embedding caches stay under `ai/.local_data/` and must not be committed.
The generated artifact may output only canonical v1 categories:
`top`, `bottom`, `outerwear`, `dress`, `shoes`, `boots`, `bag`, and `accessory`.
The final linear-probe training step uses a CPU-safe NumPy optimizer by default, so local quality checks do not require
PyTorch, ROCm, or a GPU training runtime. Keep heavier detector training behind explicit low-load commands when testing
on a shared development machine.
The embedding-generation step also defaults to CPU through `--device cpu`; use `--device cuda` or `--device auto` only
for deliberate local experiments.

When evaluating against a held-out local manifest:

```bash
python ai/pipelines/train_clothing_category_classifier.py \
  --exclude-manifest C:/path/to/actual-clothing-manifest.json \
  --actual-manifest C:/path/to/actual-clothing-manifest.json \
  --allow-augmentation \
  --output ai/artifacts/clothing_category_classifier.json
```

Treat this artifact as optional until it beats the zero-shot precision pipeline on the project QA set.
The precision pipeline uses it as a conservative hybrid signal: zero-shot footwear/boots resolution remains primary, and
the classifier is used to correct high-confidence `outerwear` vs `top` boundary cases.

Evaluate a recognition manifest with production-oriented quality gates:

```bash
python -m ai.pipelines.evaluate_clothing_recognition_quality C:/path/to/actual-clothing-manifest.json
```

For a small local smoke set, lower only the sample-count threshold:

```bash
python -m ai.pipelines.evaluate_clothing_recognition_quality \
  C:/path/to/actual-clothing-manifest.json \
  --min-samples-per-category 5
```

Build a local person-worn Fashionpedia evaluation manifest from downloaded annotations and local images:

```powershell
python -m ai.pipelines.build_fashionpedia_recognition_manifest `
  --annotations C:\path\to\fashionpedia\instances_attributes_train2020.json `
  --image-root C:\path\to\fashionpedia\train `
  --crop-root ai\.local_data\fashionpedia_crops `
  --max-per-category 80 `
  --min-crop-short-side 48 `
  --min-mask-area-ratio 0.18 `
  --output ai\.local_data\fashionpedia_recognition_manifest.json
```

When segmentation polygons are available, the builder writes masked crops on a neutral background and records local
evaluation metadata such as `crop_width`, `crop_height`, `mask_area_ratio`, `crop_quality_flags`, and
`acceptable_categories`.
Fashionpedia's generic `shoe` label is treated as compatible with both `shoes` and `boots` during evaluation because the
source label does not reliably distinguish low footwear from ankle boots.

Audit the manifest without loading any model or GPU runtime:

```powershell
python -m ai.pipelines.audit_recognition_manifest `
  ai\.local_data\fashionpedia_recognition_manifest.json `
  --allow-missing-category boots `
  --min-samples-per-category 50 `
  --min-crop-short-side 48 `
  --min-mask-area-ratio 0.18 `
  --output ai\.local_data\fashionpedia_manifest_audit.json
```

The audit checks local file availability, canonical category coverage, source/license notes, duplicate rows, crop quality,
and optional `expected_subtype` / `expected_tryon_slot` coverage before model inference starts.

Before treating cropped recognition numbers as real person-worn readiness, evaluate detection recall on the original
source images. The builder records `original_file` and `source_file_name` for this purpose:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.evaluate_person_worn_detection_quality `
  ai\.local_data\fashionpedia_recognition_manifest.json `
  --max-examples-per-category 3 `
  --confidence-threshold 0.01 `
  --min-recall 0.90 `
  --min-category-recall 0.85 `
  --min-samples-per-category 50 `
  --output ai\.local_data\fashionpedia_person_worn_detection_report.json
```

Use this report to separate detector/crop failures from closed-vocabulary classification failures. The detector honors
`WEARHOUSE_AI_DEVICE=cpu`, so local smoke runs can avoid sudden GPU load spikes while still using the same YOLO weights.
The default YOLO confidence threshold is 0.01 after local validation showed better person-worn recall than the previous
0.05 threshold. It can be overridden with `WEARHOUSE_YOLO_CONFIDENCE_THRESHOLD` or the evaluator's
`--confidence-threshold` flag.
On the current local 350-example person-worn manifest, the tuned primary threshold plus accessory auxiliary detector
reached 333/350 category-compatible detections (95.14%) and 345/350 region detections (98.57%). The covered categories
now meet the local release thresholds, but Fashionpedia maps footwear to generic shoes and has 0 boots samples, so boots
coverage still requires a supplemental held-out source before production readiness can be claimed.
When a trusted category hint is present and YOLO finds only other categories, the precision cropper now falls back to a
category-focused classical crop and records `detector_no_matching_category` instead of silently selecting the largest
unrelated garment.

For the missing boots coverage, use a supplemental Open Images V7 local subset. Open Images V7 provides bounding boxes
for the `Boot` object class and metadata/class-description CSVs through the official download page. Keep downloaded
images under `ai/.local_data/` and verify image licenses before redistributing anything derived from the pixels.
When the validation split is under the release sample threshold, collect only the relevant `Boot` plus person-context
rows from another split instead of storing the full annotation CSV:

```powershell
python -m ai.pipelines.collect_open_images_boots_candidates `
  --class-descriptions-csv ai\.local_data\open_images\oidv7-class-descriptions-boxable.csv `
  --bbox-url https://storage.googleapis.com/openimages/v5/test-annotations-bbox.csv `
  --split test `
  --output-bbox-csv ai\.local_data\open_images\test-boots-person-worn-filtered-bbox.csv `
  --output-image-list ai\.local_data\open_images\test-boots-person-worn-image-ids.txt `
  --output-report ai\.local_data\open_images\test-boots-person-worn-candidates-report.json `
  --max-candidates 20
```

Download only the listed images with the official Open Images downloader:

```powershell
python ai\.local_data\open_images\downloader.py `
  ai\.local_data\open_images\test-boots-person-worn-image-ids.txt `
  --download_folder=ai\.local_data\open_images\test `
  --num_processes=2
```

After downloading the box CSV, class-description CSV, and the relevant local images, build a boots-only manifest:

```powershell
python -m ai.pipelines.build_open_images_boots_manifest `
  --class-descriptions-csv ai\.local_data\open_images\oidv7-class-descriptions.csv `
  --bbox-csv ai\.local_data\open_images\validation-annotations-bbox.csv `
  --image-root ai\.local_data\open_images\validation `
  --crop-root ai\.local_data\open_images\boots_crops `
  --max-examples 50 `
  --output ai\.local_data\open_images\open_images_boots_person_worn_manifest.json
```

By default the builder keeps only `Boot` boxes that have a plausible lower-body person context in the same image. Use
`--allow-product-shots` only for cropped recognition smoke checks; do not use product-shot-only boots as proof of
person-worn upload readiness.
Evaluate the supplemental manifest and combine it with the existing person-worn reports before judging release
readiness:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.evaluate_person_worn_detection_quality `
  ai\.local_data\open_images\test-boots-person-worn-manifest.json `
  --confidence-threshold 0.01 `
  --crop-refine-footwear `
  --crop-refine-padding-ratio 0.2 `
  --min-samples-per-category 0 `
  --min-recall 0 `
  --min-category-recall 0 `
  --output ai\.local_data\open_images\test-boots-person-worn-detection-crop-refined-diagnostic-report.json

python -m ai.pipelines.summarize_person_worn_readiness `
  --report fashionpedia=ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_release_gate_cpu_tuned_diagnostic_report.json `
  --report open_images_boots_validation=ai\.local_data\open_images\open_images_boots_person_worn_detection_crop_refined_multiscale_diagnostic_report.json `
  --report open_images_boots_test=ai\.local_data\open_images\test-boots-person-worn-detection-crop-refined-diagnostic-report.json `
  --output ai\.local_data\quality_gates\person_worn_combined_readiness_diagnostic_report.json `
  --min-recall 0.90 `
  --min-category-recall 0.85 `
  --min-samples-per-category 50
```

The current downloaded Fashionpedia YOLO model exposes only 13 source classes:
`shirt, blouse`, `top, t-shirt, sweatshirt`, `sweater`, `cardigan`, `jacket`, `coat`, `pants`, `shorts`, `skirt`,
`dress`, `jumpsuit`, `shoe`, and `bag, wallet`.
It does not expose accessory classes such as hat, belt, scarf, glove, watch, or glasses, so accessory detection cannot
reach production readiness through threshold tuning alone.
Build a local YOLO fine-tuning dataset that includes WearHouse's `accessory` class:

```powershell
python -m ai.pipelines.build_fashionpedia_yolo_dataset `
  --annotations ai\.local_data\fashionpedia\annotations\instances_attributes_val2020.json `
  --image-root ai\.local_data\fashionpedia\images\test `
  --output-root ai\.local_data\fashionpedia\yolo_wearhouse_quality_50 `
  --max-per-category 50 `
  --validation-per-category 5 `
  --label-format segment
```

This writes `dataset.yaml`, copied local images, YOLO labels, and `build_report.json` under `ai/.local_data/`.
On the current local Fashionpedia validation annotations, the generated sample contains 50 examples each for
`top`, `bottom`, `outerwear`, `dress`, `shoes`, `bag`, and `accessory`; `boots` remains at 0 because Fashionpedia's
generic shoe label does not split high-shaft footwear.
Train or fine-tune a detector from this dataset only as a local experiment until its held-out person-worn detection
report beats the current default detector.
The `--validation-per-category` option holds out whole source images into `images/val` and `labels/val`, so train/val
splits do not reuse the same image file.

Run a low-load local fine-tuning smoke pass:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.train_fashionpedia_yolo_detector `
  --dataset-yaml ai\.local_data\fashionpedia\yolo_wearhouse_quality_50\dataset.yaml `
  --output-root ai\.local_data\fashionpedia\yolo_runs `
  --run-name wearhouse_yolo_low_load_smoke `
  --epochs 1 `
  --image-size 320 `
  --batch 1 `
  --workers 0 `
  --exist-ok
```

Use `--device cuda` only for a deliberate AMD ROCm smoke run. Keep `--batch 1`, `--workers 0`, and `--amp` off until the
machine is stable under training load.

Evaluate a locally fine-tuned YOLO detector against the same person-worn manifest:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.evaluate_person_worn_detection_quality `
  ai\.local_data\fashionpedia_recognition_manifest.json `
  --detector-model-path ai\.local_data\fashionpedia\runs\detect\train\weights\best.pt `
  --confidence-threshold 0.01 `
  --min-recall 0.90 `
  --min-category-recall 0.85 `
  --min-samples-per-category 50 `
  --output ai\.local_data\fashionpedia_person_worn_detection_finetuned_report.json
```

The same local weights path can be supplied through `WEARHOUSE_YOLO_MODEL_PATH` for ad hoc worker or smoke runs.

To test a detector as an auxiliary source without replacing the default Fashionpedia detector, keep the default detector
as primary and add only the categories the default model does not cover well:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.evaluate_person_worn_detection_quality `
  ai\.local_data\fashionpedia\fashionpedia_person_worn_smoke_manifest.json `
  --auxiliary-detector-model-path ai\.local_data\fashionpedia\yolo_runs\wearhouse_yolo_quality50_gpu_5epoch_clean\weights\best.pt `
  --auxiliary-categories accessory boots `
  --auxiliary-confidence-threshold 0.01 `
  --max-examples-per-category 2 `
  --min-recall 0 `
  --min-category-recall 0 `
  --min-samples-per-category 0 `
  --output ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_auxiliary_smoke_report.json
```

Treat this as a candidate experiment only. It must beat the default detector report without category regressions before
the auxiliary weights can be enabled in any runtime configuration.

Compare the candidate report against the default detector before promoting any local weights:

```powershell
python -m ai.pipelines.compare_person_worn_detection_reports `
  --baseline ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_default_smoke_2pcat_report.json `
  --candidate ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_quality50_5epoch_smoke_report.json `
  --require-no-category-regression `
  --require-category-improvement accessory `
  --output ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_candidate_comparison.json
```

If this comparison fails, keep the candidate under `ai/.local_data/` and do not set it as `WEARHOUSE_YOLO_MODEL_PATH`.

Audit whether the dataset and candidate detector are ready for further training or promotion:

```powershell
python -m ai.pipelines.audit_detector_training_readiness `
  --dataset-report ai\.local_data\fashionpedia\yolo_wearhouse_quality_50\build_report.json `
  --baseline-report ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_default_smoke_2pcat_report.json `
  --candidate-report ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_auxiliary_smoke_report.json `
  --target-category accessory `
  --target-category boots `
  --output ai\.local_data\fashionpedia\fashionpedia_detector_training_readiness_audit.json `
  --allow-fail
```

Use the audit's `next_actions` field to decide whether to collect more target-category data, change the training setup,
or run a larger held-out evaluation.

For tiny target categories such as `accessory`, build a local tile dataset before spending more epochs on full images:

```powershell
python -m ai.pipelines.build_fashionpedia_yolo_tile_dataset `
  --annotations ai\.local_data\fashionpedia\annotations\instances_attributes_val2020.json `
  --image-root ai\.local_data\fashionpedia\images\test `
  --output-root ai\.local_data\fashionpedia\yolo_accessory_tiles_quality_50 `
  --target-category accessory `
  --max-per-category 50 `
  --validation-per-category 5 `
  --tile-scale 4 `
  --min-tile-size 160 `
  --max-tile-size 512
```

This keeps one cropped tile per target annotation, writes labels in the same canonical class order, and reports the
original-to-tile bbox area ratio gain. It is intended for auxiliary detector experiments only; keep generated tile images
and labels under `ai/.local_data/`.
When a held-out person-worn manifest already exists, exclude its source images from the tile dataset before treating the
result as evidence:

```powershell
python -m ai.pipelines.build_fashionpedia_yolo_tile_dataset `
  --annotations ai\.local_data\fashionpedia\annotations\instances_attributes_val2020.json `
  --image-root ai\.local_data\fashionpedia\images\test `
  --output-root ai\.local_data\fashionpedia\yolo_accessory_tiles_nonoverlap_quality50_120 `
  --target-category accessory `
  --exclude-manifest ai\.local_data\fashionpedia\fashionpedia_person_worn_quality_50_manifest.json `
  --max-per-category 120 `
  --validation-per-category 20 `
  --tile-scale 4 `
  --min-tile-size 160 `
  --max-tile-size 512
```

Because this tile exporter writes bbox labels, train it with a detection model such as `yolov8n.pt` unless a segment-label
tile exporter is added later:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.train_fashionpedia_yolo_detector `
  --dataset-yaml ai\.local_data\fashionpedia\yolo_accessory_tiles_quality_50\dataset.yaml `
  --output-root ai\.local_data\fashionpedia\yolo_runs `
  --run-name wearhouse_yolo_accessory_tiles_detect_cpu_20epoch `
  --base-model yolov8n.pt `
  --epochs 20 `
  --image-size 320 `
  --batch 1 `
  --workers 0 `
  --device cpu `
  --exist-ok
```

After training an auxiliary detector on a tile dataset, evaluate it in tiled mode without replacing the default detector:

```powershell
$env:WEARHOUSE_AI_DEVICE = "cpu"
python -m ai.pipelines.evaluate_person_worn_detection_quality `
  ai\.local_data\fashionpedia\fashionpedia_person_worn_smoke_manifest.json `
  --auxiliary-detector-model-path ai\.local_data\fashionpedia\yolo_runs\wearhouse_yolo_accessory_tiles\weights\best.pt `
  --auxiliary-categories accessory `
  --auxiliary-confidence-threshold 0.01 `
  --auxiliary-tile-size 384 `
  --auxiliary-tile-overlap 0 `
  --auxiliary-tile-padding-ratio 0.8 `
  --max-examples-per-category 2 `
  --min-recall 0 `
  --min-category-recall 0 `
  --min-samples-per-category 0 `
  --output ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_tiled_auxiliary_smoke_report.json
```

In the current local CPU experiment, the 20-epoch non-overlap accessory tile detector plus tuned tiled padded auxiliary
evaluation improved the quality-50 held-out report from 284/350 to 333/350 matched detections. Accessory recall improved
from 0/50 to 43/50 and bottom recall improved from 42/50 to 45/50 with the primary threshold at 0.01. The local readiness
audit passes for the covered categories, but this is still a local artifact under `ai/.local_data/`; do not commit the
generated images, labels, or weights.

After a candidate passes comparison, enable it in a local worker or smoke run without replacing the primary detector:

```powershell
$env:WEARHOUSE_YOLO_CONFIDENCE_THRESHOLD = "0.01"
$env:WEARHOUSE_AUXILIARY_YOLO_MODEL_PATH = "ai\.local_data\fashionpedia\yolo_runs\wearhouse_yolo_accessory_tiles_nonoverlap_detect_cpu_20epoch\weights\best.pt"
$env:WEARHOUSE_AUXILIARY_YOLO_CATEGORIES = "accessory"
$env:WEARHOUSE_AUXILIARY_YOLO_CONFIDENCE_THRESHOLD = "0.01"
$env:WEARHOUSE_AUXILIARY_YOLO_TILE_SIZE = "384"
$env:WEARHOUSE_AUXILIARY_YOLO_TILE_OVERLAP = "0"
$env:WEARHOUSE_AUXILIARY_YOLO_TILE_PADDING_RATIO = "0.8"
```

Unset `WEARHOUSE_AUXILIARY_YOLO_MODEL_PATH` to return to the default detector-only runtime.

Split the approved local manifest before using it as person-worn classifier training data:

```powershell
python -m ai.pipelines.split_recognition_manifest `
  ai\.local_data\fashionpedia_recognition_manifest.json `
  --validation-per-category 6 `
  --train-output ai\.local_data\fashionpedia_recognition_train_manifest.json `
  --validation-output ai\.local_data\fashionpedia_recognition_validation_manifest.json
```

Then train with product-shot data plus local person-worn manifest crops:

```powershell
python -m ai.pipelines.train_clothing_category_classifier `
  --reuse-cache `
  --embedding-cache ai\.local_data\clothing_category_classifier_embeddings_augmented.npz `
  --manifest-train ai\.local_data\fashionpedia_recognition_train_manifest.json `
  --manifest-validation ai\.local_data\fashionpedia_recognition_validation_manifest.json `
  --actual-manifest ai\.local_data\fashionpedia_recognition_validation_manifest.json `
  --output ai\artifacts\clothing_category_classifier.json
```

For an isolated person-worn experiment, skip the default product-image dataset and train only from the approved local
manifest split:

```powershell
python -m ai.pipelines.train_clothing_category_classifier `
  --manifest-only `
  --manifest-train ai\.local_data\fashionpedia_recognition_train_manifest.json `
  --manifest-validation ai\.local_data\fashionpedia_recognition_validation_manifest.json `
  --actual-manifest ai\.local_data\fashionpedia_recognition_validation_manifest.json `
  --output ai\.local_data\clothing_category_classifier_fashionpedia_only.json
```

Keep manifest-only artifacts under `ai/.local_data/` until they beat the checked-in classifier on the held-out
recognition pipeline evaluation.

The current checked-in classifier is a manifest-only Fashionpedia-derived artifact promoted after it improved the
cropped person-worn held-out pipeline result from 278/350 to 293/350 examples. On the local
`fashionpedia_recognition_quality_120_validation_manifest.json` split, the current default pipeline reaches 83.71%
overall category accuracy and 73.43% try-on-slot accuracy. This is a development improvement, not the production gate;
the release target remains 95% overall category accuracy with at least 90% per canonical category.
On the non-overlapping local Fashionpedia extension set, it currently reaches 441/527 category-correct examples after
the conservative top/bag recovery rules.

Then evaluate the cropped, person-worn recognition set:

```powershell
python -m ai.pipelines.evaluate_clothing_recognition_quality `
  ai\.local_data\fashionpedia_recognition_manifest.json `
  --input-mode cropped `
  --min-samples-per-category 50
```

Evaluate a candidate classifier without replacing the default artifact:

```powershell
python -m ai.pipelines.evaluate_clothing_recognition_quality `
  ai\.local_data\fashionpedia_recognition_validation_manifest.json `
  --input-mode cropped `
  --category-classifier-path ai\.local_data\clothing_category_classifier_fashionpedia_only.json `
  --min-samples-per-category 50
```

For local error analysis, add `--include-score-debug` to include closed-vocabulary category scores and classifier scores
inside error rows. Do not publish these debug reports if they contain local-only dataset paths or source-image metadata.

The Fashionpedia annotations and ontology are CC BY 4.0, while the images follow their original source terms.
Keep Fashionpedia images, crops, and generated manifests under `ai/.local_data/` unless redistribution has been reviewed.

For low-load local checks while the GPU is also being used for other work, keep the run small and add a cooldown between
examples:

```powershell
.\scripts\evaluate_fashionpedia_recognition_low_load.ps1
```

The wrapper defaults to `-Device cpu` so recognition QA cannot accidentally trigger a local GPU instability while other
apps are running.
Use `-Device cuda` only after the local Radeon/driver/power setup is known to be stable under ROCm load.
Increase `-MaxExamplesPerCategory` or lower `-CooldownSeconds` only when the machine is not being used for other GPU work.
By default, the wrapper processes only one new example per run (`-MaxNewExamples 1`) while reusing the checkpoint.
The wrapper writes a JSONL checkpoint under `ai/.local_data/fashionpedia/` and resumes from it by default, so interrupted
evaluation runs can continue without reprocessing completed examples.
Its partial reports use `--allow-partial`; treat them as progress reports, not production gate passes, until
`complete` is `true`.
Pass `-CategoryClassifierPath` to compare a candidate classifier artifact without overwriting the default runtime
artifact.

Run the fast offline AI quality gates before merging AI/recommendation/virtual-try-on changes:

```powershell
.\scripts\evaluate_ai_quality_gates_low_load.ps1
```

This uses CPU and one math thread by default. It runs the recommendation scorecard, recommendation robustness report,
virtual try-on preparation report, local closet-shaped AI smoke report, and focused AI quality tests without calling paid
APIs. Reports are written under `ai/.local_data/quality_gates/`.

## AMD ROCm / DirectML Local Training Runtime

Local training and evaluation can run in an ignored GPU-specific Python environment so API spend stays separated from
model-development work. ROCm is the preferred PyTorch path when the Radeon driver/runtime supports it. On Windows,
DirectML is also accepted as a lower-risk local GPU probe path when ROCm is not usable yet.
For the current Windows + Radeon setup, use Python 3.12 and the AMD ROCm PyTorch wheels documented by AMD:
https://rocm.docs.amd.com/projects/radeon-ryzen/en/latest/docs/install/installryz/windows/install-pytorch.html
Keep the interpreter, virtual environment, downloaded models, raw datasets, and embedding caches under `ai/.local_data/`.

Example local layout:

```text
ai/.local_data/python312/
ai/.local_data/rocm312/
ai/.local_data/datasets/
ai/.local_data/embeddings/
```

Create or reuse the ROCm venv:

```powershell
.\ai\.local_data\python312\python.exe -m venv .\ai\.local_data\rocm312
.\ai\.local_data\rocm312\Scripts\python.exe -m pip install --upgrade pip wheel setuptools
```

Install the AMD ROCm runtime wheels and PyTorch wheels in that environment:

```powershell
.\ai\.local_data\rocm312\Scripts\python.exe -m pip install --no-cache-dir `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/rocm_sdk_core-7.2.1-py3-none-win_amd64.whl `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/rocm_sdk_devel-7.2.1-py3-none-win_amd64.whl `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/rocm_sdk_libraries_custom-7.2.1-py3-none-win_amd64.whl `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/rocm-7.2.1.tar.gz

.\ai\.local_data\rocm312\Scripts\python.exe -m pip install --no-cache-dir `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/torch-2.9.1%2Brocm7.2.1-cp312-cp312-win_amd64.whl `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/torchaudio-2.9.1%2Brocm7.2.1-cp312-cp312-win_amd64.whl `
  https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1/torchvision-0.24.1%2Brocm7.2.1-cp312-cp312-win_amd64.whl
```

Install the local AI package dependencies:

```powershell
.\ai\.local_data\rocm312\Scripts\python.exe -m pip install open_clip_torch "datasets>=4.8,<5" "opencv-python-headless>=4.11,<5" "transformers<5" "ftfy>=6.2,<7" "tqdm>=4.66,<5" "pytest>=9,<10"
```

Probe the local training runtime without running GPU compute:

```powershell
.\scripts\check_ai_training_runtime_low_load.ps1
```

The expected successful GPU-ready report includes either `cuda_available: true` with a ROCm/HIP version and an AMD Radeon
device name, or `directml_available: true` with a DirectML device. The default probe is metadata-only and does not run a
matrix multiplication.
If the probe falls back to CPU, inspect `backend_unavailable_reason`, `directml_imported`, and `directml_import_error`
before installing more packages or starting a training run. This separates a missing `torch-directml` package from an
OS-level device or driver problem.

To explicitly probe DirectML without GPU compute:

```powershell
.\scripts\check_ai_training_runtime_low_load.ps1 -Backend directml
```

Create or refresh the isolated DirectML environment under `ai/.local_data/`:

```powershell
.\scripts\setup_ai_directml_runtime.ps1
.\scripts\check_ai_training_runtime_low_load.ps1 `
  -PythonPath ai\.local_data\directml312\Scripts\python.exe `
  -Backend directml
```

After that environment exists, `.\scripts\check_ai_training_runtime_low_load.ps1 -Backend directml` automatically uses
`ai\.local_data\directml312\Scripts\python.exe` when no `-PythonPath` is provided. A global Python that lacks
`torch-directml` is therefore not treated as proof that the DirectML runtime is unavailable.

Summarize whether the expected discrete Radeon is visible to Windows and whether DirectML is using that device:

```powershell
.\scripts\diagnose_ai_windows_gpu_visibility.ps1 -RequireExpectedGpu -AllowFail
```

After the machine is stable, run a deliberately tiny GPU compute smoke:

```powershell
.\scripts\check_ai_training_runtime_low_load.ps1 -UseRocmPython -RunMatmul -MatrixSize 128 -MaxMatrixSize 512 -RequireGpu
```

For DirectML, keep the same small matrix limit:

```powershell
.\scripts\check_ai_training_runtime_low_load.ps1 -Backend directml -RunMatmul -MatrixSize 128 -MaxMatrixSize 512 -RequireGpu
```

If ROCm Python itself crashes while importing PyTorch, capture the failure without continuing into training:

```powershell
.\scripts\check_ai_training_runtime_low_load.ps1 -UseRocmPython -AllowProbeFailure
```

For a fuller read-only diagnostic that checks package metadata, visible Windows display adapters, ROCm DLL presence, and
the subprocess torch probe result:

```powershell
.\scripts\diagnose_ai_rocm_runtime.ps1 -RequireExpectedGpu -AllowFail
```

If this check fails, do not start large training jobs; fix the local ROCm/runtime setup first.
