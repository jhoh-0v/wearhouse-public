from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import asdict
from pathlib import Path
from typing import Iterable

from ai.inference.representative_cropper import CropBounds
from ai.pipelines.evaluate_recommendation_scenarios import (
    ClothingItem,
    RecommendationCase,
    RecommendationContext,
    evaluate_case as evaluate_recommendation_case,
    result_to_dict,
)
from ai.pipelines.evaluate_virtual_tryon_preparation_quality import (
    PreparationCase,
    evaluate_cases as evaluate_tryon_preparation_cases,
    evidence,
)


USER_ID = "11111111-1111-4111-8111-111111111111"


def evaluate_local_closet_smoke(
    recommendation_cases: Iterable[RecommendationCase] | None = None,
    preparation_cases: Iterable[PreparationCase] | None = None,
) -> dict:
    closet = default_closet()
    recommendation_results = [
        result_to_dict(evaluate_recommendation_case(case))
        for case in (tuple(recommendation_cases) if recommendation_cases is not None else default_recommendation_cases(closet))
    ]
    tryon_report = evaluate_tryon_preparation_cases(preparation_cases or default_preparation_cases())
    recommendation_passed = all(result["passed"] for result in recommendation_results)
    passed = recommendation_passed and tryon_report["passed"]

    return {
        "passed": passed,
        "closet_summary": closet_summary(closet),
        "recommendation": {
            "passed": recommendation_passed,
            "summary": {
                "cases": len(recommendation_results),
                "failed_cases": [
                    result["case_name"]
                    for result in recommendation_results
                    if not result["passed"]
                ],
            },
            "results": recommendation_results,
        },
        "virtual_tryon_preparation": tryon_report,
        "next_actions": next_actions(passed, recommendation_results, tryon_report),
    }


def default_closet() -> tuple[ClothingItem, ...]:
    return (
        item(
            "aaaaaaaa-0000-4000-8000-000000000001",
            "top",
            "white",
            "all_season",
            ("business", "minimal", "classic"),
            "White dress shirt",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000002",
            "bottom",
            "navy",
            "all_season",
            ("business", "minimal", "classic"),
            "Navy wool slacks",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000003",
            "shoes",
            "black",
            "all_season",
            ("classic", "business"),
            "Black leather loafers",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000004",
            "outerwear",
            "black",
            "winter",
            ("classic", "minimal"),
            "Black wool overcoat",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000005",
            "top",
            "white",
            "summer",
            ("sporty",),
            "White sport training tee",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000006",
            "bottom",
            "gray",
            "summer",
            ("sporty",),
            "Gray training shorts",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000007",
            "shoes",
            "blue",
            "all_season",
            ("sporty", "casual"),
            "Blue running sneakers",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000008",
            "dress",
            "black",
            "spring",
            ("date", "classic"),
            "Black classic date dress",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000009",
            "top",
            "beige",
            "fall",
            ("casual", "outdoor"),
            "Beige utility shirt jacket",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000010",
            "bottom",
            "navy",
            "all_season",
            ("casual", "minimal"),
            "Dark navy straight denim pants",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000011",
            "bag",
            "brown",
            "all_season",
            ("casual", "outdoor"),
            "Brown travel crossbody bag",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000012",
            "boots",
            "black",
            "winter",
            ("classic", "minimal"),
            "Black ankle boots",
        ),
        item(
            "aaaaaaaa-0000-4000-8000-000000000013",
            "accessory",
            "silver",
            "all_season",
            ("minimal", "classic"),
            "Silver watch",
        ),
    )


def default_recommendation_cases(closet: tuple[ClothingItem, ...]) -> tuple[RecommendationCase, ...]:
    return (
        RecommendationCase(
            name="closet smoke interview business clear",
            user_id=USER_ID,
            context=RecommendationContext("interview", "clear", 20.0, "business"),
            closet=closet,
            recommended_item_ids=ids(1, 2, 3),
            minimum_quality_score=6.0,
        ),
        RecommendationCase(
            name="closet smoke snowy cold business",
            user_id=USER_ID,
            context=RecommendationContext("work", "snow", 1.0, "minimal"),
            closet=closet,
            recommended_item_ids=ids(1, 2, 4, 12),
            minimum_quality_score=7.0,
        ),
        RecommendationCase(
            name="closet smoke hot exercise sporty",
            user_id=USER_ID,
            context=RecommendationContext("exercise", "clear", 29.0, "sporty"),
            closet=closet,
            recommended_item_ids=ids(5, 6, 7),
            minimum_quality_score=6.0,
        ),
        RecommendationCase(
            name="closet smoke date spring classic",
            user_id=USER_ID,
            context=RecommendationContext("date", "clear", 18.0, "date"),
            closet=closet,
            recommended_item_ids=ids(8, 12),
            minimum_quality_score=6.0,
        ),
        RecommendationCase(
            name="closet smoke travel casual cloudy",
            user_id=USER_ID,
            context=RecommendationContext("travel", "cloudy", 17.0, "casual"),
            closet=closet,
            recommended_item_ids=ids(9, 10, 11),
            minimum_quality_score=6.0,
        ),
        RecommendationCase(
            name="closet smoke excluded shoes respected",
            user_id=USER_ID,
            context=RecommendationContext("exercise", "clear", 28.0, "sporty"),
            closet=closet,
            recommended_item_ids=ids(5, 6),
            excluded_item_ids=ids(7),
            minimum_quality_score=6.0,
        ),
    )


def default_preparation_cases() -> tuple[PreparationCase, ...]:
    clean_top = evidence(
        category="top",
        source_classes=("shirt",),
        color=(230, 230, 225, 255),
        bounds=CropBounds(left=64, top=40, right=190, bottom=220),
    )
    clean_bottom = evidence(
        category="bottom",
        source_classes=("pants",),
        color=(24, 38, 72, 255),
        bounds=CropBounds(left=82, top=42, right=174, bottom=230),
    )
    ambiguous_boot_like_shoe = evidence(
        category="shoes",
        source_classes=("ankle boot",),
        color=(34, 34, 36, 255),
        bounds=CropBounds(left=82, top=166, right=176, bottom=204),
        warnings=("boot_reference_too_small_for_shaft_preservation",),
    )
    truncated_outerwear = evidence(
        category="outerwear",
        source_classes=("coat",),
        color=(30, 31, 34, 255),
        bounds=CropBounds(left=0, top=42, right=120, bottom=224),
        warnings=("source_crop_may_be_truncated",),
    )
    return (
        PreparationCase(
            name="closet smoke clean shirt ready",
            evidence=clean_top,
            expected_tryon_ready=True,
        ),
        PreparationCase(
            name="closet smoke clean pants ready",
            evidence=clean_bottom,
            expected_tryon_ready=True,
        ),
        PreparationCase(
            name="closet smoke boot-like shoe crop blocked",
            evidence=ambiguous_boot_like_shoe,
            expected_tryon_ready=False,
            expected_flags=(
                "boot_reference_too_small_for_shaft_preservation",
                "requires_product_or_generative_reference",
            ),
        ),
        PreparationCase(
            name="closet smoke truncated outerwear blocked",
            evidence=truncated_outerwear,
            expected_tryon_ready=False,
            expected_flags=(
                "source_crop_may_be_truncated",
                "requires_product_or_generative_reference",
            ),
        ),
    )


def item(
    suffix_id: str,
    category: str,
    color: str,
    season: str,
    style_tags: tuple[str, ...],
    title: str,
) -> ClothingItem:
    return ClothingItem(
        id=suffix_id,
        user_id=USER_ID,
        category=category,
        color=color,
        season=season,
        style_tags=style_tags,
        title=title,
    )


def ids(*indexes: int) -> tuple[str, ...]:
    return tuple(f"aaaaaaaa-0000-4000-8000-{index:012d}" for index in indexes)


def closet_summary(closet: tuple[ClothingItem, ...]) -> dict:
    category_counts = Counter(item.category for item in closet)
    return {
        "items": len(closet),
        "categories": dict(sorted(category_counts.items())),
        "canonical_input_shape": [asdict(item) for item in closet],
    }


def next_actions(passed: bool, recommendation_results: list[dict], tryon_report: dict) -> list[str]:
    if passed:
        return ["run_real_photo_provider_smoke_before_release_claim"]

    actions = [
        f"fix_recommendation_case:{result['case_name']}"
        for result in recommendation_results
        if not result["passed"]
    ]
    if not tryon_report["passed"]:
        actions.append("fix_virtual_tryon_preparation_cases")
    return actions


def main() -> int:
    parser = argparse.ArgumentParser(description="Run a local closet-shaped AI smoke check without paid providers.")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    report = evaluate_local_closet_smoke()
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
