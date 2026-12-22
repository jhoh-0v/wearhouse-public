from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


CANONICAL_CATEGORIES = ("top", "bottom", "outerwear", "dress", "shoes", "boots", "bag", "accessory")
REQUIRED_SCORECARD_CASE_TERMS = ("interview", "exercise", "date", "travel", "excluded", "rainy", "snowy", "hot")
REQUIRED_LOCAL_CLOSET_CASE_TERMS = ("interview", "exercise", "date", "travel", "excluded", "snowy")
REQUIRED_TRYON_FLAGS = (
    "boot_reference_too_small_for_shaft_preservation",
    "source_crop_may_be_truncated",
    "requires_product_or_generative_reference",
)


def summarize_readiness(
    person_worn_report: dict[str, Any],
    recommendation_scorecard_report: dict[str, Any],
    recommendation_robustness_report: dict[str, Any],
    virtual_tryon_preparation_report: dict[str, Any],
    local_closet_smoke_report: dict[str, Any],
    actual_photo_smoke_report: dict[str, Any] | None = None,
    min_person_recall: float = 0.90,
    min_category_recall: float = 0.85,
    min_samples_per_category: int = 50,
    max_robustness_average_delta: float = -0.50,
) -> dict[str, Any]:
    findings: list[dict[str, Any]] = []
    capabilities = {
        "person_worn_recognition": assess_person_worn(
            person_worn_report,
            findings,
            min_person_recall,
            min_category_recall,
            min_samples_per_category,
        ),
        "recommendation": assess_recommendation(
            recommendation_scorecard_report,
            recommendation_robustness_report,
            findings,
            max_robustness_average_delta,
        ),
        "virtual_tryon_preparation": assess_virtual_tryon_preparation(
            virtual_tryon_preparation_report,
            findings,
        ),
        "local_closet_smoke": assess_local_closet_smoke(
            local_closet_smoke_report,
            findings,
        ),
    }
    if actual_photo_smoke_report is not None:
        capabilities["actual_photo_smoke"] = assess_actual_photo_smoke(
            actual_photo_smoke_report,
            findings,
        )
    passed = all(capability["passed"] for capability in capabilities.values()) and not findings
    return {
        "passed": passed,
        "capabilities": capabilities,
        "findings": findings,
        "next_actions": next_actions(passed, findings, actual_photo_smoke_report is not None),
        "thresholds": {
            "min_person_recall": min_person_recall,
            "min_category_recall": min_category_recall,
            "min_samples_per_category": min_samples_per_category,
            "max_robustness_average_delta": max_robustness_average_delta,
        },
    }


def assess_person_worn(
    report: dict[str, Any],
    findings: list[dict[str, Any]],
    min_person_recall: float,
    min_category_recall: float,
    min_samples_per_category: int,
) -> dict[str, Any]:
    if not report.get("passed"):
        findings.append(error("person_worn_report_failed", "combined person-worn readiness report did not pass"))

    recall = float(report.get("recall") or 0.0)
    if recall < min_person_recall:
        findings.append(error("person_worn_recall_below_threshold", f"person-worn recall {recall:.4f} is too low"))

    by_category = report.get("by_category") or {}
    category_results: dict[str, Any] = {}
    for category in CANONICAL_CATEGORIES:
        row = by_category.get(category) or {}
        total = int(row.get("total") or 0)
        category_recall = float(row.get("recall") or 0.0)
        category_results[category] = {
            "total": total,
            "recall": category_recall,
            "passed": total >= min_samples_per_category and category_recall >= min_category_recall,
        }
        if total < min_samples_per_category:
            findings.append(error("person_worn_category_undercovered", f"{category} has {total} samples"))
        if category_recall < min_category_recall:
            findings.append(error("person_worn_category_recall_low", f"{category} recall {category_recall:.4f} is too low"))

    return {
        "passed": report.get("passed") is True and not any(not row["passed"] for row in category_results.values()),
        "recall": recall,
        "region_recall": float(report.get("region_recall") or 0.0),
        "total": int(report.get("total") or 0),
        "by_category": category_results,
    }


def assess_recommendation(
    scorecard_report: dict[str, Any],
    robustness_report: dict[str, Any],
    findings: list[dict[str, Any]],
    max_robustness_average_delta: float,
) -> dict[str, Any]:
    scorecard_results = scorecard_report.get("results") or []
    failed_scorecard = [row.get("case_name") for row in scorecard_results if not row.get("passed")]
    if failed_scorecard:
        findings.append(error("recommendation_scorecard_failed", f"failed cases: {failed_scorecard}"))

    case_names = " ".join(str(row.get("case_name", "")).lower() for row in scorecard_results)
    missing_terms = [term for term in REQUIRED_SCORECARD_CASE_TERMS if term not in case_names]
    if missing_terms:
        findings.append(error("recommendation_scorecard_missing_coverage", f"missing case terms: {missing_terms}"))

    summary = robustness_report.get("summary") or {}
    cases = int(summary.get("cases") or 0)
    failed_mutations = int(summary.get("failed_mutations") or 0)
    average_delta = float(summary.get("average_quality_delta") or 0.0)
    if cases <= 0:
        findings.append(error("recommendation_robustness_missing_cases", "robustness report has no cases"))
    if failed_mutations < cases:
        findings.append(error("recommendation_robustness_too_weak", "fewer than one mutation per case failed"))
    if average_delta > max_robustness_average_delta:
        findings.append(error("recommendation_robustness_delta_too_small", f"average delta {average_delta:.4f} is too weak"))

    return {
        "passed": not failed_scorecard and not missing_terms and cases > 0 and failed_mutations >= cases and average_delta <= max_robustness_average_delta,
        "scorecard_cases": len(scorecard_results),
        "failed_scorecard_cases": failed_scorecard,
        "robustness_cases": cases,
        "failed_mutations": failed_mutations,
        "average_quality_delta": average_delta,
    }


def assess_virtual_tryon_preparation(
    report: dict[str, Any],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if not report.get("passed"):
        findings.append(error("virtual_tryon_preparation_report_failed", "virtual try-on preparation report did not pass"))

    results = report.get("results") or []
    ready_cases = [row for row in results if row.get("tryon_ready")]
    blocked_cases = [row for row in results if not row.get("tryon_ready")]
    if not ready_cases:
        findings.append(error("virtual_tryon_preparation_no_ready_case", "no positive try-on-ready preparation case"))
    if not blocked_cases:
        findings.append(error("virtual_tryon_preparation_no_blocked_case", "no blocked ambiguous preparation case"))

    flags = {flag for row in results for flag in row.get("quality_flags", [])}
    missing_flags = [flag for flag in REQUIRED_TRYON_FLAGS if flag not in flags]
    if missing_flags:
        findings.append(error("virtual_tryon_preparation_missing_flags", f"missing quality flags: {missing_flags}"))
    blocked_without_actions = [
        row.get("case_name")
        for row in blocked_cases
        if not row.get("recommended_actions")
    ]
    if blocked_without_actions:
        findings.append(
            error(
                "virtual_tryon_preparation_missing_actions",
                f"blocked cases missing recommended actions: {blocked_without_actions}",
            )
        )

    return {
        "passed": (
            report.get("passed") is True
            and bool(ready_cases)
            and bool(blocked_cases)
            and not missing_flags
            and not blocked_without_actions
        ),
        "cases": len(results),
        "ready_cases": len(ready_cases),
        "blocked_cases": len(blocked_cases),
        "quality_flags": sorted(flags),
        "recommended_actions": sorted(
            {
                action
                for row in results
                for action in row.get("recommended_actions", [])
            }
        ),
    }


def assess_local_closet_smoke(
    report: dict[str, Any],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if not report.get("passed"):
        findings.append(error("local_closet_smoke_failed", "local closet-shaped AI smoke report did not pass"))

    closet_summary = report.get("closet_summary") or {}
    categories = closet_summary.get("categories") or {}
    missing_categories = [category for category in CANONICAL_CATEGORIES if int(categories.get(category) or 0) <= 0]
    if missing_categories:
        findings.append(error("local_closet_smoke_missing_categories", f"missing closet categories: {missing_categories}"))

    recommendation = report.get("recommendation") or {}
    recommendation_results = recommendation.get("results") or []
    failed_recommendation = [
        row.get("case_name")
        for row in recommendation_results
        if not row.get("passed")
    ]
    if failed_recommendation:
        findings.append(error("local_closet_smoke_recommendation_failed", f"failed cases: {failed_recommendation}"))

    case_names = " ".join(str(row.get("case_name", "")).lower() for row in recommendation_results)
    missing_terms = [term for term in REQUIRED_LOCAL_CLOSET_CASE_TERMS if term not in case_names]
    if missing_terms:
        findings.append(error("local_closet_smoke_missing_coverage", f"missing case terms: {missing_terms}"))

    tryon = report.get("virtual_tryon_preparation") or {}
    tryon_results = tryon.get("results") or []
    ready_tryon = [row for row in tryon_results if row.get("tryon_ready")]
    blocked_tryon = [row for row in tryon_results if not row.get("tryon_ready")]
    tryon_flags = {flag for row in tryon_results for flag in row.get("quality_flags", [])}
    if not ready_tryon:
        findings.append(error("local_closet_smoke_no_ready_tryon_case", "local closet smoke has no ready try-on case"))
    if not blocked_tryon:
        findings.append(error("local_closet_smoke_no_blocked_tryon_case", "local closet smoke has no blocked try-on case"))
    if "requires_product_or_generative_reference" not in tryon_flags:
        findings.append(error("local_closet_smoke_missing_blocking_flag", "local closet smoke did not exercise blocking try-on flags"))

    return {
        "passed": (
            report.get("passed") is True
            and not missing_categories
            and not failed_recommendation
            and not missing_terms
            and bool(ready_tryon)
            and bool(blocked_tryon)
            and "requires_product_or_generative_reference" in tryon_flags
        ),
        "closet_items": int(closet_summary.get("items") or 0),
        "categories": categories,
        "recommendation_cases": len(recommendation_results),
        "failed_recommendation_cases": failed_recommendation,
        "tryon_cases": len(tryon_results),
        "tryon_ready_cases": len(ready_tryon),
        "tryon_blocked_cases": len(blocked_tryon),
    }


def assess_actual_photo_smoke(
    report: dict[str, Any],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if not report.get("passed"):
        findings.append(error("actual_photo_smoke_failed", "actual-photo AI smoke report did not pass"))

    recognition = report.get("recognition_upload") or {}
    recommendation = report.get("recommendation") or {}
    recommendation_robustness = report.get("recommendation_metadata_robustness") or {}
    virtual_tryon = report.get("virtual_tryon_artifact") or {}
    crop_readiness = report.get("crop_readiness") or {}
    recognition_errors = recognition.get("errors") or []
    color_evaluation = recognition.get("color_evaluation") or {}
    color_errors = color_evaluation.get("errors") or []
    weak_color_label_rows = color_evaluation.get("weak_label_rows") or []
    failed_recommendation = (recommendation.get("summary") or {}).get("failed_cases") or []
    robustness_summary = recommendation_robustness.get("summary") or {}
    crop_summary = crop_readiness.get("summary") or {}
    crop_dispatch_summary = crop_summary.get("provider_dispatch") or {}
    if not recognition.get("passed"):
        findings.append(error("actual_photo_smoke_recognition_failed", "actual-photo recognition upload summary failed"))
    if not crop_readiness.get("passed"):
        findings.append(error("actual_photo_smoke_crop_readiness_failed", "actual-photo crop readiness summary failed"))
    if color_evaluation and not color_evaluation.get("passed"):
        findings.append(error("actual_photo_smoke_color_failed", "actual-photo color recognition summary failed"))
    if failed_recommendation:
        findings.append(error("actual_photo_smoke_recommendation_failed", f"failed cases: {failed_recommendation}"))
    if not recommendation_robustness.get("passed"):
        findings.append(error("actual_photo_smoke_recommendation_robustness_failed", "actual-photo recommendation metadata robustness failed"))
    if not virtual_tryon.get("passed"):
        findings.append(error("actual_photo_smoke_virtual_tryon_failed", "actual-photo virtual try-on artifact check failed"))

    return {
        "passed": (
            report.get("passed") is True
            and recognition.get("passed") is True
            and crop_readiness.get("passed") is True
            and recommendation.get("passed") is True
            and recommendation_robustness.get("passed") is True
            and virtual_tryon.get("passed") is True
        ),
        "recognition_accuracy": float(recognition.get("accuracy") or 0.0),
        "recognition_total": int(recognition.get("total") or 0),
        "recognition_errors": len(recognition_errors),
        "color_accuracy": float(color_evaluation.get("accuracy") or 0.0),
        "color_evaluated": int(color_evaluation.get("evaluated") or 0),
        "color_errors": len(color_errors),
        "color_skipped": int(color_evaluation.get("skipped") or 0),
        "color_weak_label_count": int(color_evaluation.get("weak_label_count") or 0),
        "color_weak_label_rows": [
            {
                "filename": row.get("filename"),
                "expected": row.get("expected"),
                "predicted": row.get("predicted"),
                "color": row.get("color"),
                "expected_colors": row.get("expected_colors") or [],
                "visual_support": row.get("visual_support") or {},
            }
            for row in weak_color_label_rows[:10]
            if isinstance(row, dict)
        ],
        "crop_readiness_rows": int(crop_summary.get("rows") or 0),
        "crop_readiness_ready": int(crop_summary.get("ready") or 0),
        "crop_readiness_review": int(crop_summary.get("review") or 0),
        "crop_readiness_blocked": int(crop_summary.get("blocked") or 0),
        "crop_provider_send_to_provider": int(crop_dispatch_summary.get("send_to_provider") or 0),
        "crop_provider_manual_review_required": int(crop_dispatch_summary.get("manual_review_required") or 0),
        "crop_provider_blocked": int(crop_dispatch_summary.get("blocked") or 0),
        "recommendation_cases": int((recommendation.get("summary") or {}).get("cases") or 0),
        "failed_recommendation_cases": failed_recommendation,
        "recommendation_robustness_cases": int(robustness_summary.get("cases") or 0),
        "recommendation_robustness_benign_failures": len(robustness_summary.get("benign_failures") or []),
        "recommendation_robustness_damaging_not_detected": len(robustness_summary.get("damaging_not_detected") or []),
        "recommendation_robustness_average_quality_delta": float(robustness_summary.get("average_quality_delta") or 0.0),
        "virtual_tryon_artifact_provided": bool(virtual_tryon.get("provided")),
        "virtual_tryon_artifact_size_bytes": int(virtual_tryon.get("size_bytes") or 0),
        "virtual_tryon_visual_quality_passed": bool(virtual_tryon.get("visual_quality_passed")),
        "virtual_tryon_channel_stddev": float(virtual_tryon.get("channel_stddev") or 0.0),
        "virtual_tryon_unique_color_count_64px": int(virtual_tryon.get("unique_color_count_64px") or 0),
    }


def error(code: str, message: str) -> dict[str, str]:
    return {"severity": "error", "code": code, "message": message}


def next_actions(passed: bool, findings: list[dict[str, Any]], actual_photo_smoke_provided: bool = False) -> list[str]:
    if passed:
        if actual_photo_smoke_provided:
            return ["run_fresh_current_provider_smoke_before_release_claim"]
        return ["run_real_photo_provider_smoke_before_release_claim"]
    return sorted({str(finding["code"]) for finding in findings})


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Summarize WearHouse AI release-readiness quality reports.")
    parser.add_argument("--person-worn-report", required=True, type=Path)
    parser.add_argument("--recommendation-scorecard-report", required=True, type=Path)
    parser.add_argument("--recommendation-robustness-report", required=True, type=Path)
    parser.add_argument("--virtual-tryon-preparation-report", required=True, type=Path)
    parser.add_argument("--local-closet-smoke-report", required=True, type=Path)
    parser.add_argument("--actual-photo-smoke-report", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = summarize_readiness(
        person_worn_report=load_json(args.person_worn_report),
        recommendation_scorecard_report=load_json(args.recommendation_scorecard_report),
        recommendation_robustness_report=load_json(args.recommendation_robustness_report),
        virtual_tryon_preparation_report=load_json(args.virtual_tryon_preparation_report),
        local_closet_smoke_report=load_json(args.local_closet_smoke_report),
        actual_photo_smoke_report=load_json(args.actual_photo_smoke_report) if args.actual_photo_smoke_report else None,
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] or args.allow_fail else 1


if __name__ == "__main__":
    raise SystemExit(main())
