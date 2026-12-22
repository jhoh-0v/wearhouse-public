from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from ai.pipelines.compare_person_worn_detection_reports import compare_reports, load_report


def load_json(path: Path) -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Expected JSON object: {path}")
    return payload


def audit_readiness(
    dataset_report: dict[str, Any],
    baseline_report: dict[str, Any] | None = None,
    candidate_report: dict[str, Any] | None = None,
    target_categories: set[str] | None = None,
    min_train_samples: int = 50,
    min_validation_samples: int = 5,
) -> dict[str, Any]:
    targets = sorted(target_categories or set(dataset_report.get("counts", {}).keys()))
    findings: list[dict[str, Any]] = []
    category_rows = {}
    split_counts = dataset_report.get("split_counts", {})
    train_counts = dict(split_counts.get("train", {}))
    validation_counts = dict(split_counts.get("val", {}))
    total_counts = dict(dataset_report.get("counts", {}))
    bbox_statistics = dict(dataset_report.get("bbox_statistics") or dataset_report.get("tile_bbox_statistics", {}))
    original_bbox_statistics = dict(dataset_report.get("original_bbox_statistics", {}))
    source_label_counts = dict(dataset_report.get("source_label_counts", {}))

    for category in targets:
        train_count = int(train_counts.get(category, 0))
        validation_count = int(validation_counts.get(category, 0))
        total_count = int(total_counts.get(category, 0))
        stats = dict(bbox_statistics.get(category, {}))
        category_rows[category] = {
            "total_samples": total_count,
            "train_samples": train_count,
            "validation_samples": validation_count,
            "source_labels": dict(source_label_counts.get(category, {})),
            "bbox_statistics": stats,
            "original_bbox_statistics": dict(original_bbox_statistics.get(category, {})),
        }
        if train_count < min_train_samples:
            findings.append(
                {
                    "severity": "error",
                    "code": "insufficient_training_samples",
                    "category": category,
                    "message": f"{category} has {train_count} train samples; requires at least {min_train_samples}",
                }
            )
        if validation_count < min_validation_samples:
            findings.append(
                {
                    "severity": "error",
                    "code": "insufficient_validation_samples",
                    "category": category,
                    "message": f"{category} has {validation_count} validation samples; requires at least {min_validation_samples}",
                }
            )
        if total_count > 0 and float(stats.get("median_area_ratio", 0.0)) < 0.01:
            findings.append(
                {
                    "severity": "warning",
                    "code": "small_object_training_category",
                    "category": category,
                    "message": f"{category} median bbox area ratio is {float(stats.get('median_area_ratio', 0.0)):.4f}",
                }
            )

    comparison = None
    if baseline_report is not None and candidate_report is not None:
        comparison = compare_reports(
            baseline_report,
            candidate_report,
            require_no_category_regression=True,
            require_category_improvement=set(targets),
        )
        for finding in comparison.get("findings", []):
            findings.append({**finding, "source": "detector_comparison"})

    has_error = any(finding.get("severity") == "error" for finding in findings)
    return {
        "passed": not has_error,
        "target_categories": targets,
        "category_rows": category_rows,
        "comparison": comparison,
        "findings": findings,
        "next_actions": next_actions(findings),
    }


def next_actions(findings: list[dict[str, Any]]) -> list[str]:
    codes = {str(finding.get("code")) for finding in findings}
    actions = []
    if "insufficient_training_samples" in codes or "insufficient_validation_samples" in codes:
        actions.append("collect_or_export_more_target_category_samples_before_more_training")
    if "candidate_category_not_improved" in codes or "candidate_detection_recall_regressed" in codes:
        actions.append("do_not_promote_candidate_detector")
        actions.append("try_auxiliary_detector_only_after_target_category_improves")
    if "small_object_training_category" in codes:
        actions.append("consider_higher_image_size_or_small_object_tiling_for_target_category")
    if not actions:
        actions.append("candidate_is_ready_for_larger_heldout_evaluation")
    return actions


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit local detector training readiness and promotion evidence.")
    parser.add_argument("--dataset-report", required=True, type=Path)
    parser.add_argument("--baseline-report", type=Path)
    parser.add_argument("--candidate-report", type=Path)
    parser.add_argument("--target-category", action="append", default=[])
    parser.add_argument("--min-train-samples", type=int, default=50)
    parser.add_argument("--min-validation-samples", type=int, default=5)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    baseline = load_report(args.baseline_report) if args.baseline_report is not None else None
    candidate = load_report(args.candidate_report) if args.candidate_report is not None else None
    report = audit_readiness(
        load_json(args.dataset_report),
        baseline,
        candidate,
        target_categories=set(args.target_category),
        min_train_samples=args.min_train_samples,
        min_validation_samples=args.min_validation_samples,
    )
    encoded = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)
    if not report["passed"] and not args.allow_fail:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
