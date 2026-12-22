from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def load_report(path: Path) -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Report must be a JSON object: {path}")
    return payload


def compare_reports(
    baseline: dict[str, Any],
    candidate: dict[str, Any],
    min_recall_delta: float = 0.0,
    require_no_category_regression: bool = False,
    require_category_improvement: set[str] | None = None,
) -> dict[str, Any]:
    baseline_recall = float(baseline.get("recall", 0.0))
    candidate_recall = float(candidate.get("recall", 0.0))
    baseline_region_recall = float(baseline.get("region_recall", 0.0))
    candidate_region_recall = float(candidate.get("region_recall", 0.0))

    by_category = compare_categories(
        dict(baseline.get("by_category", {})),
        dict(candidate.get("by_category", {})),
    )
    findings = []
    recall_delta = candidate_recall - baseline_recall
    if recall_delta < min_recall_delta:
        findings.append(
            {
                "severity": "error",
                "code": "candidate_detection_recall_regressed",
                "message": (
                    f"candidate recall delta {recall_delta:.4f} is below required "
                    f"{min_recall_delta:.4f}"
                ),
            }
        )

    if require_no_category_regression:
        for category, row in by_category.items():
            if float(row["recall_delta"]) < 0:
                findings.append(
                    {
                        "severity": "error",
                        "code": "candidate_category_recall_regressed",
                        "category": category,
                        "message": f"{category} recall delta {float(row['recall_delta']):.4f} is below 0.0000",
                    }
                )

    for category in sorted(require_category_improvement or set()):
        row = by_category.get(category)
        if row is None or int(row["candidate_total"]) == 0:
            findings.append(
                {
                    "severity": "error",
                    "code": "candidate_category_missing",
                    "category": category,
                    "message": f"{category} is missing from the candidate report",
                }
            )
            continue
        if float(row["recall_delta"]) <= 0:
            findings.append(
                {
                    "severity": "error",
                    "code": "candidate_category_not_improved",
                    "category": category,
                    "message": f"{category} recall delta {float(row['recall_delta']):.4f} must be greater than 0.0000",
                }
            )

    has_error = any(finding["severity"] == "error" for finding in findings)
    return {
        "passed": not has_error,
        "baseline": {
            "matched": int(baseline.get("matched", 0)),
            "total": int(baseline.get("total", 0)),
            "recall": baseline_recall,
            "region_recall": baseline_region_recall,
        },
        "candidate": {
            "matched": int(candidate.get("matched", 0)),
            "total": int(candidate.get("total", 0)),
            "recall": candidate_recall,
            "region_recall": candidate_region_recall,
        },
        "delta": {
            "recall": round(recall_delta, 4),
            "region_recall": round(candidate_region_recall - baseline_region_recall, 4),
        },
        "by_category": by_category,
        "findings": findings,
    }


def compare_categories(
    baseline_by_category: dict[str, Any],
    candidate_by_category: dict[str, Any],
) -> dict[str, dict[str, float | int]]:
    categories = sorted(set(baseline_by_category) | set(candidate_by_category))
    rows: dict[str, dict[str, float | int]] = {}
    for category in categories:
        baseline = baseline_by_category.get(category, {})
        candidate = candidate_by_category.get(category, {})
        baseline_recall = float(baseline.get("recall", 0.0))
        candidate_recall = float(candidate.get("recall", 0.0))
        baseline_region_recall = float(baseline.get("region_recall", 0.0))
        candidate_region_recall = float(candidate.get("region_recall", 0.0))
        rows[category] = {
            "baseline_total": int(baseline.get("total", 0)),
            "candidate_total": int(candidate.get("total", 0)),
            "baseline_recall": baseline_recall,
            "candidate_recall": candidate_recall,
            "recall_delta": round(candidate_recall - baseline_recall, 4),
            "region_recall_delta": round(candidate_region_recall - baseline_region_recall, 4),
        }
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare baseline and candidate person-worn detector reports.")
    parser.add_argument("--baseline", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--min-recall-delta", default=0.0, type=float)
    parser.add_argument("--require-no-category-regression", action="store_true")
    parser.add_argument(
        "--require-category-improvement",
        action="append",
        choices=[
            "top",
            "bottom",
            "outerwear",
            "dress",
            "shoes",
            "boots",
            "bag",
            "accessory",
        ],
        default=[],
        help="Require a positive recall delta for this category. May be repeated.",
    )
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = compare_reports(
        load_report(args.baseline),
        load_report(args.candidate),
        min_recall_delta=args.min_recall_delta,
        require_no_category_regression=args.require_no_category_regression,
        require_category_improvement=set(args.require_category_improvement),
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
