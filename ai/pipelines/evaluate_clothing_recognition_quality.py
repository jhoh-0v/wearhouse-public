from __future__ import annotations

import argparse
import json
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from PIL import Image

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES


DEFAULT_MIN_ACCURACY = 0.95
DEFAULT_MIN_CATEGORY_ACCURACY = 0.90
DEFAULT_MIN_SAMPLES_PER_CATEGORY = 50
DEFAULT_MAX_CONFUSION_PAIR_RATE = 0.10
DEFAULT_MIN_SUBTYPE_ACCURACY = 0.80
DEFAULT_MIN_TRYON_SLOT_ACCURACY = 0.90


@dataclass(frozen=True)
class RecognitionExample:
    image_path: Path
    expected_category: str
    filename: str
    metadata: dict[str, Any]


@dataclass(frozen=True)
class RecognitionPrediction:
    predicted_category: str | None
    extraction_mode: str | None = None
    quality_status: str | None = None
    warnings: tuple[str, ...] = ()
    predicted_subtype: str | None = None
    tryon_slot_hint: str | None = None
    score_debug: dict[str, dict[str, float]] | None = None


def scores_for_debug(scores: list[Any]) -> dict[str, float]:
    return {str(score.value): round(float(score.score), 6) for score in scores}


class ManifestCropExtractor:
    """Treats each manifest image as an already item-level clothing crop."""

    def extract(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        mode: str = "manifest_crop",
    ):
        from ai.inference.representative_cropper import CropBounds
        from ai.pipelines.virtual_tryon_garment_extraction import GarmentExtractionResult

        width, height = image.size
        return GarmentExtractionResult(
            image=image.convert("RGB"),
            mode="manifest_crop",
            category=None,
            source_classes=["manifest_crop"],
            bounds=CropBounds(left=0, top=0, right=width, bottom=height),
            canvas_size=(width, height),
            visible_ratio=1.0,
            confidence=1.0,
            warnings=[],
        )


def load_manifest(path: Path) -> list[RecognitionExample]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    raw_items = payload.get("items", payload if isinstance(payload, list) else [])
    examples: list[RecognitionExample] = []
    for raw_item in raw_items:
        if not isinstance(raw_item, dict):
            continue
        image_value = raw_item.get("file") or raw_item.get("image_path") or raw_item.get("path")
        expected_category = str(raw_item.get("expected_category") or raw_item.get("category") or "")
        if not image_value or expected_category not in CANONICAL_CATEGORIES:
            continue
        image_path = Path(str(image_value))
        examples.append(RecognitionExample(
            image_path=image_path,
            expected_category=expected_category,
            filename=str(raw_item.get("filename") or image_path.name),
            metadata=dict(raw_item),
        ))
    if not examples:
        raise ValueError(f"No valid recognition examples found in manifest: {path}")
    return examples


def select_examples(
    examples: list[RecognitionExample],
    max_examples: int | None = None,
    max_examples_per_category: int | None = None,
) -> list[RecognitionExample]:
    if max_examples_per_category is None:
        selected = list(examples)
    else:
        category_counts: Counter[str] = Counter()
        selected = []
        for example in examples:
            if category_counts[example.expected_category] >= max_examples_per_category:
                continue
            selected.append(example)
            category_counts[example.expected_category] += 1

    if max_examples is not None:
        selected = selected[: max(0, max_examples)]
    return selected


def example_key(example: RecognitionExample) -> str:
    return f"{example.expected_category}|{example.filename}|{example.image_path}"


def load_checkpoint_rows(path: Path | None) -> dict[str, dict[str, Any]]:
    if path is None or not path.exists():
        return {}

    rows: dict[str, dict[str, Any]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if not isinstance(row, dict):
            continue
        key = row.get("example_key")
        if isinstance(key, str) and key:
            rows[key] = row
    return rows


def append_checkpoint_row(path: Path, row: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")


def predict_with_precision_pipeline(example: RecognitionExample) -> RecognitionPrediction:
    from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline

    pipeline = get_precision_pipeline()
    image = Image.open(example.image_path).convert("RGB")
    output = pipeline.analyze(image)
    return RecognitionPrediction(
        predicted_category=output.category,
        extraction_mode=output.extraction.mode,
        quality_status=output.quality.status,
        warnings=tuple(output.extraction.warnings),
        predicted_subtype=output.subtype,
        tryon_slot_hint=output.tryon_slot_hint,
        score_debug={
            "category_scores": scores_for_debug(output.tag_scores.get("category", [])),
            "classifier_scores": scores_for_debug(output.tag_scores.get("category_classifier", [])),
        },
    )


def predict_with_cropped_precision_pipeline(example: RecognitionExample) -> RecognitionPrediction:
    pipeline = get_cropped_precision_pipeline()
    image = Image.open(example.image_path).convert("RGB")
    output = pipeline.analyze(image)
    return RecognitionPrediction(
        predicted_category=output.category,
        extraction_mode=output.extraction.mode,
        quality_status=output.quality.status,
        warnings=tuple(output.extraction.warnings),
        predicted_subtype=output.subtype,
        tryon_slot_hint=output.tryon_slot_hint,
        score_debug={
            "category_scores": scores_for_debug(output.tag_scores.get("category", [])),
            "classifier_scores": scores_for_debug(output.tag_scores.get("category_classifier", [])),
        },
    )


def make_precision_predictor(
    input_mode: str,
    category_classifier_path: Path | None = None,
) -> Callable[[RecognitionExample], RecognitionPrediction]:
    if category_classifier_path is None:
        return predict_with_cropped_precision_pipeline if input_mode == "cropped" else predict_with_precision_pipeline

    from ai.inference.clothing_category_classifier import ClothingCategoryClassifier
    from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline

    classifier = ClothingCategoryClassifier.from_path(category_classifier_path)
    extractor = ManifestCropExtractor() if input_mode == "cropped" else None
    pipeline = PrecisionClothingAnalysisPipeline(
        extractor=extractor,
        category_classifier=classifier,
    )

    def predict(example: RecognitionExample) -> RecognitionPrediction:
        image = Image.open(example.image_path).convert("RGB")
        output = pipeline.analyze(image)
        return RecognitionPrediction(
            predicted_category=output.category,
            extraction_mode=output.extraction.mode,
            quality_status=output.quality.status,
            warnings=tuple(output.extraction.warnings),
            predicted_subtype=output.subtype,
            tryon_slot_hint=output.tryon_slot_hint,
            score_debug={
                "category_scores": scores_for_debug(output.tag_scores.get("category", [])),
                "classifier_scores": scores_for_debug(output.tag_scores.get("category_classifier", [])),
            },
        )

    return predict


_PRECISION_PIPELINE = None
_CROPPED_PRECISION_PIPELINE = None


def get_precision_pipeline():
    global _PRECISION_PIPELINE
    if _PRECISION_PIPELINE is None:
        from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline

        _PRECISION_PIPELINE = PrecisionClothingAnalysisPipeline()
    return _PRECISION_PIPELINE


def get_cropped_precision_pipeline():
    global _CROPPED_PRECISION_PIPELINE
    if _CROPPED_PRECISION_PIPELINE is None:
        from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline

        _CROPPED_PRECISION_PIPELINE = PrecisionClothingAnalysisPipeline(extractor=ManifestCropExtractor())
    return _CROPPED_PRECISION_PIPELINE


def evaluate_examples(
    examples: list[RecognitionExample],
    predictor: Callable[[RecognitionExample], RecognitionPrediction],
    min_accuracy: float = DEFAULT_MIN_ACCURACY,
    min_category_accuracy: float = DEFAULT_MIN_CATEGORY_ACCURACY,
    min_samples_per_category: int = DEFAULT_MIN_SAMPLES_PER_CATEGORY,
    max_confusion_pair_rate: float = DEFAULT_MAX_CONFUSION_PAIR_RATE,
    min_subtype_accuracy: float = DEFAULT_MIN_SUBTYPE_ACCURACY,
    min_tryon_slot_accuracy: float = DEFAULT_MIN_TRYON_SLOT_ACCURACY,
    cooldown_seconds: float = 0.0,
    checkpoint_output: Path | None = None,
    resume_from_checkpoint: bool = False,
    max_new_examples: int | None = None,
    allow_partial: bool = False,
    include_score_debug: bool = False,
) -> dict[str, Any]:
    rows = []
    checkpoint_rows = load_checkpoint_rows(checkpoint_output) if resume_from_checkpoint else {}
    confusion = Counter()
    correct = 0
    warning_counts = Counter()
    mode_counts = Counter()
    quality_counts = Counter()
    new_examples = 0

    for example in examples:
        key = example_key(example)
        checkpoint_row = checkpoint_rows.get(key)
        if checkpoint_row is not None:
            rows.append(checkpoint_row)
            continue

        if max_new_examples is not None and new_examples >= max(0, max_new_examples):
            continue

        prediction = predictor(example)
        new_examples += 1
        if cooldown_seconds > 0:
            time.sleep(cooldown_seconds)
        predicted = prediction.predicted_category
        expected_subtype = example.metadata.get("expected_subtype")
        expected_tryon_slot = example.metadata.get("expected_tryon_slot") or example.metadata.get("expected_tryon_slot_hint")
        is_correct = is_category_prediction_acceptable(example, predicted)
        subtype_correct = (
            prediction.predicted_subtype == expected_subtype
            if isinstance(expected_subtype, str) and expected_subtype
            else None
        )
        tryon_slot_correct = (
            is_tryon_slot_compatible(str(expected_tryon_slot), prediction.tryon_slot_hint)
            if isinstance(expected_tryon_slot, str) and expected_tryon_slot
            else None
        )
        correct += int(is_correct)
        confusion[(example.expected_category, predicted or "none")] += 1
        mode_counts[prediction.extraction_mode or "unknown"] += 1
        quality_counts[prediction.quality_status or "unknown"] += 1
        for warning in prediction.warnings:
            warning_counts[warning] += 1
        row = {
            "example_key": key,
            "filename": example.filename,
            "expected": example.expected_category,
            "acceptable_categories": acceptable_categories(example),
            "predicted": predicted,
            "correct": is_correct,
            "expected_subtype": expected_subtype,
            "predicted_subtype": prediction.predicted_subtype,
            "subtype_correct": subtype_correct,
            "expected_tryon_slot": expected_tryon_slot,
            "tryon_slot_hint": prediction.tryon_slot_hint,
            "tryon_slot_correct": tryon_slot_correct,
            "extraction_mode": prediction.extraction_mode,
            "quality_status": prediction.quality_status,
            "warnings": list(prediction.warnings),
        }
        if include_score_debug and prediction.score_debug:
            row["score_debug"] = prediction.score_debug
        rows.append(row)
        if checkpoint_output is not None:
            append_checkpoint_row(checkpoint_output, row)

    correct = sum(1 for row in rows if row["correct"])
    confusion = Counter(
        (row["expected"], row["predicted"] or "none")
        for row in rows
        if not row["correct"]
    )
    mode_counts = Counter(row["extraction_mode"] or "unknown" for row in rows)
    quality_counts = Counter(row["quality_status"] or "unknown" for row in rows)
    warning_counts = Counter(warning for row in rows for warning in row["warnings"])

    total = len(rows)
    planned_total = len(examples)
    pending_total = max(0, planned_total - total)
    category_counts = Counter(row["expected"] for row in rows)
    by_category = {}
    for category in CANONICAL_CATEGORIES:
        count = category_counts.get(category, 0)
        category_correct = sum(
            1
            for row in rows
            if row["expected"] == category and row["correct"]
        )
        by_category[category] = {
            "correct": category_correct,
            "total": count,
            "accuracy": round(category_correct / count, 4) if count else 0.0,
        }

    accuracy = correct / total if total else 0.0
    subtype_rows = [row for row in rows if row["subtype_correct"] is not None]
    tryon_slot_rows = [row for row in rows if row["tryon_slot_correct"] is not None]
    subtype_correct_count = sum(1 for row in subtype_rows if row["subtype_correct"])
    tryon_slot_correct_count = sum(1 for row in tryon_slot_rows if row["tryon_slot_correct"])
    subtype_summary = {
        "correct": subtype_correct_count,
        "total": len(subtype_rows),
        "accuracy": round(subtype_correct_count / len(subtype_rows), 4) if subtype_rows else None,
    }
    tryon_slot_summary = {
        "correct": tryon_slot_correct_count,
        "total": len(tryon_slot_rows),
        "accuracy": round(tryon_slot_correct_count / len(tryon_slot_rows), 4) if tryon_slot_rows else None,
    }
    findings = build_findings(
        accuracy,
        by_category,
        total,
        confusion,
        subtype_summary,
        tryon_slot_summary,
        min_accuracy,
        min_category_accuracy,
        min_samples_per_category,
        max_confusion_pair_rate,
        min_subtype_accuracy,
        min_tryon_slot_accuracy,
    )
    if pending_total > 0:
        findings.append({
            "severity": "warning" if allow_partial else "error",
            "code": "partial_evaluation_incomplete",
            "message": f"{pending_total} of {planned_total} planned examples are still pending.",
        })
    has_error = any(finding.get("severity") == "error" for finding in findings)
    return {
        "passed": not has_error,
        "complete": pending_total == 0,
        "accuracy": round(accuracy, 4),
        "correct": correct,
        "total": total,
        "planned_total": planned_total,
        "pending_total": pending_total,
        "new_examples": new_examples,
        "thresholds": {
            "min_accuracy": min_accuracy,
            "min_category_accuracy": min_category_accuracy,
            "min_samples_per_category": min_samples_per_category,
            "max_confusion_pair_rate": max_confusion_pair_rate,
            "min_subtype_accuracy": min_subtype_accuracy,
            "min_tryon_slot_accuracy": min_tryon_slot_accuracy,
        },
        "by_category": by_category,
        "subtype": subtype_summary,
        "tryon_slot": tryon_slot_summary,
        "confusion": {
            f"{actual}->{predicted}": count
            for (actual, predicted), count in sorted(confusion.items())
        },
        "mode_counts": dict(sorted(mode_counts.items())),
        "quality_counts": dict(sorted(quality_counts.items())),
        "warning_counts": dict(sorted(warning_counts.items())),
        "findings": findings,
        "errors": [
            row
            for row in rows
            if not row["correct"] or row["subtype_correct"] is False or row["tryon_slot_correct"] is False
        ],
    }


def build_findings(
    accuracy: float,
    by_category: dict[str, dict[str, float | int]],
    total: int,
    confusion: Counter[tuple[str, str]],
    subtype_summary: dict[str, Any],
    tryon_slot_summary: dict[str, Any],
    min_accuracy: float,
    min_category_accuracy: float,
    min_samples_per_category: int,
    max_confusion_pair_rate: float,
    min_subtype_accuracy: float,
    min_tryon_slot_accuracy: float,
) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    if accuracy < min_accuracy:
        findings.append({
            "severity": "error",
            "code": "overall_accuracy_below_threshold",
            "message": f"overall accuracy {accuracy:.4f} is below {min_accuracy:.4f}",
        })

    for category, summary in by_category.items():
        total_for_category = int(summary["total"])
        category_accuracy = float(summary["accuracy"])
        if total_for_category < min_samples_per_category:
            findings.append({
                "severity": "error",
                "code": "insufficient_category_samples",
                "category": category,
                "message": f"{category} has {total_for_category} samples; requires at least {min_samples_per_category}",
            })
        elif total_for_category > 0 and category_accuracy < min_category_accuracy:
            findings.append({
                "severity": "error",
                "code": "category_accuracy_below_threshold",
                "category": category,
                "message": f"{category} accuracy {category_accuracy:.4f} is below {min_category_accuracy:.4f}",
            })

    for (actual, predicted), count in sorted(confusion.items()):
        if actual == predicted:
            continue
        pair_rate = count / max(1, total)
        if pair_rate > max_confusion_pair_rate:
            findings.append({
                "severity": "error",
                "code": "confusion_pair_rate_above_threshold",
                "actual": actual,
                "predicted": predicted,
                "message": f"{actual}->{predicted} confusion rate {pair_rate:.4f} is above {max_confusion_pair_rate:.4f}",
            })

    subtype_accuracy = subtype_summary.get("accuracy")
    if subtype_summary.get("total", 0) > 0 and subtype_accuracy is not None and subtype_accuracy < min_subtype_accuracy:
        findings.append({
            "severity": "error",
            "code": "subtype_accuracy_below_threshold",
            "message": f"subtype accuracy {subtype_accuracy:.4f} is below {min_subtype_accuracy:.4f}",
        })

    tryon_slot_accuracy = tryon_slot_summary.get("accuracy")
    if (
        tryon_slot_summary.get("total", 0) > 0
        and tryon_slot_accuracy is not None
        and tryon_slot_accuracy < min_tryon_slot_accuracy
    ):
        findings.append({
            "severity": "error",
            "code": "tryon_slot_accuracy_below_threshold",
            "message": f"try-on slot accuracy {tryon_slot_accuracy:.4f} is below {min_tryon_slot_accuracy:.4f}",
        })
    return findings


def is_tryon_slot_compatible(expected: str, predicted: str | None) -> bool:
    if predicted == expected:
        return True
    if predicted is None:
        return False

    compatible_slots = {
        "footwear_low": {"footwear_low", "footwear_open", "footwear_heeled"},
        "outer_layer": {"outer_layer", "outer_layer_long", "outer_layer_sleeveless"},
        "lower_body": {"lower_body", "lower_body_short", "lower_body_skirt"},
        "full_body": {"full_body", "full_body_dress", "full_body_pants"},
        "carried_item": {"carried_item", "carried_item_back"},
    }
    return predicted in compatible_slots.get(expected, set())


def acceptable_categories(example: RecognitionExample) -> list[str]:
    raw_values = example.metadata.get("acceptable_categories")
    values = [example.expected_category]
    if isinstance(raw_values, list):
        values.extend(str(value) for value in raw_values if str(value) in CANONICAL_CATEGORIES)
    return sorted(dict.fromkeys(values))


def is_category_prediction_acceptable(example: RecognitionExample, predicted: str | None) -> bool:
    return predicted in acceptable_categories(example)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate WearHouse clothing recognition production quality gates.")
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--min-accuracy", type=float, default=DEFAULT_MIN_ACCURACY)
    parser.add_argument("--min-category-accuracy", type=float, default=DEFAULT_MIN_CATEGORY_ACCURACY)
    parser.add_argument("--min-samples-per-category", type=int, default=DEFAULT_MIN_SAMPLES_PER_CATEGORY)
    parser.add_argument("--max-confusion-pair-rate", type=float, default=DEFAULT_MAX_CONFUSION_PAIR_RATE)
    parser.add_argument("--min-subtype-accuracy", type=float, default=DEFAULT_MIN_SUBTYPE_ACCURACY)
    parser.add_argument("--min-tryon-slot-accuracy", type=float, default=DEFAULT_MIN_TRYON_SLOT_ACCURACY)
    parser.add_argument("--max-examples", type=int)
    parser.add_argument("--max-examples-per-category", type=int)
    parser.add_argument("--cooldown-seconds", type=float, default=0.0)
    parser.add_argument("--checkpoint-output", type=Path)
    parser.add_argument("--resume-from-checkpoint", action="store_true")
    parser.add_argument("--max-new-examples", type=int)
    parser.add_argument("--allow-partial", action="store_true")
    parser.add_argument("--category-classifier-path", type=Path)
    parser.add_argument(
        "--include-score-debug",
        action="store_true",
        help="Include category and classifier score snapshots in error rows for local AI debugging.",
    )
    parser.add_argument(
        "--input-mode",
        choices=["auto", "cropped"],
        default="auto",
        help="Use auto for detector-based evaluation, or cropped when manifest images are already item-level crops.",
    )
    args = parser.parse_args()

    predictor = make_precision_predictor(args.input_mode, args.category_classifier_path)
    examples = select_examples(load_manifest(args.manifest), args.max_examples, args.max_examples_per_category)
    report = evaluate_examples(
        examples,
        predictor,
        args.min_accuracy,
        args.min_category_accuracy,
        args.min_samples_per_category,
        args.max_confusion_pair_rate,
        args.min_subtype_accuracy,
        args.min_tryon_slot_accuracy,
        args.cooldown_seconds,
        args.checkpoint_output,
        args.resume_from_checkpoint,
        args.max_new_examples,
        args.allow_partial,
        args.include_score_debug,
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
