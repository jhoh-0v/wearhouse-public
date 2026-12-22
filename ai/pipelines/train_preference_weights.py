from __future__ import annotations

import argparse
import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable


CATEGORIES = (
    "top",
    "bottom",
    "outerwear",
    "dress",
    "shoes",
    "bag",
    "accessory",
)

COLORS = (
    "white",
    "ivory",
    "gray",
    "charcoal",
    "black",
    "light_pink",
    "pink",
    "rose",
    "mauve",
    "peach",
    "coral",
    "light_blue",
    "blue",
    "navy",
    "beige",
    "brown",
    "mint",
    "green",
    "khaki",
    "red",
    "burgundy",
    "yellow",
    "purple",
    "orange",
    "silver",
    "gold",
    "multicolor",
)

SEASONS = (
    "spring",
    "summer",
    "fall",
    "winter",
    "all_season",
)

STYLE_TAGS = (
    "casual",
    "minimal",
    "formal",
    "business",
    "classic",
    "street",
    "sporty",
    "outdoor",
    "vintage",
    "date",
)

NEUTRAL_COLORS = {
    "black",
    "white",
    "gray",
    "charcoal",
    "navy",
    "brown",
    "beige",
    "ivory",
    "khaki",
}

OCCASION_ALIASES = {
    "work": "work",
    "meeting": "work",
    "office": "work",
    "interview": "work",
    "school": "school",
    "class": "school",
    "campus": "school",
    "date": "date",
    "dinner": "date",
    "travel": "travel",
    "trip": "travel",
    "weekend": "travel",
    "exercise": "exercise",
    "workout": "exercise",
    "gym": "exercise",
    "casual": "casual",
    "daily": "casual",
    "everyday": "casual",
}

DEFAULT_OUTPUT_PATH = Path(__file__).resolve().parents[1] / "artifacts" / "recommendation_preference_weights.json"


@dataclass(frozen=True)
class ClothingItem:
    category: str
    color: str
    season: str
    style_tags: tuple[str, ...]


@dataclass(frozen=True)
class RecommendationContext:
    occasion: str | None
    weather_condition: str | None
    temperature_celsius: float | None
    preferred_style: str | None = None


@dataclass(frozen=True)
class TrainingExample:
    item: ClothingItem
    context: RecommendationContext
    target: float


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
    if "rain" in normalized:
        return "rain"
    if "snow" in normalized:
        return "snow"
    if "cloud" in normalized:
        return "cloud"
    return "clear"


def color_group(color: str | None) -> str:
    normalized = normalize(color)
    if normalized in NEUTRAL_COLORS:
        return "neutral"
    if normalized == "multicolor":
        return "multicolor"
    return "accent"


def extract_features(item: ClothingItem, context: RecommendationContext) -> dict[str, float]:
    category = normalize(item.category)
    color = normalize(item.color)
    season = normalize(item.season)
    tags = tuple(sorted({normalize(tag) for tag in item.style_tags if normalize(tag)}))
    occasion = normalize_occasion(context.occasion)
    preferred_style = normalize(context.preferred_style)
    temp_bucket = temperature_bucket(context.temperature_celsius)
    weather = weather_bucket(context.weather_condition)

    features: dict[str, float] = {
        "bias": 1.0,
        f"category:{category}": 1.0,
        f"color:{color}": 1.0,
        f"color_group:{color_group(color)}": 1.0,
        f"season:{season}": 1.0,
        f"temp:{temp_bucket}|category:{category}": 1.0,
        f"temp:{temp_bucket}|season:{season}": 1.0,
        f"weather:{weather}|category:{category}": 1.0,
    }

    if occasion:
        features[f"occasion:{occasion}"] = 1.0
        features[f"occasion:{occasion}|category:{category}"] = 1.0

    for tag in tags:
        features[f"tag:{tag}"] = 1.0
        if occasion:
            features[f"occasion:{occasion}|tag:{tag}"] = 1.0
        if preferred_style:
            features[f"preferred_style:{preferred_style}|tag:{tag}"] = 1.0
        features[f"weather:{weather}|tag:{tag}"] = 1.0

    return features


def simulated_user_score(item: ClothingItem, context: RecommendationContext) -> float:
    tags = set(item.style_tags)
    color = normalize(item.color)
    category = normalize(item.category)
    season = normalize(item.season)
    occasion = normalize_occasion(context.occasion)
    temp_bucket = temperature_bucket(context.temperature_celsius)
    weather = weather_bucket(context.weather_condition)

    score = 0.0
    score += sum({
        "minimal": 1.6,
        "casual": 1.3,
        "classic": 1.0,
        "business": 0.5,
        "vintage": 0.3,
        "street": -0.4,
    }.get(tag, 0.0) for tag in tags)

    if color in NEUTRAL_COLORS:
        score += 0.8
    elif color in {"orange", "purple", "yellow", "gold", "multicolor"}:
        score -= 0.9
    elif color in {"blue", "light_blue", "green", "mint", "pink", "light_pink", "red", "coral", "burgundy"}:
        score -= 0.2

    if occasion == "work":
        score += 2.6 if tags & {"business", "formal"} else 0.0
        score += 1.4 if tags & {"minimal", "classic"} else 0.0
        score -= 1.2 if tags & {"street", "sporty", "outdoor"} else 0.0
    elif occasion == "date":
        score += 2.4 if tags & {"date", "classic", "minimal"} else 0.0
        score -= 1.0 if tags & {"sporty", "outdoor"} else 0.0
    elif occasion == "travel":
        score += 2.2 if tags & {"casual", "outdoor", "sporty"} else 0.0
        score -= 1.0 if tags & {"formal", "business"} else 0.0
    elif occasion == "exercise":
        score += 3.0 if tags & {"sporty", "outdoor"} else 0.0
        score -= 1.6 if tags & {"formal", "business", "date"} else 0.0
    elif occasion == "school":
        score += 1.5 if tags & {"casual", "minimal", "street"} else 0.0
        score -= 0.8 if tags & {"formal", "date"} else 0.0
    elif occasion == "casual":
        score += 1.8 if tags & {"casual", "minimal", "street"} else 0.0

    if temp_bucket == "cold":
        score += 1.4 if season in {"winter", "all_season"} else -1.2
        score += 1.6 if category == "outerwear" else 0.0
    elif temp_bucket == "hot":
        score += 1.4 if season in {"summer", "all_season"} else -1.2
        score -= 1.8 if category == "outerwear" or season == "winter" else 0.0
    elif temp_bucket == "mild":
        score += 0.9 if season in {"spring", "fall", "all_season"} else 0.0

    if weather in {"rain", "snow"}:
        score += 1.4 if category in {"outerwear", "shoes"} else 0.0
        score += 1.0 if tags & {"outdoor", "sporty"} else 0.0

    return score


def target_from_score(score: float) -> float:
    if score >= 2.4:
        return 1.0
    if score <= -0.7:
        return 0.0
    return 0.5


def target_from_feedback(feedback_type: str | None) -> float | None:
    normalized = normalize(feedback_type)
    if normalized == "like":
        return 1.0
    if normalized == "dislike":
        return 0.0
    if normalized == "neutral":
        return 0.5
    return None


def list_value(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, tuple):
        return list(value)
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return []
        if stripped.startswith("["):
            parsed = json.loads(stripped)
            return parsed if isinstance(parsed, list) else []
        if stripped.startswith("{") and stripped.endswith("}"):
            inner = stripped[1:-1]
            return [part.strip().strip('"') for part in inner.split(",") if part.strip()]
        return [stripped]
    return [value]


def context_field(context: dict[str, Any], snake_case: str, camel_case: str) -> Any:
    if snake_case in context:
        return context[snake_case]
    return context.get(camel_case)


def parse_context(value: Any) -> RecommendationContext:
    if value is None:
        context: dict[str, Any] = {}
    elif isinstance(value, dict):
        context = value
    elif isinstance(value, str):
        context = json.loads(value)
    else:
        context = {}

    temperature = context_field(context, "temperature_celsius", "temperatureCelsius")
    return RecommendationContext(
        context_field(context, "occasion", "occasion"),
        context_field(context, "weather_condition", "weatherCondition"),
        float(temperature) if temperature is not None else None,
        context_field(context, "preferred_style", "preferredStyle"),
    )


def clothing_item_from_record(record: dict[str, Any]) -> ClothingItem:
    return ClothingItem(
        str(record.get("category") or ""),
        str(record.get("color") or ""),
        str(record.get("season") or ""),
        tuple(str(tag) for tag in list_value(record.get("style_tags"))),
    )


def load_feedback_examples_from_export(path: Path) -> list[TrainingExample]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return load_feedback_examples_from_mapping(payload)


def load_feedback_examples_from_mapping(payload: dict[str, Any]) -> list[TrainingExample]:
    recommendations = {
        str(recommendation.get("id")): recommendation
        for recommendation in payload.get("recommendations", [])
        if recommendation.get("id") is not None
    }
    clothing_items = {
        str(item.get("id")): item
        for item in payload.get("clothing_items", [])
        if item.get("id") is not None
    }
    feedback_rows = payload.get("recommendation_feedback", payload.get("feedback", []))

    examples: list[TrainingExample] = []
    for feedback in feedback_rows:
        target = target_from_feedback(feedback.get("feedback_type"))
        if target is None:
            continue

        recommendation = recommendations.get(str(feedback.get("recommendation_id")))
        if recommendation is None:
            continue

        context = parse_context(recommendation.get("context"))
        user_id = recommendation.get("user_id")
        for item_id in list_value(recommendation.get("recommended_item_ids")):
            item = clothing_items.get(str(item_id))
            if item is None:
                continue
            if user_id is not None and item.get("user_id") is not None and str(item.get("user_id")) != str(user_id):
                continue
            examples.append(TrainingExample(clothing_item_from_record(item), context, target))

    return examples


def load_feedback_examples_from_database(database_url: str) -> list[TrainingExample]:
    try:
        import psycopg
    except ImportError as exception:
        raise RuntimeError(
            "Database retraining requires psycopg. Install ai requirements before using --database-url."
        ) from exception

    query = """
        select
            r.context,
            f.feedback_type,
            ci.category,
            ci.color,
            ci.season,
            ci.style_tags
        from recommendation_feedback f
        join recommendations r
          on r.id = f.recommendation_id
         and r.user_id = f.user_id
        join lateral unnest(r.recommended_item_ids) as recommended_item_id on true
        join clothing_items ci
          on ci.id = recommended_item_id
         and ci.user_id = r.user_id
        where f.feedback_type in ('like', 'dislike', 'neutral')
    """

    examples: list[TrainingExample] = []
    with psycopg.connect(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(query)
            for context, feedback_type, category, color, season, style_tags in cursor.fetchall():
                target = target_from_feedback(feedback_type)
                if target is None:
                    continue
                item = ClothingItem(
                    str(category or ""),
                    str(color or ""),
                    str(season or ""),
                    tuple(str(tag) for tag in list_value(style_tags)),
                )
                examples.append(TrainingExample(item, parse_context(context), target))

    return examples


def repeat_examples(examples: list[TrainingExample], repeat: int) -> list[TrainingExample]:
    if repeat <= 1:
        return list(examples)
    return [example for example in examples for _ in range(repeat)]


def generate_synthetic_examples(count: int, seed: int) -> list[TrainingExample]:
    rng = random.Random(seed)
    contexts = [
        RecommendationContext("work", "clear", 16.0, "minimal"),
        RecommendationContext("date", "clear", 20.0, None),
        RecommendationContext("travel", "cloud", 18.0, "casual"),
        RecommendationContext("exercise", "clear", 24.0, "sporty"),
        RecommendationContext("school", "rain", 13.0, "casual"),
        RecommendationContext("casual", "clear", 29.0, None),
        RecommendationContext("daily", "rain", 8.0, None),
    ]

    examples: list[TrainingExample] = []
    anchors = [
        (ClothingItem("top", "black", "all_season", ("minimal", "classic")), contexts[0]),
        (ClothingItem("bottom", "navy", "all_season", ("business", "minimal")), contexts[0]),
        (ClothingItem("top", "orange", "summer", ("street",)), contexts[0]),
        (ClothingItem("outerwear", "beige", "winter", ("outdoor", "casual")), contexts[6]),
        (ClothingItem("top", "white", "summer", ("sporty",)), contexts[3]),
        (ClothingItem("dress", "navy", "all_season", ("date", "classic")), contexts[1]),
    ]
    for item, context in anchors:
        examples.append(TrainingExample(item, context, target_from_score(simulated_user_score(item, context))))

    for _ in range(count):
        style_count = rng.choice((1, 1, 2, 2, 3))
        tags = tuple(sorted(rng.sample(STYLE_TAGS, style_count)))
        item = ClothingItem(
            rng.choice(CATEGORIES),
            rng.choice(COLORS),
            rng.choice(SEASONS),
            tags,
        )
        context = rng.choice(contexts)
        examples.append(TrainingExample(item, context, target_from_score(simulated_user_score(item, context))))
    return examples


def sigmoid(value: float) -> float:
    if value >= 0:
        z = math.exp(-value)
        return 1.0 / (1.0 + z)
    z = math.exp(value)
    return z / (1.0 + z)


def predict_probability(weights: dict[str, float], features: dict[str, float]) -> float:
    return sigmoid(sum(weights.get(name, 0.0) * value for name, value in features.items()))


def train_weights(
    examples: list[TrainingExample],
    epochs: int,
    learning_rate: float,
    l2: float,
    seed: int,
) -> dict[str, float]:
    rng = random.Random(seed)
    weights: dict[str, float] = {}
    rows = [(extract_features(example.item, example.context), example.target) for example in examples]

    for _ in range(epochs):
        rng.shuffle(rows)
        for features, target in rows:
            prediction = predict_probability(weights, features)
            error = prediction - target
            for name, value in features.items():
                current = weights.get(name, 0.0)
                weights[name] = current - learning_rate * (error * value + l2 * current)

    return {
        name: round(weight, 6)
        for name, weight in sorted(weights.items())
        if abs(weight) >= 0.015
    }


def evaluate(weights: dict[str, float], examples: Iterable[TrainingExample]) -> dict[str, float]:
    example_list = list(examples)
    total = 0
    correct = 0
    loss = 0.0
    for example in example_list:
        probability = predict_probability(weights, extract_features(example.item, example.context))
        target = example.target
        clipped = min(max(probability, 1e-6), 1.0 - 1e-6)
        loss += -(target * math.log(clipped) + (1.0 - target) * math.log(1.0 - clipped))
        if target != 0.5:
            total += 1
            predicted_label = 1.0 if probability >= 0.5 else 0.0
            correct += 1 if predicted_label == target else 0

    return {
        "binary_accuracy": round(correct / total, 4) if total else 0.0,
        "average_log_loss": round(loss / max(1, len(example_list)), 4),
    }


def build_artifact(
    weights: dict[str, float],
    train_examples: list[TrainingExample],
    validation_examples: list[TrainingExample],
    seed: int,
    source: str,
    synthetic_examples: int,
    feedback_examples: int,
) -> dict:
    return {
        "version": "recommendation_preference_weights_v1",
        "model_type": "logistic_regression_feature_weights",
        "source": source,
        "feature_schema": "wearhouse_recommendation_preference_features_v1",
        "feature_weights": weights,
        "training_summary": {
            "seed": seed,
            "train_examples": len(train_examples),
            "validation_examples": len(validation_examples),
            "synthetic_examples": synthetic_examples,
            "feedback_examples": feedback_examples,
            "validation": evaluate(weights, validation_examples),
            "synthetic_user_policy": "minimal/casual/classic preference with context-aware work/date/travel/exercise and weather-season penalties",
        },
    }


def train_artifact(
    examples: int = 1600,
    epochs: int = 220,
    learning_rate: float = 0.045,
    l2: float = 0.0008,
    seed: int = 20260529,
    feedback_examples: list[TrainingExample] | None = None,
    feedback_repeat: int = 6,
) -> dict:
    synthetic_training_examples = generate_synthetic_examples(examples, seed) if examples > 0 else []
    raw_feedback_examples = feedback_examples or []
    weighted_feedback_examples = repeat_examples(raw_feedback_examples, feedback_repeat)
    all_examples = synthetic_training_examples + weighted_feedback_examples
    if len(all_examples) < 2:
        raise ValueError("At least two training examples are required.")

    rng = random.Random(seed)
    rng.shuffle(all_examples)
    split_index = int(len(all_examples) * 0.8)
    split_index = min(max(1, split_index), len(all_examples) - 1)
    train_examples = all_examples[:split_index]
    validation_examples = all_examples[split_index:]
    weights = train_weights(train_examples, epochs, learning_rate, l2, seed)
    if raw_feedback_examples and synthetic_training_examples:
        source = "mixed_feedback_synthetic_prior"
    elif raw_feedback_examples:
        source = "canonical_feedback"
    else:
        source = "synthetic_local_training"
    return build_artifact(
        weights,
        train_examples,
        validation_examples,
        seed,
        source,
        len(synthetic_training_examples),
        len(raw_feedback_examples),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Train local WearHouse recommendation preference weights.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--examples", type=int, default=1600)
    parser.add_argument("--epochs", type=int, default=220)
    parser.add_argument("--learning-rate", type=float, default=0.045)
    parser.add_argument("--l2", type=float, default=0.0008)
    parser.add_argument("--seed", type=int, default=20260529)
    parser.add_argument("--feedback-data", type=Path)
    parser.add_argument("--database-url")
    parser.add_argument("--feedback-repeat", type=int, default=6)
    parser.add_argument("--no-synthetic-prior", action="store_true")
    args = parser.parse_args()

    feedback_examples: list[TrainingExample] = []
    if args.feedback_data is not None:
        feedback_examples.extend(load_feedback_examples_from_export(args.feedback_data))
    if args.database_url:
        feedback_examples.extend(load_feedback_examples_from_database(args.database_url))

    artifact = train_artifact(
        examples=0 if args.no_synthetic_prior else args.examples,
        epochs=args.epochs,
        learning_rate=args.learning_rate,
        l2=args.l2,
        seed=args.seed,
        feedback_examples=feedback_examples,
        feedback_repeat=args.feedback_repeat,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {args.output}")
    print(json.dumps(artifact["training_summary"]["validation"], sort_keys=True))


if __name__ == "__main__":
    main()
