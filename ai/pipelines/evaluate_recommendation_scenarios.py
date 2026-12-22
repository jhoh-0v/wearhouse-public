from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable


CORE_CATEGORIES = {"top", "bottom", "dress"}
NEUTRAL_COLORS = {"black", "white", "gray", "charcoal", "navy", "brown", "beige", "ivory", "khaki", "silver"}
FORMAL_CONTEXT_BLOCKER_STYLES = {"sporty", "outdoor", "street"}
FORMAL_CONTEXT_REQUIRED_STYLES = {"business", "formal", "classic", "minimal"}
FORMAL_CONTEXT_BLOCKER_TITLE_CUES = (
    "shorts",
    "half pants",
    "bermuda",
    "tank",
    "sleeveless",
    "hoodie",
    "sweatpants",
    "track pants",
    "trackpants",
    "training pants",
    "jersey",
    "tee",
    "t-shirt",
    "short sleeve",
    "athletic",
    "leggings",
    "yoga",
    "sandals",
    "slippers",
    "puma",
    "adidas",
    "nike",
    "reebok",
    "fila",
    "반바지",
    "민소매",
    "나시",
    "후드",
    "트레이닝",
    "트랙팬츠",
    "레깅스",
    "져지",
    "운동복",
    "샌들",
    "슬리퍼",
    "티셔츠",
    "반팔",
)

OCCASION_ALIASES = {
    "work": "work",
    "meeting": "work",
    "office": "work",
    "interview": "work",
    "business": "work",
    "formal": "work",
    "classic": "work",
    "업무": "work",
    "회의": "work",
    "면접": "work",
    "출근": "work",
    "비즈니스": "work",
    "포멀": "work",
    "클래식": "work",
    "school": "school",
    "class": "school",
    "campus": "school",
    "수업": "school",
    "학교": "school",
    "강의": "school",
    "date": "date",
    "dinner": "date",
    "데이트": "date",
    "저녁": "date",
    "travel": "travel",
    "trip": "travel",
    "weekend": "travel",
    "여행": "travel",
    "주말": "travel",
    "exercise": "exercise",
    "workout": "exercise",
    "gym": "exercise",
    "운동": "exercise",
    "헬스": "exercise",
    "casual": "casual",
    "daily": "casual",
    "everyday": "casual",
    "일상": "casual",
    "데일리": "casual",
}

OCCASION_STYLE_RULES = {
    "work": {
        "preferred": {"business", "formal", "classic", "minimal"},
        "discouraged": {"street", "sporty", "outdoor"},
    },
    "date": {
        "preferred": {"date", "classic", "minimal", "formal"},
        "discouraged": {"sporty", "outdoor"},
    },
    "travel": {
        "preferred": {"casual", "outdoor", "sporty"},
        "discouraged": {"formal", "business"},
    },
    "exercise": {
        "preferred": {"sporty", "outdoor"},
        "discouraged": {"formal", "business", "date"},
    },
    "school": {
        "preferred": {"casual", "minimal", "street"},
        "discouraged": {"formal", "date"},
    },
    "casual": {
        "preferred": {"casual", "minimal", "street"},
        "discouraged": set(),
    },
}

PREFERRED_STYLE_EQUIVALENTS = {
    "business": {"business", "formal", "classic"},
    "formal": {"formal", "business", "classic"},
    "classic": {"classic", "formal", "business", "minimal"},
    "minimal": {"minimal", "classic"},
    "date": {"date", "classic", "formal", "minimal"},
    "casual": {"casual", "minimal", "street"},
    "sporty": {"sporty", "outdoor"},
    "outdoor": {"outdoor", "sporty"},
    "street": {"street", "casual"},
    "vintage": {"vintage", "classic"},
}


@dataclass(frozen=True)
class ClothingItem:
    id: str
    user_id: str
    category: str
    color: str
    season: str
    style_tags: tuple[str, ...]
    title: str | None = None


@dataclass(frozen=True)
class RecommendationContext:
    occasion: str | None = None
    weather_condition: str | None = None
    temperature_celsius: float | None = None
    preferred_style: str | None = None


@dataclass(frozen=True)
class RecommendationCase:
    name: str
    user_id: str
    context: RecommendationContext
    closet: tuple[ClothingItem, ...]
    recommended_item_ids: tuple[str, ...]
    excluded_item_ids: tuple[str, ...] = ()
    minimum_quality_score: float = 4.0


@dataclass(frozen=True)
class EvaluationFinding:
    severity: str
    code: str
    message: str


@dataclass(frozen=True)
class EvaluationResult:
    case_name: str
    passed: bool
    quality_score: float
    minimum_quality_score: float
    findings: tuple[EvaluationFinding, ...]


def normalize(value: str | None) -> str:
    return "" if value is None else value.strip().lower()


def normalize_occasion(value: str | None) -> str:
    normalized = normalize(value)
    return OCCASION_ALIASES.get(normalized, normalized)


def temperature_bucket(temperature_celsius: float | None) -> str:
    if temperature_celsius is None:
        return "unknown"
    if temperature_celsius <= 10.0:
        return "cold"
    if temperature_celsius >= 27.0:
        return "hot"
    return "mild"


def weather_bucket(weather_condition: str | None) -> str:
    normalized = normalize(weather_condition)
    if not normalized:
        return "unknown"
    if "rain" in normalized or "비" in normalized:
        return "rain"
    if "snow" in normalized or "눈" in normalized:
        return "snow"
    if "cloud" in normalized or "흐림" in normalized or "구름" in normalized:
        return "cloud"
    return "clear"


def style_signals(item: ClothingItem) -> set[str]:
    signals = {normalize(tag) for tag in item.style_tags if normalize(tag)}
    category = normalize(item.category)
    title = normalize(item.title)

    if contains_any(title, (
        "business", "formal", "office", "workwear", "interview", "suit", "blazer", "waistcoat",
        "slacks", "loafer", "oxford", "dress shirt", "formal shirt", "business shirt", "office shirt",
        "formal shoes", "dress shoes",
        "비즈니스", "포멀", "오피스", "면접", "정장", "블레이저", "베스트", "조끼", "슬랙스", "로퍼", "구두",
        "정장 셔츠", "드레스 셔츠",
    )):
        signals.update(("business", "formal", "classic"))
    if contains_any(title, ("classic", "클래식")):
        signals.add("classic")
    if contains_any(title, ("minimal", "simple", "basic", "plain", "미니멀", "심플", "베이직", "무지")):
        signals.add("minimal")
    if contains_any(title, ("hoodie", "jeans", "denim", "tee", "t-shirt", "sneaker", "shorts", "bermuda", "casual",
                           "후드", "청바지", "데님", "티셔츠", "운동화", "스니커즈", "반바지", "캐주얼")):
        signals.add("casual")
    if contains_any(title, ("cargo", "oversize", "graphic", "street", "카고", "오버핏", "그래픽", "스트릿")):
        signals.add("street")
    if contains_any(
        title,
        (
            "training", "track pants", "trackpants", "training pants", "jersey", "running", "gym", "sport",
            "sports", "athletic", "leggings", "yoga", "puma", "adidas", "nike", "reebok", "fila", "bermuda",
            "트레이닝", "트랙팬츠", "져지", "러닝", "헬스", "운동복", "스포츠", "레깅스", "요가",
        ),
    ):
        signals.add("sporty")
    if contains_any(title, ("windbreaker", "parka", "hiking", "outdoor", "rain", "waterproof",
                           "바람막이", "파카", "등산", "아웃도어", "레인", "방수")):
        signals.add("outdoor")
    if contains_any(title, (
        "travel", "trip", "weekend", "crossbody", "backpack", "messenger", "duffel", "tote",
        "여행", "주말", "크로스백", "백팩", "배낭", "메신저", "더플", "토트",
    )):
        signals.update(("casual", "outdoor"))
    if contains_any(title, ("vintage", "retro", "빈티지", "레트로")):
        signals.add("vintage")
    if contains_any(title, ("date", "romantic", "데이트", "로맨틱")):
        signals.add("date")
    if category == "dress" and contains_any(title, ("dress", "gown", "onepiece", "one-piece", "원피스", "드레스")):
        signals.update(("date", "formal", "classic"))

    return signals


def preferred_style_is_represented(preferred_style: str | None, tags: set[str], occasion: str | None = None) -> bool:
    normalized = normalize(preferred_style)
    if not normalized:
        return False
    if normalized in tags:
        return True
    equivalents = PREFERRED_STYLE_EQUIVALENTS.get(normalized, {normalized})
    if tags & equivalents:
        return True
    normalized_occasion = normalize_occasion(occasion)
    if normalized_occasion == "travel" and normalized == "casual" and bool(
        tags & OCCASION_STYLE_RULES["travel"]["preferred"]
    ):
        return True
    return normalized_occasion == "work" and normalized in FORMAL_CONTEXT_REQUIRED_STYLES and bool(
        tags & FORMAL_CONTEXT_REQUIRED_STYLES
    )


def contains_any(value: str, targets: tuple[str, ...]) -> bool:
    return bool(value) and any(target in value for target in targets)


def skeleton_name(items: Iterable[ClothingItem]) -> str:
    categories = [normalize(item.category) for item in items]
    core = [category for category in categories if category in CORE_CATEGORIES]

    if len(core) == 0:
        return "support_only"
    if len(core) != len(set(core)):
        return "duplicate_core"
    if "dress" in core:
        return "dress"
    if {"top", "bottom"}.issubset(core):
        return "top_bottom"
    return "incomplete_core"


def evaluate_case(case: RecommendationCase) -> EvaluationResult:
    findings: list[EvaluationFinding] = []
    closet_by_id = {item.id: item for item in case.closet}
    recommended_ids = list(case.recommended_item_ids)
    excluded_ids = list(case.excluded_item_ids)

    if len(recommended_ids) != len(set(recommended_ids)):
        findings.append(error("duplicate_recommended_items", "recommended_item_ids must be unique."))

    if len(recommended_ids) < 1:
        findings.append(error("recommended_count", "recommended_item_ids must contain one or more items."))

    if len(excluded_ids) != len(set(excluded_ids)):
        findings.append(error("duplicate_excluded_items", "excluded_item_ids must be unique."))

    for item_id in recommended_ids:
        item = closet_by_id.get(item_id)
        if item is None:
            findings.append(error("unknown_recommended_item", f"recommended item {item_id} is not in the closet fixture."))
        elif item.user_id != case.user_id:
            findings.append(error("recommended_item_owner", f"recommended item {item_id} is not owned by the case user."))

    for item_id in excluded_ids:
        item = closet_by_id.get(item_id)
        if item is None:
            findings.append(error("unknown_excluded_item", f"excluded item {item_id} is not in the closet fixture."))
        elif item.user_id != case.user_id:
            findings.append(error("excluded_item_owner", f"excluded item {item_id} is not owned by the case user."))

    if set(recommended_ids) & set(excluded_ids):
        findings.append(error("excluded_item_recommended", "recommended_item_ids must not contain excluded_item_ids."))

    recommended_items = [closet_by_id[item_id] for item_id in recommended_ids if item_id in closet_by_id]
    skeleton = skeleton_name(recommended_items)
    if skeleton in {"support_only", "duplicate_core", "incomplete_core"}:
        findings.append(error("invalid_outfit_skeleton", f"outfit skeleton is invalid: {skeleton}."))

    findings.extend(hard_context_findings(case, recommended_items))

    quality_score = quality_score_for(case, recommended_items, findings)
    if quality_score < case.minimum_quality_score:
        findings.append(
            warning(
                "quality_threshold",
                f"quality score {quality_score:.1f} is below minimum {case.minimum_quality_score:.1f}.",
            )
        )

    passed = not any(finding.severity == "error" for finding in findings) and quality_score >= case.minimum_quality_score
    return EvaluationResult(case.name, passed, quality_score, case.minimum_quality_score, tuple(findings))


def hard_context_findings(
    case: RecommendationCase,
    recommended_items: list[ClothingItem],
) -> list[EvaluationFinding]:
    findings: list[EvaluationFinding] = []
    occasion = normalize_occasion(case.context.occasion)
    preferred_style = normalize(case.context.preferred_style)
    formal_context = occasion == "work" or preferred_style in FORMAL_CONTEXT_REQUIRED_STYLES

    if formal_context:
        for item in recommended_items:
            item_signals = style_signals(item)
            title = normalize(item.title)
            category = normalize(item.category)
            blocker_style = item_signals & FORMAL_CONTEXT_BLOCKER_STYLES and category in {"top", "bottom", "dress", "shoes", "boots"}
            blocker_title = contains_any(title, FORMAL_CONTEXT_BLOCKER_TITLE_CUES)
            if blocker_style or blocker_title:
                findings.append(error(
                    "formal_context_casual_item",
                    f"formal context cannot recommend clearly casual item {item.id}.",
                ))

    if requires_outerwear(case) and closet_has_available_outerwear(case) and not any(
        normalize(item.category) == "outerwear" for item in recommended_items
    ):
        findings.append(error(
            "missing_required_outerwear",
            "cold or wet-weather recommendation must include available outerwear.",
        ))

    findings.extend(occasion_context_findings(case, recommended_items))
    return findings


def occasion_context_findings(
    case: RecommendationCase,
    recommended_items: list[ClothingItem],
) -> list[EvaluationFinding]:
    occasion = normalize_occasion(case.context.occasion)
    rules = OCCASION_STYLE_RULES.get(occasion)
    if not rules:
        return []

    tags = {tag for item in recommended_items for tag in style_signals(item)}
    preferred_style = normalize(case.context.preferred_style)
    if preferred_style and preferred_style_is_represented(preferred_style, tags, case.context.occasion):
        return []

    preferred = rules["preferred"]
    discouraged = rules["discouraged"]
    if tags & discouraged and not tags & preferred:
        return [
            error(
                "occasion_style_conflict",
                f"occasion {occasion} cannot recommend an outfit dominated by incompatible style signals.",
            )
        ]
    return []


def requires_outerwear(case: RecommendationCase) -> bool:
    temperature = case.context.temperature_celsius
    if temperature is not None and temperature <= 15.0:
        return True
    return weather_bucket(case.context.weather_condition) in {"rain", "snow"} and temperature is not None and temperature <= 18.0


def closet_has_available_outerwear(case: RecommendationCase) -> bool:
    excluded = set(case.excluded_item_ids)
    return any(item.id not in excluded and normalize(item.category) == "outerwear" for item in case.closet)


def quality_score_for(
    case: RecommendationCase,
    items: list[ClothingItem],
    findings: list[EvaluationFinding],
) -> float:
    if not items:
        return 0.0

    score = 0.0
    categories = {normalize(item.category) for item in items}
    seasons = {normalize(item.season) for item in items}
    colors = [normalize(item.color) for item in items]
    tags = {tag for item in items for tag in style_signals(item)}
    occasion = normalize_occasion(case.context.occasion)
    temp = temperature_bucket(case.context.temperature_celsius)
    weather = weather_bucket(case.context.weather_condition)
    preferred_style = normalize(case.context.preferred_style)

    if skeleton_name(items) in {"top_bottom", "dress"}:
        score += 2.0

    if preferred_style:
        if preferred_style_is_represented(preferred_style, tags, case.context.occasion):
            score += 1.5
        else:
            findings.append(warning("preferred_style_missing", f"preferred style {preferred_style} is not represented."))

    rules = OCCASION_STYLE_RULES.get(occasion)
    if rules:
        preferred = rules["preferred"]
        discouraged = rules["discouraged"]
        if tags & preferred:
            score += 1.5
        else:
            findings.append(warning("occasion_style_missing", f"occasion {occasion} has no preferred style tag."))
        if tags & discouraged and not tags & preferred and not preferred_style_is_represented(
            preferred_style,
            tags,
            case.context.occasion,
        ):
            findings.append(warning("occasion_style_conflict", f"occasion {occasion} is dominated by discouraged tags."))

    if temp == "cold":
        if categories & {"outerwear"}:
            score += 1.0
        if seasons <= {"summer"}:
            findings.append(warning("cold_weather_season_conflict", "cold-weather recommendation uses only summer items."))
        if seasons & {"winter", "all_season"}:
            score += 1.0
    elif temp == "hot":
        if "outerwear" in categories or "winter" in seasons:
            findings.append(warning("hot_weather_layer_conflict", "hot-weather recommendation includes outerwear or winter items."))
        else:
            score += 1.0
        if seasons & {"summer", "all_season"}:
            score += 1.0
    elif temp == "mild" and seasons & {"spring", "fall", "all_season"}:
        score += 1.0

    if weather in {"rain", "snow"}:
        if categories & {"outerwear", "shoes", "boots"}:
            score += 1.0
        if tags & {"outdoor", "sporty"}:
            score += 0.5

    if occasion == "travel":
        if categories & {"bag"} and tags & {"casual", "outdoor", "sporty"}:
            score += 1.0
        if categories & {"shoes", "boots"} and tags & {"casual", "outdoor", "sporty"}:
            score += 0.5

    accent_count = sum(1 for color in colors if color not in NEUTRAL_COLORS)
    if accent_count <= 1:
        score += 1.0
    elif accent_count >= 3:
        findings.append(warning("color_coordination_risk", "recommendation uses three or more accent colors."))

    return score


def error(code: str, message: str) -> EvaluationFinding:
    return EvaluationFinding("error", code, message)


def warning(code: str, message: str) -> EvaluationFinding:
    return EvaluationFinding("warning", code, message)


def case_from_dict(data: dict, defaults: dict | None = None) -> RecommendationCase:
    merged = {**(defaults or {}), **data}
    closet = [
        ClothingItem(
            id=item["id"],
            user_id=item["user_id"],
            category=item["category"],
            color=item["color"],
            season=item["season"],
            style_tags=tuple(item.get("style_tags", [])),
            title=item.get("title"),
        )
        for item in merged.get("closet", [])
    ]
    return RecommendationCase(
        name=merged["name"],
        user_id=merged["user_id"],
        context=RecommendationContext(**merged.get("context", {})),
        closet=tuple(closet),
        recommended_item_ids=tuple(merged.get("recommended_item_ids", [])),
        excluded_item_ids=tuple(merged.get("excluded_item_ids", [])),
        minimum_quality_score=float(merged.get("minimum_quality_score", 4.0)),
    )


def result_to_dict(result: EvaluationResult) -> dict:
    return {
        "case_name": result.case_name,
        "passed": result.passed,
        "quality_score": result.quality_score,
        "minimum_quality_score": result.minimum_quality_score,
        "findings": [finding.__dict__ for finding in result.findings],
    }


def load_cases(path: Path) -> list[RecommendationCase]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    defaults = {
        "user_id": payload.get("user_id"),
        "closet": payload.get("closet", []),
    }
    return [case_from_dict(item, defaults) for item in payload.get("cases", [])]


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate WearHouse recommendation fixture scenarios offline.")
    parser.add_argument("path", type=Path, help="JSON file containing a top-level cases array.")
    args = parser.parse_args()

    results = [evaluate_case(case) for case in load_cases(args.path)]
    print(json.dumps({"results": [result_to_dict(result) for result in results]}, indent=2))
    return 0 if all(result.passed for result in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
