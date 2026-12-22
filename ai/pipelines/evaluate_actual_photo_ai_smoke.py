from __future__ import annotations

import argparse
import colorsys
import json
from collections import Counter
from pathlib import Path
from typing import Any, Iterable

from PIL import Image, ImageStat

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES
from ai.pipelines.evaluate_recommendation_scenarios import (
    ClothingItem,
    RecommendationCase,
    RecommendationContext,
    evaluate_case as evaluate_recommendation_case,
    result_to_dict,
)
from ai.pipelines.evaluate_recommendation_robustness import mutate_case
from ai.pipelines.evaluate_actual_photo_crop_readiness import assess_actual_photo_crop_readiness


USER_ID = "22222222-2222-4222-8222-222222222222"
CONTROLLED_COLOR_PALETTE = {
    "black",
    "white",
    "ivory",
    "gray",
    "charcoal",
    "light_pink",
    "pink",
    "rose",
    "mauve",
    "peach",
    "coral",
    "light_blue",
    "navy",
    "blue",
    "brown",
    "beige",
    "mint",
    "green",
    "khaki",
    "red",
    "burgundy",
    "purple",
    "yellow",
    "orange",
    "silver",
    "gold",
}
COLOR_ALIASES = {
    "black": ("black", "charcoal"),
    "charcoal": ("charcoal", "black", "gray"),
    "grey": ("gray", "charcoal", "silver"),
    "gray": ("gray", "charcoal", "silver"),
    "silver": ("silver", "gray", "white"),
    "white": ("white", "ivory"),
    "off white": ("ivory", "white"),
    "off-white": ("ivory", "white"),
    "cream": ("ivory", "beige"),
    "ivory": ("ivory", "white", "beige"),
    "navy blue": ("navy", "blue"),
    "navy": ("navy", "blue"),
    "blue": ("blue", "light_blue", "navy"),
    "light blue": ("light_blue", "blue"),
    "sky blue": ("light_blue", "blue"),
    "brown": ("brown", "beige"),
    "tan": ("beige", "brown"),
    "beige": ("beige", "ivory", "brown"),
    "khaki": ("khaki", "green", "beige"),
    "olive": ("khaki", "green"),
    "green": ("green", "khaki", "mint"),
    "mint": ("mint", "green"),
    "red": ("red", "burgundy", "coral"),
    "maroon": ("burgundy", "red"),
    "burgundy": ("burgundy", "red"),
    "pink": ("pink", "light_pink", "rose", "mauve"),
    "light pink": ("light_pink", "pink"),
    "rose": ("rose", "pink", "mauve"),
    "mauve": ("mauve", "rose", "pink"),
    "purple": ("purple", "mauve"),
    "yellow": ("yellow", "gold"),
    "gold": ("gold", "yellow"),
    "orange": ("orange", "coral"),
    "coral": ("coral", "orange", "red"),
}
IGNORED_COLOR_VALUES = {"", "multi", "multicolor", "multi color", "multi-colour", "multicolour", "na", "n/a"}
MIN_VISUAL_COLOR_SUPPORT_RATIO = 0.015
MIN_VISUAL_COLOR_SUPPORT_PIXELS = 24
FORMAL_TAGS = {"business", "formal", "classic", "minimal"}
CASUAL_TAGS = {"casual", "minimal", "street"}
SPORT_TAGS = {"sporty", "outdoor"}
DATE_TAGS = {"date", "classic", "minimal", "formal", "business"}
TRAVEL_TAGS = {"casual", "outdoor", "sporty"}
SPORT_TITLE_CUES = {
    "sport",
    "sports",
    "training",
    "track pants",
    "trackpants",
    "running",
    "gym",
    "athletic",
    "yoga",
    "leggings",
    "puma",
    "adidas",
    "nike",
    "reebok",
    "fila",
    "sneaker",
    "트레이닝",
    "트랙팬츠",
    "러닝",
    "헬스",
    "운동",
    "요가",
    "레깅스",
}


def evaluate_actual_photo_ai_smoke(
    manifest_path: Path,
    upload_results_path: Path,
    virtual_tryon_artifact_path: Path | None = None,
    min_accuracy: float = 0.95,
    min_category_accuracy: float = 0.90,
    min_samples_per_category: int = 5,
    min_color_accuracy: float = 0.70,
    require_virtual_tryon_artifact: bool = False,
) -> dict[str, Any]:
    manifest = load_json(manifest_path)
    upload_results = load_json(upload_results_path)
    findings: list[dict[str, Any]] = []
    recognition = assess_recognition_upload(
        manifest,
        upload_results,
        findings,
        min_accuracy,
        min_category_accuracy,
        min_samples_per_category,
        min_color_accuracy,
    )
    crop_readiness = assess_actual_photo_crop_readiness(manifest, upload_results, findings)
    closet = closet_from_upload_results(upload_results)
    recommendation_cases = build_recommendation_cases(closet)
    recommendation = assess_recommendation_from_cases(recommendation_cases, findings)
    recommendation_robustness = assess_recommendation_metadata_robustness(
        recommendation_cases,
        findings,
    )
    virtual_tryon = assess_virtual_tryon_artifact(
        virtual_tryon_artifact_path,
        require_virtual_tryon_artifact,
        findings,
    )
    passed = (
        recognition["passed"]
        and crop_readiness["passed"]
        and recommendation["passed"]
        and recommendation_robustness["passed"]
        and virtual_tryon["passed"]
        and not any(finding["severity"] == "error" for finding in findings)
    )
    return {
        "passed": passed,
        "recognition_upload": recognition,
        "crop_readiness": crop_readiness,
        "recommendation": recommendation,
        "recommendation_metadata_robustness": recommendation_robustness,
        "virtual_tryon_artifact": virtual_tryon,
        "findings": findings,
        "thresholds": {
            "min_accuracy": min_accuracy,
            "min_category_accuracy": min_category_accuracy,
            "min_samples_per_category": min_samples_per_category,
            "min_color_accuracy": min_color_accuracy,
        },
        "next_actions": next_actions(passed, virtual_tryon),
    }


def assess_recognition_upload(
    manifest: dict[str, Any],
    upload_results: dict[str, Any],
    findings: list[dict[str, Any]],
    min_accuracy: float,
    min_category_accuracy: float,
    min_samples_per_category: int,
    min_color_accuracy: float,
) -> dict[str, Any]:
    manifest_items = [item for item in manifest.get("items", []) if isinstance(item, dict)]
    results = [row for row in upload_results.get("results", []) if isinstance(row, dict)]
    category_hints_used = upload_results.get("category_hints_used")
    analyzer_input_scope = str(upload_results.get("analyzer_input_scope") or "unknown")
    if category_hints_used is not False:
        findings.append(error(
            "actual_photo_category_hints_not_blocked",
            "actual-photo upload results did not prove category hints were excluded from analyzer inputs.",
        ))
    if analyzer_input_scope != "image_pixels_only":
        findings.append(error(
            "actual_photo_analyzer_input_scope_invalid",
            f"actual-photo analyzer input scope is {analyzer_input_scope}; expected image_pixels_only.",
        ))
    manifest_by_key = {manifest_key(item): item for item in manifest_items}
    missing_files = [
        str(item.get("file"))
        for item in manifest_items
        if item.get("file") and not Path(str(item["file"])).exists()
    ]
    if missing_files:
        findings.append(error("actual_photo_manifest_files_missing", f"{len(missing_files)} manifest files are missing locally."))

    if len(results) != len(manifest_items):
        findings.append(error(
            "actual_photo_result_count_mismatch",
            f"upload results contain {len(results)} rows but manifest contains {len(manifest_items)} rows.",
        ))

    rows: list[dict[str, Any]] = []
    for row in results:
        expected = str(row.get("expected_category") or "")
        predicted = str(row.get("category") or "")
        key = result_key(row)
        manifest_row = manifest_by_key.get(key)
        if manifest_row is None:
            findings.append(error("actual_photo_result_not_in_manifest", f"result row is missing from manifest: {key}"))
        if expected not in CANONICAL_CATEGORIES:
            findings.append(error("actual_photo_expected_category_invalid", f"invalid expected category: {expected}"))
        if predicted not in CANONICAL_CATEGORIES:
            findings.append(error("actual_photo_predicted_category_invalid", f"invalid predicted category: {predicted}"))
        acceptable = acceptable_categories(manifest_row, expected)
        acceptable_colors = acceptable_color_values(manifest_row, row)
        predicted_colors = predicted_color_values(row.get("color"))
        color_correct = bool(acceptable_colors) and bool(predicted_colors & set(acceptable_colors))
        color_label_audit = audit_color_label_visual_support(
            manifest_row=manifest_row,
            result_row=row,
            acceptable_colors=acceptable_colors,
            color_correct=color_correct,
        )
        rows.append({
            "filename": row.get("filename"),
            "expected": expected,
            "predicted": predicted,
            "success": bool(row.get("success")),
            "expected_category_used_for_analysis": row.get("expected_category_used_for_analysis"),
            "correct": bool(row.get("success")) and predicted in acceptable,
            "acceptable_categories": acceptable,
            "style_tags": list(row.get("style_tags") or []),
            "color": row.get("color"),
            "expected_colors": acceptable_colors,
            "color_correct": color_correct,
            "color_label_visual_support": color_label_audit,
            "season": row.get("season"),
        })

    total = len(rows)
    success_count = sum(1 for row in rows if row["success"])
    correct = sum(1 for row in rows if row["correct"])
    accuracy = correct / total if total else 0.0
    by_category: dict[str, dict[str, Any]] = {}
    category_counts = Counter(row["expected"] for row in rows)
    for category in CANONICAL_CATEGORIES:
        category_total = category_counts.get(category, 0)
        category_correct = sum(1 for row in rows if row["expected"] == category and row["correct"])
        category_accuracy = category_correct / category_total if category_total else 0.0
        by_category[category] = {
            "correct": category_correct,
            "total": category_total,
            "accuracy": round(category_accuracy, 4),
        }
        if category_total < min_samples_per_category:
            findings.append(error("actual_photo_category_undercovered", f"{category} has {category_total} samples."))
        elif category_accuracy < min_category_accuracy:
            findings.append(error("actual_photo_category_accuracy_low", f"{category} accuracy {category_accuracy:.4f} is too low."))

    if success_count != total:
        findings.append(error("actual_photo_upload_failures", f"{total - success_count} upload rows failed."))
    if accuracy < min_accuracy:
        findings.append(error("actual_photo_accuracy_low", f"actual-photo recognition accuracy {accuracy:.4f} is too low."))
    color_evaluation = assess_color_accuracy(rows, findings, min_color_accuracy)

    return {
        "passed": success_count == total and accuracy >= min_accuracy and color_evaluation["passed"] and not any(
            finding["code"].startswith("actual_photo_")
            for finding in findings
            if finding["severity"] == "error"
        ),
        "total": total,
        "success_count": success_count,
        "correct": correct,
        "accuracy": round(accuracy, 4),
        "category_hints_used": category_hints_used,
        "analyzer_input_scope": analyzer_input_scope,
        "by_category": by_category,
        "errors": [row for row in rows if not row["correct"]],
        "color_evaluation": color_evaluation,
    }


def assess_color_accuracy(
    rows: list[dict[str, Any]],
    findings: list[dict[str, Any]],
    min_color_accuracy: float,
) -> dict[str, Any]:
    weak_label_rows = [
        row for row in rows if row["success"] and row["expected_colors"] and row["color_label_visual_support"]["status"] == "weak"
    ]
    evaluated = [
        row
        for row in rows
        if row["success"] and row["expected_colors"] and row["color_label_visual_support"]["status"] != "weak"
    ]
    total = len(evaluated)
    correct = sum(1 for row in evaluated if row["color_correct"])
    accuracy = correct / total if total else 0.0
    errors = [
        {
            "filename": row["filename"],
            "expected": row["expected"],
            "predicted": row["predicted"],
            "color": row["color"],
            "expected_colors": row["expected_colors"],
        }
        for row in evaluated
        if not row["color_correct"]
    ]
    weak_label_details = [
        {
            "filename": row["filename"],
            "expected": row["expected"],
            "predicted": row["predicted"],
            "color": row["color"],
            "expected_colors": row["expected_colors"],
            "visual_support": row["color_label_visual_support"],
        }
        for row in weak_label_rows
    ]
    by_expected_color: dict[str, dict[str, Any]] = {}
    for color in CONTROLLED_COLOR_PALETTE:
        color_rows = [row for row in evaluated if color in row["expected_colors"]]
        if not color_rows:
            continue
        color_correct = sum(1 for row in color_rows if row["color_correct"])
        by_expected_color[color] = {
            "correct": color_correct,
            "total": len(color_rows),
            "accuracy": round(color_correct / len(color_rows), 4),
        }
    if total and accuracy < min_color_accuracy:
        findings.append(error(
            "actual_photo_color_accuracy_low",
            f"actual-photo color accuracy {accuracy:.4f} is below {min_color_accuracy:.4f}.",
        ))
    return {
        "passed": total == 0 or accuracy >= min_color_accuracy,
        "evaluated": total,
        "correct": correct,
        "accuracy": round(accuracy, 4),
        "min_accuracy": min_color_accuracy,
        "skipped": len([row for row in rows if not row["expected_colors"]]),
        "weak_label_count": len(weak_label_rows),
        "weak_label_rows": weak_label_details,
        "by_expected_color": by_expected_color,
        "errors": errors,
    }


def assess_recommendation_from_closet(
    closet: tuple[ClothingItem, ...],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    return assess_recommendation_from_cases(build_recommendation_cases(closet), findings)


def assess_recommendation_from_cases(
    cases: tuple[RecommendationCase, ...],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if not cases:
        findings.append(error("actual_photo_recommendation_cases_missing", "no actual-photo recommendation cases could be built."))
        return {"passed": False, "summary": {"cases": 0, "failed_cases": []}, "results": []}

    results = [result_to_dict(evaluate_recommendation_case(case)) for case in cases]
    failed_cases = [result["case_name"] for result in results if not result["passed"]]
    if failed_cases:
        findings.append(error("actual_photo_recommendation_cases_failed", f"failed cases: {failed_cases}"))
    return {
        "passed": not failed_cases,
        "summary": {
            "cases": len(results),
            "failed_cases": failed_cases,
        },
        "results": results,
    }


def assess_recommendation_metadata_robustness(
    cases: tuple[RecommendationCase, ...],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if not cases:
        return {
            "passed": False,
            "summary": {
                "cases": 0,
                "benign_mutations": 0,
                "benign_failures": [],
                "damaging_mutations": 0,
                "damaging_not_detected": [],
            },
            "results": [],
        }

    rows = []
    benign_failures: list[str] = []
    damaging_not_detected: list[str] = []
    quality_deltas: list[float] = []
    for case in cases:
        baseline = evaluate_recommendation_case(case)
        benign = evaluate_recommendation_case(mutate_case(case, "drop_style_tags"))
        damaging = evaluate_recommendation_case(mutate_case(case, "core_category_to_accessory"))
        benign_delta = round(benign.quality_score - baseline.quality_score, 3)
        damaging_delta = round(damaging.quality_score - baseline.quality_score, 3)
        quality_deltas.extend([benign_delta, damaging_delta])
        if not benign.passed:
            benign_failures.append(case.name)
        if damaging.passed:
            damaging_not_detected.append(case.name)
        rows.append({
            "case_name": case.name,
            "baseline": result_to_dict(baseline),
            "drop_style_tags": {
                "passed": benign.passed,
                "quality_score": benign.quality_score,
                "quality_delta": benign_delta,
                "findings": [finding.__dict__ for finding in benign.findings],
            },
            "core_category_to_accessory": {
                "passed": damaging.passed,
                "quality_score": damaging.quality_score,
                "quality_delta": damaging_delta,
                "findings": [finding.__dict__ for finding in damaging.findings],
            },
        })

    if benign_failures:
        findings.append(error(
            "actual_photo_recommendation_benign_metadata_not_robust",
            f"drop_style_tags failed cases: {benign_failures}",
        ))
    if damaging_not_detected:
        findings.append(error(
            "actual_photo_recommendation_damaging_metadata_not_detected",
            f"core category corruption was not detected for cases: {damaging_not_detected}",
        ))

    average_delta = round(sum(quality_deltas) / len(quality_deltas), 3) if quality_deltas else 0.0
    return {
        "passed": not benign_failures and not damaging_not_detected,
        "summary": {
            "cases": len(cases),
            "benign_mutations": len(cases),
            "benign_failures": benign_failures,
            "damaging_mutations": len(cases),
            "damaging_not_detected": damaging_not_detected,
            "average_quality_delta": average_delta,
        },
        "results": rows,
    }


def assess_virtual_tryon_artifact(
    artifact_path: Path | None,
    required: bool,
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if artifact_path is None:
        if required:
            findings.append(error("actual_photo_virtual_tryon_artifact_missing", "virtual try-on artifact path is required."))
            return {"passed": False, "provided": False, "required": True}
        return {
            "passed": True,
            "provided": False,
            "required": False,
            "note": "not provided; actual-photo smoke remains provider-result based but not fresh generation proof",
        }

    if not artifact_path.exists():
        findings.append(error("actual_photo_virtual_tryon_artifact_missing", f"artifact does not exist: {artifact_path}"))
        return {"passed": False, "provided": True, "required": required, "path": str(artifact_path)}

    try:
        with Image.open(artifact_path) as image:
            image.verify()
        with Image.open(artifact_path) as image:
            width, height = image.size
            visual_quality = image_visual_quality(image.convert("RGB"))
    except Exception as exc:
        findings.append(error("actual_photo_virtual_tryon_artifact_invalid", f"artifact is not a readable image: {exc}"))
        return {"passed": False, "provided": True, "required": required, "path": str(artifact_path)}

    size_bytes = artifact_path.stat().st_size
    if width < 128 or height < 128 or size_bytes <= 0:
        findings.append(error("actual_photo_virtual_tryon_artifact_too_small", "artifact dimensions or size are too small."))
        return {
            "passed": False,
            "provided": True,
            "required": required,
            "path": str(artifact_path),
            "width": width,
            "height": height,
            "size_bytes": size_bytes,
        }

    if not visual_quality["visual_quality_passed"]:
        findings.append(error(
            "actual_photo_virtual_tryon_artifact_low_detail",
            "artifact appears blank, near-solid, or visually too low-detail for a generated try-on preview.",
        ))
        return {
            "passed": False,
            "provided": True,
            "required": required,
            "path": str(artifact_path),
            "width": width,
            "height": height,
            "size_bytes": size_bytes,
            **visual_quality,
        }

    return {
        "passed": True,
        "provided": True,
        "required": required,
        "path": str(artifact_path),
        "width": width,
        "height": height,
        "size_bytes": size_bytes,
        **visual_quality,
    }


def image_visual_quality(image: Image.Image) -> dict[str, Any]:
    stat = ImageStat.Stat(image)
    mean_luminance = sum(stat.mean) / 3.0
    channel_stddev = sum(stat.stddev) / 3.0
    thumbnail = image.resize((64, 64))
    colors = thumbnail.getcolors(maxcolors=4097) or []
    unique_color_count = len(colors)
    passed = (
        5.0 <= mean_luminance <= 250.0
        and channel_stddev >= 8.0
        and unique_color_count >= 32
    )
    return {
        "visual_quality_passed": passed,
        "mean_luminance": round(mean_luminance, 4),
        "channel_stddev": round(channel_stddev, 4),
        "unique_color_count_64px": unique_color_count,
    }


def build_recommendation_cases(closet: tuple[ClothingItem, ...]) -> tuple[RecommendationCase, ...]:
    selectors = {
        "formal_dress": lambda item: item.category == "dress" and has_tags(item, FORMAL_TAGS),
        "formal_shoes": lambda item: item.category in {"shoes", "boots"} and has_tags(item, {"business", "formal", "classic"}),
        "formal_outerwear": lambda item: item.category == "outerwear" and has_tags(item, {"business", "formal", "classic", "minimal"}),
        "formal_boots": lambda item: item.category == "boots" and has_tags(item, {"business", "formal", "classic"}),
        "casual_top": lambda item: item.category == "top" and has_tags(item, CASUAL_TAGS),
        "casual_bottom": lambda item: item.category == "bottom" and has_tags(item, CASUAL_TAGS),
        "sport_top": lambda item: item.category == "top" and has_tags(item, SPORT_TAGS) and has_title_cues(item, SPORT_TITLE_CUES),
        "sport_bottom": lambda item: item.category == "bottom" and has_tags(item, SPORT_TAGS) and has_title_cues(item, SPORT_TITLE_CUES),
        "sport_shoes": lambda item: item.category == "shoes" and has_tags(item, {"sporty"}) and has_title_cues(item, SPORT_TITLE_CUES),
        "date_dress": lambda item: item.category == "dress" and has_tags(item, DATE_TAGS),
        "travel_top": lambda item: item.category == "top" and has_tags(item, TRAVEL_TAGS),
        "travel_bottom": lambda item: item.category == "bottom" and has_tags(item, TRAVEL_TAGS),
    }
    chosen = {name: first_match(closet, predicate) for name, predicate in selectors.items()}
    chosen["travel_bag"] = best_match(
        closet,
        lambda item: item.category == "bag" and has_tags(item, {"casual", "outdoor", "sporty", "classic", "minimal"}),
        travel_support_score,
    )
    cases: list[RecommendationCase] = []

    if chosen["formal_dress"] and chosen["formal_shoes"]:
        cases.append(case(
            "actual photo interview business clear",
            closet,
            RecommendationContext("interview", "clear", 22.0, "business"),
            chosen["formal_dress"],
            chosen["formal_shoes"],
            minimum_quality_score=6.0,
        ))

    if chosen["formal_dress"] and chosen["formal_outerwear"] and (chosen["formal_boots"] or chosen["formal_shoes"]):
        cases.append(case(
            "actual photo rainy cold business",
            closet,
            RecommendationContext("work", "rain", 12.0, "business"),
            chosen["formal_dress"],
            chosen["formal_outerwear"],
            chosen["formal_boots"] or chosen["formal_shoes"],
            minimum_quality_score=7.0,
        ))

    if chosen["casual_top"] and chosen["casual_bottom"]:
        cases.append(case(
            "actual photo hot casual day",
            closet,
            RecommendationContext("casual", "clear", 31.0, "casual"),
            chosen["casual_top"],
            chosen["casual_bottom"],
            minimum_quality_score=6.0,
        ))

    if chosen["date_dress"] and chosen["formal_shoes"]:
        cases.append(case(
            "actual photo date spring",
            closet,
            RecommendationContext("date", "clear", 20.0, "date"),
            chosen["date_dress"],
            chosen["formal_shoes"],
            minimum_quality_score=6.0,
        ))

    if chosen["travel_top"] and chosen["travel_bottom"]:
        items = [chosen["travel_top"], chosen["travel_bottom"]]
        if chosen["travel_bag"]:
            items.append(chosen["travel_bag"])
        cases.append(case(
            "actual photo travel cloudy mild",
            closet,
            RecommendationContext("travel", "cloudy", 17.0, "casual"),
            *items,
            minimum_quality_score=6.0,
        ))

    if chosen["sport_top"] and chosen["sport_bottom"] and chosen["sport_shoes"]:
        cases.append(RecommendationCase(
            name="actual photo excluded sport shoes respected",
            user_id=USER_ID,
            context=RecommendationContext("exercise", "clear", 28.0, "sporty"),
            closet=closet,
            recommended_item_ids=(chosen["sport_top"].id, chosen["sport_bottom"].id),
            excluded_item_ids=(chosen["sport_shoes"].id,),
            minimum_quality_score=6.0,
        ))

    return tuple(cases)


def closet_from_upload_results(upload_results: dict[str, Any]) -> tuple[ClothingItem, ...]:
    items = []
    for row in upload_results.get("results", []):
        if not isinstance(row, dict) or not row.get("success"):
            continue
        category = str(row.get("category") or "")
        if category not in CANONICAL_CATEGORIES:
            continue
        items.append(ClothingItem(
            id=str(row.get("id")),
            user_id=USER_ID,
            category=category,
            color=str(row.get("color") or ""),
            season=str(row.get("season") or "all_season"),
            style_tags=tuple(str(tag) for tag in (row.get("style_tags") or [])),
            title=str(row.get("title") or row.get("product_display_name") or ""),
        ))
    return tuple(items)


def case(
    name: str,
    closet: tuple[ClothingItem, ...],
    context: RecommendationContext,
    *items: ClothingItem,
    minimum_quality_score: float,
) -> RecommendationCase:
    return RecommendationCase(
        name=name,
        user_id=USER_ID,
        context=context,
        closet=closet,
        recommended_item_ids=tuple(item.id for item in items),
        minimum_quality_score=minimum_quality_score,
    )


def first_match(closet: Iterable[ClothingItem], predicate) -> ClothingItem | None:
    for item in closet:
        if predicate(item):
            return item
    return None


def best_match(closet: Iterable[ClothingItem], predicate, scorer) -> ClothingItem | None:
    matches = [item for item in closet if predicate(item)]
    if not matches:
        return None
    return max(matches, key=scorer)


def travel_support_score(item: ClothingItem) -> float:
    title = item.title.lower() if item.title else ""
    tags = {tag.lower() for tag in item.style_tags}
    score = 0.0
    score += 4.0 * len(tags & {"casual", "outdoor", "sporty"})
    score += 1.5 * len(tags & {"minimal", "classic"})
    score -= 3.0 * len(tags & {"date", "formal", "business"})
    if any(cue in title for cue in (
        "travel",
        "trip",
        "weekend",
        "crossbody",
        "backpack",
        "messenger",
        "duffel",
        "tote",
        "outdoor",
        "여행",
        "크로스백",
        "백팩",
        "배낭",
        "메신저",
        "더플",
        "토트",
        "아웃도어",
    )):
        score += 8.0
    return score


def has_tags(item: ClothingItem, tags: set[str]) -> bool:
    normalized = {tag.lower() for tag in item.style_tags}
    return bool(normalized & tags)


def has_title_cues(item: ClothingItem, cues: set[str]) -> bool:
    title = item.title.lower() if item.title else ""
    return bool(title) and any(cue in title for cue in cues)


def manifest_key(item: dict[str, Any]) -> str:
    return f"{item.get('expected_category')}|{Path(str(item.get('file') or item.get('filename') or '')).name}"


def result_key(row: dict[str, Any]) -> str:
    return f"{row.get('expected_category')}|{row.get('filename')}"


def acceptable_categories(manifest_row: dict[str, Any] | None, expected: str) -> list[str]:
    values = [expected]
    if manifest_row and isinstance(manifest_row.get("acceptable_categories"), list):
        values.extend(str(value) for value in manifest_row["acceptable_categories"] if str(value) in CANONICAL_CATEGORIES)
    return sorted(dict.fromkeys(values))


def acceptable_color_values(manifest_row: dict[str, Any] | None, result_row: dict[str, Any]) -> list[str]:
    values: list[str] = []
    if manifest_row:
        values.extend(normalized_color_values(manifest_row.get("expected_color")))
        values.extend(normalized_color_values(manifest_row.get("base_colour")))
        if isinstance(manifest_row.get("acceptable_colors"), list):
            for value in manifest_row["acceptable_colors"]:
                values.extend(normalized_color_values(value))
    values.extend(normalized_color_values(result_row.get("expected_color")))
    values.extend(normalized_color_values(result_row.get("base_colour")))
    if isinstance(result_row.get("acceptable_colors"), list):
        for value in result_row["acceptable_colors"]:
            values.extend(normalized_color_values(value))
    return sorted(dict.fromkeys(value for value in values if value in CONTROLLED_COLOR_PALETTE))


def audit_color_label_visual_support(
    manifest_row: dict[str, Any] | None,
    result_row: dict[str, Any],
    acceptable_colors: list[str],
    color_correct: bool,
) -> dict[str, Any]:
    if not acceptable_colors:
        return {"status": "not_evaluated", "reason": "no_expected_color_label"}
    if color_correct:
        return {"status": "matched_prediction", "reason": "prediction_matches_expected_color_label"}

    image_path = actual_photo_image_path(manifest_row, result_row)
    if image_path is None:
        return {"status": "unknown", "reason": "image_path_missing"}
    if not image_path.exists():
        return {"status": "unknown", "reason": "image_file_missing", "path": str(image_path)}

    try:
        with Image.open(image_path) as image:
            crop = color_audit_crop(image, result_row)
            support = visual_color_support(crop, acceptable_colors)
    except Exception as exc:  # pragma: no cover - defensive report path for corrupt local artifacts.
        return {"status": "unknown", "reason": "image_unreadable", "path": str(image_path), "detail": str(exc)[:120]}

    if support["supported"]:
        return {"status": "supported", "reason": "expected_color_visible_in_image", **support}
    return {"status": "weak", "reason": "expected_color_not_visually_supported", **support}


def actual_photo_image_path(manifest_row: dict[str, Any] | None, result_row: dict[str, Any]) -> Path | None:
    candidates: list[Any] = []
    if manifest_row:
        candidates.extend([manifest_row.get("file"), manifest_row.get("image_path")])
    candidates.extend([result_row.get("file"), result_row.get("image_path")])
    for candidate in candidates:
        if candidate:
            return Path(str(candidate))
    return None


def color_audit_crop(image: Image.Image, result_row: dict[str, Any]) -> Image.Image:
    bounds = result_row.get("crop_bounds")
    if not isinstance(bounds, dict):
        return image.copy()
    try:
        left = int(round(float(bounds["left"])))
        top = int(round(float(bounds["top"])))
        right = int(round(float(bounds["right"])))
        bottom = int(round(float(bounds["bottom"])))
    except (KeyError, TypeError, ValueError):
        return image.copy()

    width, height = image.size
    left = max(0, min(width - 1, left))
    top = max(0, min(height - 1, top))
    right = max(left + 1, min(width, right))
    bottom = max(top + 1, min(height, bottom))
    return image.crop((left, top, right, bottom))


def visual_color_support(image: Image.Image, acceptable_colors: list[str]) -> dict[str, Any]:
    rgb = image.convert("RGB")
    rgb.thumbnail((160, 160), Image.Resampling.LANCZOS)
    pixels = flattened_image_pixels(rgb)
    if not pixels:
        return {
            "supported": False,
            "pixel_count": 0,
            "min_support_ratio": MIN_VISUAL_COLOR_SUPPORT_RATIO,
            "min_support_pixels": MIN_VISUAL_COLOR_SUPPORT_PIXELS,
            "support_ratios": {},
        }

    support_counts: dict[str, int] = {}
    for color in acceptable_colors:
        support_counts[color] = sum(1 for pixel in pixels if pixel_supports_visual_color(pixel, color))

    total = len(pixels)
    support_ratios = {color: round(count / total, 4) for color, count in support_counts.items()}
    supported_colors = [
        color
        for color, count in support_counts.items()
        if count >= MIN_VISUAL_COLOR_SUPPORT_PIXELS and (count / total) >= MIN_VISUAL_COLOR_SUPPORT_RATIO
    ]
    return {
        "supported": bool(supported_colors),
        "supported_colors": supported_colors,
        "pixel_count": total,
        "min_support_ratio": MIN_VISUAL_COLOR_SUPPORT_RATIO,
        "min_support_pixels": MIN_VISUAL_COLOR_SUPPORT_PIXELS,
        "support_ratios": support_ratios,
    }


def pixel_supports_visual_color(pixel: tuple[int, int, int], color: str) -> bool:
    red, green, blue = [channel / 255.0 for channel in pixel]
    hue_unit, saturation, value = colorsys.rgb_to_hsv(red, green, blue)
    hue = hue_unit * 360.0

    if color == "black":
        return value < 0.18
    if color == "charcoal":
        return 0.16 <= value < 0.42 and saturation <= 0.26
    if color == "gray":
        return 0.32 <= value < 0.82 and saturation <= 0.18
    if color == "silver":
        return value >= 0.64 and saturation <= 0.18
    if color == "white":
        return value >= 0.88 and saturation <= 0.16
    if color == "ivory":
        return value >= 0.76 and saturation <= 0.34 and (22.0 <= hue <= 70.0 or saturation <= 0.12)
    if color == "beige":
        return 22.0 <= hue <= 58.0 and 0.12 <= saturation <= 0.56 and value >= 0.48
    if color == "brown":
        return 14.0 <= hue <= 45.0 and saturation >= 0.22 and 0.16 <= value <= 0.72
    if color == "peach":
        return 10.0 <= hue <= 35.0 and saturation >= 0.18 and value >= 0.62
    if color == "coral":
        return 2.0 <= hue <= 22.0 and saturation >= 0.42 and value >= 0.58
    if color == "orange":
        return 18.0 <= hue <= 42.0 and saturation >= 0.45 and value >= 0.45
    if color == "yellow":
        return 42.0 <= hue <= 68.0 and saturation >= 0.36 and value >= 0.50
    if color == "gold":
        return 38.0 <= hue <= 54.0 and saturation >= 0.30 and 0.45 <= value <= 0.88
    if color == "khaki":
        return 52.0 <= hue <= 85.0 and saturation >= 0.18 and 0.28 <= value <= 0.78
    if color == "green":
        return 75.0 <= hue <= 155.0 and saturation >= 0.24 and value >= 0.22
    if color == "mint":
        return 125.0 <= hue <= 175.0 and saturation >= 0.14 and value >= 0.55
    if color == "light_blue":
        return 180.0 <= hue <= 225.0 and saturation >= 0.12 and value >= 0.56
    if color == "blue":
        return 195.0 <= hue <= 255.0 and saturation >= 0.18 and value >= 0.24
    if color == "navy":
        return 205.0 <= hue <= 255.0 and saturation >= 0.20 and 0.08 <= value <= 0.58
    if color == "purple":
        return 258.0 <= hue <= 305.0 and saturation >= 0.22 and value >= 0.24
    if color == "mauve":
        return 305.0 <= hue <= 345.0 and 0.14 <= saturation <= 0.62 and value >= 0.32
    if color == "light_pink":
        return 330.0 <= hue <= 360.0 and saturation >= 0.12 and value >= 0.70
    if color == "pink":
        return 320.0 <= hue <= 350.0 and saturation >= 0.24 and value >= 0.48
    if color == "rose":
        return 335.0 <= hue <= 360.0 and saturation >= 0.20 and 0.42 <= value <= 0.86
    if color == "red":
        return (hue <= 12.0 or hue >= 348.0) and saturation >= 0.42 and value >= 0.32
    if color == "burgundy":
        return (hue <= 12.0 or hue >= 342.0) and saturation >= 0.36 and 0.14 <= value <= 0.54
    return False


def flattened_image_pixels(image: Image.Image) -> list[tuple[int, int, int]]:
    if hasattr(image, "get_flattened_data"):
        return list(image.get_flattened_data())  # type: ignore[attr-defined]
    return list(image.getdata())


def normalized_color_values(value: Any) -> list[str]:
    if value is None:
        return []
    normalized = str(value).strip().lower().replace("_", " ").replace("-", " ")
    if normalized in IGNORED_COLOR_VALUES:
        return []
    if normalized in COLOR_ALIASES:
        return [color for color in COLOR_ALIASES[normalized] if color in CONTROLLED_COLOR_PALETTE]
    if normalized in CONTROLLED_COLOR_PALETTE:
        return [normalized]
    return []


def predicted_color_values(value: Any) -> set[str]:
    if value is None:
        return set()
    colors: set[str] = set()
    for part in str(value).split(","):
        colors.update(normalized_color_values(part))
    return colors


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def error(code: str, message: str) -> dict[str, str]:
    return {"severity": "error", "code": code, "message": message}


def next_actions(passed: bool, virtual_tryon: dict[str, Any]) -> list[str]:
    if not passed:
        return ["fix_actual_photo_ai_smoke_findings"]
    if not virtual_tryon.get("provided"):
        return ["run_actual_photo_virtual_tryon_artifact_check"]
    return ["run_fresh_current_provider_smoke_before_release_claim"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate actual-photo WearHouse AI smoke artifacts without paid API calls.")
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--upload-results", required=True, type=Path)
    parser.add_argument("--virtual-tryon-artifact", type=Path)
    parser.add_argument("--require-virtual-tryon-artifact", action="store_true")
    parser.add_argument("--min-accuracy", type=float, default=0.95)
    parser.add_argument("--min-category-accuracy", type=float, default=0.90)
    parser.add_argument("--min-samples-per-category", type=int, default=5)
    parser.add_argument("--min-color-accuracy", type=float, default=0.70)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = evaluate_actual_photo_ai_smoke(
        manifest_path=args.manifest,
        upload_results_path=args.upload_results,
        virtual_tryon_artifact_path=args.virtual_tryon_artifact,
        min_accuracy=args.min_accuracy,
        min_category_accuracy=args.min_category_accuracy,
        min_samples_per_category=args.min_samples_per_category,
        min_color_accuracy=args.min_color_accuracy,
        require_virtual_tryon_artifact=args.require_virtual_tryon_artifact,
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] or args.allow_fail else 1


if __name__ == "__main__":
    raise SystemExit(main())
