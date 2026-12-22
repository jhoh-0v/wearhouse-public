from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from PIL import Image

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES
from ai.inference.region_detector_composition import (
    AuxiliaryCategoryRegionDetector,
    TiledRegionDetector,
    axis_starts,
    category_for_class,
    iou,
)
from ai.inference.representative_cropper import CropBounds, DetectedRegion, YoloFashionpediaDetector


DEFAULT_MIN_RECALL = 0.90
DEFAULT_MIN_CATEGORY_RECALL = 0.85
DEFAULT_MIN_SAMPLES_PER_CATEGORY = 50
DEFAULT_IOU_THRESHOLD = 0.20
DEFAULT_CONFIDENCE_THRESHOLD = 0.05
DEFAULT_MAX_CONFUSION_PAIR_RATIO = 0.10


@dataclass(frozen=True)
class PersonWornDetectionExample:
    original_image_path: Path
    expected_category: str
    expected_bounds: CropBounds
    filename: str
    metadata: dict[str, Any]


@dataclass(frozen=True)
class DetectionMatch:
    matched: bool
    predicted_category: str | None
    iou: float
    confidence: float
    source_class: str | None
    bounds: CropBounds | None
    reason: str | None
    raw_predicted_category: str | None = None
    category_refinement: str | None = None


class DetectionCategoryRefiner(Protocol):
    def refine(self, image: Image.Image, detection: DetectedRegion, raw_category: str | None) -> str | None:
        ...


class CropDetectionCategoryRefiner:
    """Refines coarse detector categories by classifying the detected crop."""

    def __init__(
        self,
        detection_categories: set[str],
        target_categories: set[str],
        padding_ratio: float = 0.08,
        padding_ratios: tuple[float, ...] | None = None,
    ) -> None:
        self._detection_categories = set(detection_categories)
        self._target_categories = set(target_categories)
        raw_ratios = padding_ratios if padding_ratios is not None else (padding_ratio,)
        self._padding_ratios = tuple(dict.fromkeys(max(0.0, ratio) for ratio in raw_ratios)) or (0.0,)
        self._pipeline = None
        self._cache: dict[tuple[int, int, int, int, int, str | None, float], str | None] = {}

    def refine(self, image: Image.Image, detection: DetectedRegion, raw_category: str | None) -> str | None:
        if raw_category not in self._detection_categories:
            return None

        fallback_refined: str | None = None
        for padding_ratio in self._padding_ratios:
            bounds = self._padded_bounds(image, detection.bounds, padding_ratio)
            key = (
                id(image),
                bounds.left,
                bounds.top,
                bounds.right,
                bounds.bottom,
                raw_category,
                padding_ratio,
            )
            refined = self._cache.get(key)
            if key not in self._cache:
                crop = image.crop(
                    (
                        bounds.left,
                        bounds.top,
                        bounds.right,
                        bounds.bottom,
                    )
                ).convert("RGB")
                output = self._precision_pipeline().analyze(crop)
                refined = output.category if output.category in self._target_categories else None
                self._cache[key] = refined

            if refined is not None and refined != raw_category:
                return refined
            fallback_refined = fallback_refined or refined

        return fallback_refined

    def _padded_bounds(self, image: Image.Image, bounds: CropBounds, padding_ratio: float) -> CropBounds:
        if padding_ratio <= 0:
            return bounds

        width, height = image.size
        crop_width = max(1, bounds.right - bounds.left)
        crop_height = max(1, bounds.bottom - bounds.top)
        pad_x = max(2, int(round(crop_width * padding_ratio)))
        pad_y = max(2, int(round(crop_height * padding_ratio)))
        return CropBounds(
            left=max(0, bounds.left - pad_x),
            top=max(0, bounds.top - pad_y),
            right=min(width, bounds.right + pad_x),
            bottom=min(height, bounds.bottom + pad_y),
        )

    def _precision_pipeline(self):
        if self._pipeline is None:
            from ai.pipelines.evaluate_clothing_recognition_quality import ManifestCropExtractor
            from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline

            self._pipeline = PrecisionClothingAnalysisPipeline(extractor=ManifestCropExtractor())
        return self._pipeline


def load_manifest(path: Path) -> list[PersonWornDetectionExample]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    raw_items = payload.get("items", payload if isinstance(payload, list) else [])
    examples: list[PersonWornDetectionExample] = []
    for raw_item in raw_items:
        if not isinstance(raw_item, dict):
            continue

        expected_category = str(raw_item.get("expected_category") or raw_item.get("category") or "")
        if expected_category not in CANONICAL_CATEGORIES:
            continue

        bbox = crop_bounds_from_bbox(raw_item.get("bbox"))
        if bbox is None:
            continue

        original_value = raw_item.get("original_file") or raw_item.get("source_image_file") or raw_item.get("full_image_file")
        if not original_value:
            continue

        image_path = resolve_manifest_path(str(original_value), path)
        examples.append(
            PersonWornDetectionExample(
                original_image_path=image_path,
                expected_category=expected_category,
                expected_bounds=bbox,
                filename=str(raw_item.get("filename") or image_path.name),
                metadata=dict(raw_item),
            )
        )

    if not examples:
        raise ValueError(f"No valid person-worn detection examples found in manifest: {path}")
    return examples


def resolve_manifest_path(value: str, manifest_path: Path) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    if path.exists():
        return path
    return manifest_path.parent / path


def crop_bounds_from_bbox(value: Any) -> CropBounds | None:
    if not isinstance(value, list) or len(value) != 4:
        return None
    try:
        x, y, width, height = [float(item) for item in value]
    except (TypeError, ValueError):
        return None
    if width <= 1 or height <= 1:
        return None
    left = int(round(x))
    top = int(round(y))
    return CropBounds(
        left=left,
        top=top,
        right=left + int(round(width)),
        bottom=top + int(round(height)),
    )


def select_examples(
    examples: list[PersonWornDetectionExample],
    max_examples: int | None = None,
    max_examples_per_category: int | None = None,
) -> list[PersonWornDetectionExample]:
    if max_examples_per_category is None:
        selected = list(examples)
    else:
        counts: Counter[str] = Counter()
        selected = []
        for example in examples:
            if counts[example.expected_category] >= max_examples_per_category:
                continue
            selected.append(example)
            counts[example.expected_category] += 1

    if max_examples is not None:
        selected = selected[: max(0, max_examples)]
    return selected


def detect_grouped(
    examples: list[PersonWornDetectionExample],
    detector: RegionDetector,
) -> dict[Path, list[DetectedRegion]]:
    image_paths = sorted({example.original_image_path for example in examples})
    detections_by_image: dict[Path, list[DetectedRegion]] = {}
    for image_path in image_paths:
        with Image.open(image_path) as image:
            detections_by_image[image_path] = detector.detect(image.convert("RGB"))
    return detections_by_image


def evaluate_examples(
    examples: list[PersonWornDetectionExample],
    detector: RegionDetector,
    min_recall: float = DEFAULT_MIN_RECALL,
    min_category_recall: float = DEFAULT_MIN_CATEGORY_RECALL,
    min_samples_per_category: int = DEFAULT_MIN_SAMPLES_PER_CATEGORY,
    iou_threshold: float = DEFAULT_IOU_THRESHOLD,
    category_refiner: DetectionCategoryRefiner | None = None,
    max_confusion_pair_ratio: float = DEFAULT_MAX_CONFUSION_PAIR_RATIO,
) -> dict[str, Any]:
    detections_by_image = detect_grouped(examples, detector)
    images_by_path: dict[Path, Image.Image] = {}
    rows = []
    for example in examples:
        detections = detections_by_image.get(example.original_image_path, [])
        image = None
        if category_refiner is not None:
            image = images_by_path.get(example.original_image_path)
            if image is None:
                image = Image.open(example.original_image_path).convert("RGB")
                images_by_path[example.original_image_path] = image
        match = best_match(example, detections, iou_threshold, image=image, category_refiner=category_refiner)
        region_match = best_region_match(example, detections, iou_threshold)
        rows.append(
            {
                "filename": example.filename,
                "original_file": str(example.original_image_path),
                "expected": example.expected_category,
                "acceptable_categories": acceptable_categories(example),
                "predicted": match.predicted_category,
                "raw_predicted": match.raw_predicted_category,
                "category_refinement": match.category_refinement,
                "matched": match.matched,
                "region_matched": region_match.matched,
                "region_iou": region_match.iou,
                "region_predicted": region_match.predicted_category,
                "region_confidence": region_match.confidence,
                "region_source_class": region_match.source_class,
                "region_detected_bounds": bounds_to_dict(region_match.bounds) if region_match.bounds is not None else None,
                "region_reason": region_match.reason,
                "iou": match.iou,
                "confidence": match.confidence,
                "source_class": match.source_class,
                "reason": match.reason,
                "expected_bounds": bounds_to_dict(example.expected_bounds),
                "detected_bounds": bounds_to_dict(match.bounds) if match.bounds is not None else None,
            }
        )

    for image in images_by_path.values():
        image.close()

    total = len(rows)
    matched = sum(1 for row in rows if row["matched"])
    region_matched = sum(1 for row in rows if row["region_matched"])
    by_category = {}
    for category in CANONICAL_CATEGORIES:
        category_rows = [row for row in rows if row["expected"] == category]
        category_total = len(category_rows)
        category_matched = sum(1 for row in category_rows if row["matched"])
        category_region_matched = sum(1 for row in category_rows if row["region_matched"])
        by_category[category] = {
            "matched": category_matched,
            "region_matched": category_region_matched,
            "total": category_total,
            "recall": round(category_matched / category_total, 4) if category_total else 0.0,
            "region_recall": round(category_region_matched / category_total, 4) if category_total else 0.0,
        }

    reason_counts = Counter(row["reason"] or "matched" for row in rows)
    failure_pairs = summarize_failure_pairs(rows)
    category_confusion_pairs = summarize_category_confusion_pairs(rows)
    refinement_summary = summarize_refinement(rows)
    findings = build_findings(
        matched / total if total else 0.0,
        by_category,
        min_recall,
        min_category_recall,
        min_samples_per_category,
        category_confusion_pairs,
        max_confusion_pair_ratio,
    )
    has_error = any(finding.get("severity") == "error" for finding in findings)
    return {
        "passed": not has_error,
        "recall": round(matched / total, 4) if total else 0.0,
        "region_recall": round(region_matched / total, 4) if total else 0.0,
        "matched": matched,
        "region_matched": region_matched,
        "total": total,
        "thresholds": {
            "min_recall": min_recall,
            "min_category_recall": min_category_recall,
            "min_samples_per_category": min_samples_per_category,
            "iou_threshold": iou_threshold,
            "max_confusion_pair_ratio": max_confusion_pair_ratio,
        },
        "by_category": by_category,
        "reason_counts": dict(sorted(reason_counts.items())),
        "failure_pairs": failure_pairs,
        "category_confusion_pairs": category_confusion_pairs,
        "refinement_summary": refinement_summary,
        "findings": findings,
        "errors": [row for row in rows if not row["matched"]],
    }


def best_match(
    example: PersonWornDetectionExample,
    detections: list[DetectedRegion],
    iou_threshold: float,
    image: Image.Image | None = None,
    category_refiner: DetectionCategoryRefiner | None = None,
) -> DetectionMatch:
    if not detections:
        return DetectionMatch(False, None, 0.0, 0.0, None, None, "no_detections")

    acceptable = set(acceptable_categories(example))
    scored: list[tuple[float, DetectedRegion, str | None, str | None, str | None]] = []
    for detection in detections:
        raw_category = category_for_class(detection.class_name)
        refined_category = (
            category_refiner.refine(image, detection, raw_category)
            if category_refiner is not None and image is not None
            else None
        )
        detected_category = refined_category or raw_category
        overlap = iou(example.expected_bounds, detection.bounds)
        scored.append((overlap, detection, detected_category, raw_category, refined_category))

    category_candidates = [
        (overlap, detection, detected_category, raw_category, refined_category)
        for overlap, detection, detected_category, raw_category, refined_category in scored
        if detected_category in acceptable
    ]
    if not category_candidates:
        overlap, detection, detected_category, raw_category, refined_category = max(scored, key=lambda item: item[0])
        return DetectionMatch(
            False,
            detected_category,
            round(overlap, 4),
            round(float(detection.confidence), 4),
            detection.class_name,
            detection.bounds,
            "no_compatible_category_detection",
            raw_category,
            refined_category,
        )

    overlap, detection, detected_category, raw_category, refined_category = max(
        category_candidates,
        key=lambda item: (item[0], item[1].confidence),
    )
    if overlap < iou_threshold:
        return DetectionMatch(
            False,
            detected_category,
            round(overlap, 4),
            round(float(detection.confidence), 4),
            detection.class_name,
            detection.bounds,
            "low_iou",
            raw_category,
            refined_category,
        )

    return DetectionMatch(
        True,
        detected_category,
        round(overlap, 4),
        round(float(detection.confidence), 4),
        detection.class_name,
        detection.bounds,
        None,
        raw_category,
        refined_category,
    )


def best_region_match(
    example: PersonWornDetectionExample,
    detections: list[DetectedRegion],
    iou_threshold: float,
) -> DetectionMatch:
    if not detections:
        return DetectionMatch(False, None, 0.0, 0.0, None, None, "no_detections")

    detection = max(detections, key=lambda candidate: iou(example.expected_bounds, candidate.bounds))
    overlap = iou(example.expected_bounds, detection.bounds)
    detected_category = category_for_class(detection.class_name)
    return DetectionMatch(
        overlap >= iou_threshold,
        detected_category,
        round(overlap, 4),
        round(float(detection.confidence), 4),
        detection.class_name,
        detection.bounds,
        None if overlap >= iou_threshold else "low_iou",
    )


def acceptable_categories(example: PersonWornDetectionExample) -> list[str]:
    values = [example.expected_category]
    raw_values = example.metadata.get("acceptable_categories")
    if isinstance(raw_values, list):
        values.extend(str(value) for value in raw_values if str(value) in CANONICAL_CATEGORIES)
    return sorted(dict.fromkeys(values))


def bounds_to_dict(bounds: CropBounds) -> dict[str, int]:
    return {
        "left": bounds.left,
        "top": bounds.top,
        "right": bounds.right,
        "bottom": bounds.bottom,
    }


def summarize_failure_pairs(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    total = len(rows)
    pairs: Counter[tuple[str, str, str]] = Counter()
    for row in rows:
        if row["matched"]:
            continue
        pairs[
            (
                str(row["expected"]),
                str(row["predicted"] or "none"),
                str(row["reason"] or "unknown"),
            )
        ] += 1

    return [
        {
            "expected": expected,
            "predicted": predicted,
            "reason": reason,
            "count": count,
            "ratio": round(count / total, 4) if total else 0.0,
        }
        for (expected, predicted, reason), count in sorted(
            pairs.items(),
            key=lambda item: (-item[1], item[0][0], item[0][1], item[0][2]),
        )
    ]


def summarize_category_confusion_pairs(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    total = len(rows)
    pairs: Counter[tuple[str, str]] = Counter()
    for row in rows:
        predicted = row.get("predicted")
        if row["matched"] or predicted is None:
            continue
        if predicted in set(row.get("acceptable_categories") or []):
            continue
        pairs[(str(row["expected"]), str(predicted))] += 1

    return [
        {
            "expected": expected,
            "predicted": predicted,
            "count": count,
            "ratio": round(count / total, 4) if total else 0.0,
        }
        for (expected, predicted), count in sorted(
            pairs.items(),
            key=lambda item: (-item[1], item[0][0], item[0][1]),
        )
    ]


def summarize_refinement(rows: list[dict[str, Any]]) -> dict[str, Any]:
    rows_with_raw_category = [row for row in rows if row.get("raw_predicted") is not None]
    rows_with_refinement = [row for row in rows if row.get("category_refinement") is not None]
    changed = [
        row
        for row in rows_with_refinement
        if row.get("category_refinement") != row.get("raw_predicted")
    ]
    enabled_matches = [
        row
        for row in rows
        if row["matched"]
        and row.get("category_refinement") in set(row.get("acceptable_categories") or [])
        and row.get("raw_predicted") not in set(row.get("acceptable_categories") or [])
    ]
    return {
        "rows_with_raw_category": len(rows_with_raw_category),
        "rows_with_refinement": len(rows_with_refinement),
        "changed_category": len(changed),
        "enabled_matches": len(enabled_matches),
    }


def build_findings(
    recall: float,
    by_category: dict[str, dict[str, float | int]],
    min_recall: float,
    min_category_recall: float,
    min_samples_per_category: int,
    category_confusion_pairs: list[dict[str, Any]] | None = None,
    max_confusion_pair_ratio: float = DEFAULT_MAX_CONFUSION_PAIR_RATIO,
) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    if recall < min_recall:
        findings.append(
            {
                "severity": "error",
                "code": "overall_detection_recall_below_threshold",
                "message": f"person-worn detection recall {recall:.4f} is below {min_recall:.4f}",
            }
        )

    for category, summary in by_category.items():
        total = int(summary["total"])
        category_recall = float(summary["recall"])
        if total < min_samples_per_category:
            findings.append(
                {
                    "severity": "error",
                    "code": "insufficient_category_samples",
                    "category": category,
                    "message": f"{category} has {total} samples; requires at least {min_samples_per_category}",
                }
            )
        elif total > 0 and category_recall < min_category_recall:
            findings.append(
                {
                    "severity": "error",
                    "code": "category_detection_recall_below_threshold",
                    "category": category,
                    "message": f"{category} detection recall {category_recall:.4f} is below {min_category_recall:.4f}",
                }
            )

    for pair in category_confusion_pairs or []:
        ratio = float(pair["ratio"])
        if ratio > max_confusion_pair_ratio:
            findings.append(
                {
                    "severity": "error",
                    "code": "dominant_category_confusion_pair_above_threshold",
                    "expected": pair["expected"],
                    "predicted": pair["predicted"],
                    "message": (
                        f"{pair['expected']}->{pair['predicted']} confusion ratio "
                        f"{ratio:.4f} is above {max_confusion_pair_ratio:.4f}"
                    ),
                }
            )
    return findings


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate item-level detection recall on person-worn source images.")
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--max-examples", type=int)
    parser.add_argument("--max-examples-per-category", type=int)
    parser.add_argument("--min-recall", type=float, default=DEFAULT_MIN_RECALL)
    parser.add_argument("--min-category-recall", type=float, default=DEFAULT_MIN_CATEGORY_RECALL)
    parser.add_argument("--min-samples-per-category", type=int, default=DEFAULT_MIN_SAMPLES_PER_CATEGORY)
    parser.add_argument("--iou-threshold", type=float, default=DEFAULT_IOU_THRESHOLD)
    parser.add_argument("--confidence-threshold", type=float, default=DEFAULT_CONFIDENCE_THRESHOLD)
    parser.add_argument("--max-confusion-pair-ratio", type=float, default=DEFAULT_MAX_CONFUSION_PAIR_RATIO)
    parser.add_argument(
        "--detector-model-path",
        type=Path,
        help="Optional local YOLO weights path, such as ai/.local_data/.../weights/best.pt.",
    )
    parser.add_argument(
        "--auxiliary-detector-model-path",
        type=Path,
        help="Optional local YOLO weights path used only for selected auxiliary categories.",
    )
    parser.add_argument(
        "--auxiliary-categories",
        nargs="+",
        choices=CANONICAL_CATEGORIES,
        default=[],
        help="Canonical categories allowed from the auxiliary detector.",
    )
    parser.add_argument("--auxiliary-confidence-threshold", type=float, default=0.05)
    parser.add_argument(
        "--auxiliary-tile-size",
        type=int,
        default=0,
        help="Run the auxiliary detector over overlapping tiles before merging detections. Disabled by default.",
    )
    parser.add_argument("--auxiliary-tile-overlap", type=float, default=0.25)
    parser.add_argument(
        "--auxiliary-tile-padding-ratio",
        type=float,
        default=0.0,
        help="Pad tiled auxiliary detections after remapping to the original image. Useful for tiny objects.",
    )
    parser.add_argument(
        "--crop-refine-footwear",
        action="store_true",
        help="Refine raw shoes/boots detector classes with the crop recognition pipeline before category matching.",
    )
    parser.add_argument(
        "--crop-refine-padding-ratio",
        type=float,
        default=0.08,
        help="Padding ratio around each detected crop before crop-refined category matching.",
    )
    args = parser.parse_args()

    examples = select_examples(load_manifest(args.manifest), args.max_examples, args.max_examples_per_category)
    detector: RegionDetector = YoloFashionpediaDetector(
        confidence_threshold=args.confidence_threshold,
        image_size=640,
        model_path=args.detector_model_path,
    )
    if args.auxiliary_detector_model_path is not None:
        auxiliary_detector: RegionDetector = YoloFashionpediaDetector(
            confidence_threshold=args.auxiliary_confidence_threshold,
            image_size=640,
            model_path=args.auxiliary_detector_model_path,
        )
        if args.auxiliary_tile_size > 0:
            auxiliary_detector = TiledRegionDetector(
                auxiliary_detector,
                tile_size=args.auxiliary_tile_size,
                overlap=args.auxiliary_tile_overlap,
                padding_ratio=args.auxiliary_tile_padding_ratio,
            )
        detector = AuxiliaryCategoryRegionDetector(
            primary=detector,
            auxiliary=auxiliary_detector,
            auxiliary_categories=set(args.auxiliary_categories),
            min_auxiliary_confidence=args.auxiliary_confidence_threshold,
        )
    category_refiner = (
        CropDetectionCategoryRefiner(
            {"shoes", "boots"},
            {"shoes", "boots"},
            padding_ratio=args.crop_refine_padding_ratio,
            padding_ratios=(
                (0.0, args.crop_refine_padding_ratio)
                if args.crop_refine_padding_ratio > 0
                else (0.0,)
            ),
        )
        if args.crop_refine_footwear
        else None
    )
    report = evaluate_examples(
        examples,
        detector,
        args.min_recall,
        args.min_category_recall,
        args.min_samples_per_category,
        args.iou_threshold,
        category_refiner=category_refiner,
        max_confusion_pair_ratio=args.max_confusion_pair_ratio,
    )
    encoded = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
