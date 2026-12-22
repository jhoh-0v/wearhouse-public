from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

from ai.pipelines.evaluate_recommendation_scenarios import (
    ClothingItem,
    RecommendationCase,
    evaluate_case,
    load_cases,
    normalize_occasion,
    result_to_dict,
)


MUTATIONS = (
    "drop_style_tags",
    "wrong_summer_season",
    "core_category_to_accessory",
    "accent_color_noise",
    "context_incompatible_style_cues",
)

ACCENT_COLORS = ("orange", "purple", "yellow", "red")
INCOMPATIBLE_STYLE_PROFILES = {
    "work": {
        "tags": ("casual",),
        "titles": {
            "top": "White short sleeve t-shirt",
            "bottom": "Khaki shorts",
            "dress": "Sleeveless casual mini dress",
            "shoes": "Rubber slippers",
            "boots": "Sporty training boots",
            "outerwear": "Logo hoodie",
        },
    },
    "exercise": {
        "tags": ("business", "formal"),
        "titles": {
            "top": "White dress shirt",
            "bottom": "Navy office slacks",
            "dress": "Formal dinner dress",
            "shoes": "Black leather loafer",
            "boots": "Black formal ankle boots",
            "outerwear": "Office blazer",
        },
    },
    "date": {
        "tags": ("sporty",),
        "titles": {
            "top": "Gym training tee",
            "bottom": "Black track pants",
            "dress": "Sport jersey dress",
            "shoes": "Running sneakers",
            "boots": "Trail hiking boots",
            "outerwear": "Training windbreaker",
        },
    },
    "travel": {
        "tags": ("business", "formal"),
        "titles": {
            "top": "White office dress shirt",
            "bottom": "Navy business slacks",
            "dress": "Formal black dress",
            "shoes": "Polished formal shoes",
            "boots": "Polished formal ankle boots",
            "outerwear": "Office blazer",
            "bag": "Formal date clutch",
        },
    },
    "school": {
        "tags": ("formal", "date"),
        "titles": {
            "top": "Formal dinner blouse",
            "bottom": "Formal wool slacks",
            "dress": "Romantic date dress",
            "shoes": "Polished formal shoes",
            "outerwear": "Formal evening blazer",
        },
    },
    "casual": {
        "tags": ("formal", "business"),
        "titles": {
            "top": "White office dress shirt",
            "bottom": "Navy business slacks",
            "dress": "Formal black dress",
            "shoes": "Polished formal shoes",
            "outerwear": "Office blazer",
        },
    },
}


def mutate_case(case: RecommendationCase, mutation: str) -> RecommendationCase:
    recommended_ids = set(case.recommended_item_ids)
    mutated_items: list[ClothingItem] = []
    accent_index = 0

    for item in case.closet:
        if item.id not in recommended_ids:
            mutated_items.append(item)
            continue

        if mutation == "drop_style_tags":
            mutated_items.append(replace(item, style_tags=()))
        elif mutation == "wrong_summer_season":
            mutated_items.append(replace(item, season="summer"))
        elif mutation == "core_category_to_accessory" and item.category in {"top", "bottom", "dress"}:
            mutated_items.append(replace(item, category="accessory"))
        elif mutation == "accent_color_noise":
            color = ACCENT_COLORS[accent_index % len(ACCENT_COLORS)]
            accent_index += 1
            mutated_items.append(replace(item, color=color))
        elif mutation == "context_incompatible_style_cues":
            mutated_items.append(apply_context_incompatible_style_cues(case, item))
        else:
            mutated_items.append(item)

    return replace(case, name=f"{case.name} / {mutation}", closet=tuple(mutated_items))


def apply_context_incompatible_style_cues(case: RecommendationCase, item: ClothingItem) -> ClothingItem:
    profile = INCOMPATIBLE_STYLE_PROFILES.get(normalize_occasion(case.context.occasion))
    if profile is None:
        profile = INCOMPATIBLE_STYLE_PROFILES["casual"]
    category = item.category.lower()
    title = (profile.get("titles") or {}).get(category)
    if title is None:
        return item
    return replace(item, style_tags=tuple(profile["tags"]), title=title)


def evaluate_robustness(cases: list[RecommendationCase], mutations: tuple[str, ...] = MUTATIONS) -> dict:
    rows = []
    for case in cases:
        baseline = evaluate_case(case)
        mutation_rows = []
        for mutation in mutations:
            mutated_result = evaluate_case(mutate_case(case, mutation))
            mutation_rows.append({
                "mutation": mutation,
                "passed": mutated_result.passed,
                "quality_score": mutated_result.quality_score,
                "quality_delta": round(mutated_result.quality_score - baseline.quality_score, 3),
                "findings": [finding.__dict__ for finding in mutated_result.findings],
            })
        rows.append({
            "case_name": case.name,
            "baseline": result_to_dict(baseline),
            "mutations": mutation_rows,
        })

    total_mutations = sum(len(row["mutations"]) for row in rows)
    failed_mutations = sum(
        1
        for row in rows
        for mutation in row["mutations"]
        if not mutation["passed"]
    )
    average_delta = 0.0
    if total_mutations:
        average_delta = round(
            sum(mutation["quality_delta"] for row in rows for mutation in row["mutations"]) / total_mutations,
            3,
        )

    return {
        "summary": {
            "cases": len(rows),
            "mutations_per_case": len(mutations),
            "failed_mutations": failed_mutations,
            "average_quality_delta": average_delta,
        },
        "results": rows,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate recommendation robustness under metadata perturbations.")
    parser.add_argument("path", type=Path, help="JSON scorecard file containing recommendation cases.")
    parser.add_argument(
        "--mutation",
        action="append",
        choices=MUTATIONS,
        help="Mutation to run. May be repeated. Defaults to all mutations.",
    )
    args = parser.parse_args()

    mutations = tuple(args.mutation) if args.mutation else MUTATIONS
    report = evaluate_robustness(load_cases(args.path), mutations)
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

