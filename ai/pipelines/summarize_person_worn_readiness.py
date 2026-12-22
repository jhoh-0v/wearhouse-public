from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES


DEFAULT_MIN_RECALL = 0.90
DEFAULT_MIN_CATEGORY_RECALL = 0.85
DEFAULT_MIN_SAMPLES_PER_CATEGORY = 50


def load_report(path: Path) -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Report must be a JSON object: {path}")
    return payload


def summarize_reports(
    reports: list[tuple[str, dict[str, Any]]],
    min_recall: float = DEFAULT_MIN_RECALL,
    min_category_recall: float = DEFAULT_MIN_CATEGORY_RECALL,
    min_samples_per_category: int = DEFAULT_MIN_SAMPLES_PER_CATEGORY,
) -> dict[str, Any]:
    by_category = {}
    source_reports = []
    diagnostic_gaps = []
    for label, report in reports:
        source_reports.append(source_summary(label, report))
        missing_fields = missing_diagnostic_fields(report)
        if missing_fields:
            diagnostic_gaps.append({
                "label": label,
                "missing_fields": missing_fields,
            })

    for category in CANONICAL_CATEGORIES:
        rows = [
            dict(report.get("by_category", {}).get(category, {}))
            for _, report in reports
        ]
        total = sum(int(row.get("total", 0)) for row in rows)
        matched = sum(int(row.get("matched", 0)) for row in rows)
        region_matched = sum(int(row.get("region_matched", 0)) for row in rows)
        by_category[category] = {
            "matched": matched,
            "region_matched": region_matched,
            "total": total,
            "recall": round(matched / total, 4) if total else 0.0,
            "region_recall": round(region_matched / total, 4) if total else 0.0,
            "source_totals": {
                label: int(report.get("by_category", {}).get(category, {}).get("total", 0))
                for label, report in reports
            },
        }

    total = sum(row["total"] for row in by_category.values())
    matched = sum(row["matched"] for row in by_category.values())
    region_matched = sum(row["region_matched"] for row in by_category.values())
    recall = round(matched / total, 4) if total else 0.0
    category_confusion_pairs = aggregate_category_confusion_pairs([report for _, report in reports], total)
    failure_pairs = aggregate_failure_pairs([report for _, report in reports], total)
    refinement_summary = aggregate_refinement_summary([report for _, report in reports])
    findings = build_findings(
        recall,
        by_category,
        min_recall,
        min_category_recall,
        min_samples_per_category,
        category_confusion_pairs,
        diagnostic_gaps,
    )
    return {
        "passed": not any(finding["severity"] == "error" for finding in findings),
        "recall": recall,
        "region_recall": round(region_matched / total, 4) if total else 0.0,
        "matched": matched,
        "region_matched": region_matched,
        "total": total,
        "thresholds": {
            "min_recall": min_recall,
            "min_category_recall": min_category_recall,
            "min_samples_per_category": min_samples_per_category,
        },
        "by_category": by_category,
        "category_confusion_pairs": category_confusion_pairs,
        "failure_pairs": failure_pairs,
        "refinement_summary": refinement_summary,
        "diagnostic_gaps": diagnostic_gaps,
        "source_reports": source_reports,
        "findings": findings,
        "next_actions": next_actions(findings),
    }


def source_summary(label: str, report: dict[str, Any]) -> dict[str, Any]:
    return {
        "label": label,
        "matched": int(report.get("matched", 0)),
        "region_matched": int(report.get("region_matched", 0)),
        "total": int(report.get("total", 0)),
        "recall": float(report.get("recall", 0.0)),
        "region_recall": float(report.get("region_recall", 0.0)),
        "categories": {
            category: int(report.get("by_category", {}).get(category, {}).get("total", 0))
            for category in CANONICAL_CATEGORIES
            if int(report.get("by_category", {}).get(category, {}).get("total", 0)) > 0
        },
    }


def missing_diagnostic_fields(report: dict[str, Any]) -> list[str]:
    required_fields = [
        "category_confusion_pairs",
        "failure_pairs",
        "refinement_summary",
    ]
    return [field for field in required_fields if field not in report]


def aggregate_category_confusion_pairs(reports: list[dict[str, Any]], total: int) -> list[dict[str, Any]]:
    pairs: dict[tuple[str, str], int] = {}
    for report in reports:
        for row in report.get("category_confusion_pairs", []):
            key = (str(row.get("expected") or ""), str(row.get("predicted") or ""))
            if not key[0] or not key[1]:
                continue
            pairs[key] = pairs.get(key, 0) + int(row.get("count", 0))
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


def aggregate_failure_pairs(reports: list[dict[str, Any]], total: int) -> list[dict[str, Any]]:
    pairs: dict[tuple[str, str, str], int] = {}
    for report in reports:
        for row in report.get("failure_pairs", []):
            key = (
                str(row.get("expected") or ""),
                str(row.get("predicted") or "none"),
                str(row.get("reason") or "unknown"),
            )
            if not key[0]:
                continue
            pairs[key] = pairs.get(key, 0) + int(row.get("count", 0))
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


def aggregate_refinement_summary(reports: list[dict[str, Any]]) -> dict[str, int]:
    totals = {
        "rows_with_raw_category": 0,
        "rows_with_refinement": 0,
        "changed_category": 0,
        "enabled_matches": 0,
    }
    for report in reports:
        summary = report.get("refinement_summary", {})
        if not isinstance(summary, dict):
            continue
        for key in totals:
            totals[key] += int(summary.get(key, 0))
    return totals


def build_findings(
    recall: float,
    by_category: dict[str, dict[str, Any]],
    min_recall: float,
    min_category_recall: float,
    min_samples_per_category: int,
    category_confusion_pairs: list[dict[str, Any]] | None = None,
    diagnostic_gaps: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for gap in diagnostic_gaps or []:
        fields = ", ".join(gap["missing_fields"])
        findings.append(
            {
                "severity": "error",
                "code": "source_report_missing_person_worn_diagnostics",
                "source": gap["label"],
                "message": f"{gap['label']} source report is missing diagnostic fields: {fields}",
            }
        )

    if recall < min_recall:
        findings.append(
            {
                "severity": "error",
                "code": "combined_recall_below_threshold",
                "message": f"combined person-worn recall {recall:.4f} is below {min_recall:.4f}",
            }
        )

    for category, row in by_category.items():
        total = int(row["total"])
        category_recall = float(row["recall"])
        if total < min_samples_per_category:
            findings.append(
                {
                    "severity": "error",
                    "code": "combined_category_samples_below_threshold",
                    "category": category,
                    "message": f"{category} has {total} samples; requires at least {min_samples_per_category}",
                }
            )
        elif category_recall < min_category_recall:
            findings.append(
                {
                    "severity": "error",
                    "code": "combined_category_recall_below_threshold",
                    "category": category,
                    "message": f"{category} recall {category_recall:.4f} is below {min_category_recall:.4f}",
                }
            )
    for pair in category_confusion_pairs or []:
        if float(pair["ratio"]) > 0.10:
            findings.append(
                {
                    "severity": "error",
                    "code": "combined_dominant_category_confusion_pair_above_threshold",
                    "expected": pair["expected"],
                    "predicted": pair["predicted"],
                    "message": (
                        f"{pair['expected']}->{pair['predicted']} combined confusion ratio "
                        f"{float(pair['ratio']):.4f} is above 0.1000"
                    ),
                }
            )
    return findings


def next_actions(findings: list[dict[str, Any]]) -> list[str]:
    codes = {finding["code"] for finding in findings}
    actions = []
    if "combined_category_samples_below_threshold" in codes:
        actions.append("collect_or_export_more_heldout_samples_for_undercovered_categories")
    if "combined_category_recall_below_threshold" in codes or "combined_recall_below_threshold" in codes:
        actions.append("improve_detector_or_crop_refinement_before_release_candidate")
    if "combined_dominant_category_confusion_pair_above_threshold" in codes:
        actions.append("inspect_dominant_person_worn_confusion_pairs")
    if "source_report_missing_person_worn_diagnostics" in codes:
        actions.append("regenerate_person_worn_detection_reports_with_diagnostics")
    if not actions:
        actions.append("person_worn_detection_coverage_is_ready_for_larger_release_candidate_evaluation")
    return actions


def parse_report_argument(value: str) -> tuple[str, Path]:
    if "=" in value:
        label, path = value.split("=", 1)
        label = label.strip()
        if not label:
            raise ValueError("Report label must not be empty.")
        return label, Path(path)
    path = Path(value)
    return path.stem, path


def main() -> None:
    parser = argparse.ArgumentParser(description="Summarize person-worn readiness across multiple detector reports.")
    parser.add_argument(
        "--report",
        action="append",
        required=True,
        help="Report path or label=path. May be repeated.",
    )
    parser.add_argument("--output", type=Path)
    parser.add_argument("--min-recall", type=float, default=DEFAULT_MIN_RECALL)
    parser.add_argument("--min-category-recall", type=float, default=DEFAULT_MIN_CATEGORY_RECALL)
    parser.add_argument("--min-samples-per-category", type=int, default=DEFAULT_MIN_SAMPLES_PER_CATEGORY)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report_paths = [parse_report_argument(value) for value in args.report]
    report = summarize_reports(
        [(label, load_report(path)) for label, path in report_paths],
        min_recall=args.min_recall,
        min_category_recall=args.min_category_recall,
        min_samples_per_category=args.min_samples_per_category,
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
