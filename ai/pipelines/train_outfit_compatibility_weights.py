from __future__ import annotations

import argparse
import json
import math
import random
import tarfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable


DEFAULT_OUTPUT_PATH = (
    Path(__file__).resolve().parents[1] / "artifacts" / "recommendation_outfit_compatibility_weights.json"
)
DEFAULT_LOCAL_DATA_DIR = Path(__file__).resolve().parents[1] / ".local_data"
DEFAULT_STYLE_PRIOR_STRENGTH = 1.0
POLYVORE_ARCHIVE_URL = "https://github.com/xthan/polyvore-dataset/raw/master/polyvore.tar.gz"
POLYVORE_CATEGORY_URL = "https://raw.githubusercontent.com/xthan/polyvore-dataset/master/category_id.txt"

CATEGORIES = (
    "top",
    "bottom",
    "outerwear",
    "dress",
    "shoes",
    "boots",
    "bag",
    "accessory",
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

COLOR_ALIASES = {
    "white": ("white",),
    "ivory": ("ivory", "cream", "ecru", "off white", "off-white"),
    "gray": ("gray", "grey"),
    "charcoal": ("charcoal",),
    "black": ("black",),
    "light_pink": ("light pink", "pale pink"),
    "pink": ("pink",),
    "rose": ("rose", "dusty rose"),
    "mauve": ("mauve",),
    "peach": ("peach",),
    "coral": ("coral",),
    "light_blue": ("light blue", "sky blue", "pale blue"),
    "navy": ("navy",),
    "blue": ("blue", "denim"),
    "brown": ("brown", "chocolate"),
    "beige": ("beige", "camel", "tan", "nude"),
    "mint": ("mint",),
    "green": ("green",),
    "khaki": ("khaki", "olive"),
    "red": ("red",),
    "burgundy": ("burgundy", "wine", "maroon"),
    "purple": ("purple", "lavender", "lilac"),
    "yellow": ("yellow",),
    "orange": ("orange", "coral"),
    "silver": ("silver",),
    "gold": ("gold",),
    "multicolor": ("multi", "multicolor", "floral", "print", "printed"),
}

STYLE_KEYWORDS = {
    "casual": ("casual", "daily", "everyday", "weekend", "basic"),
    "minimal": ("minimal", "simple", "solid", "clean", "plain"),
    "formal": ("formal", "gown", "cocktail", "evening", "ceremony"),
    "business": ("business", "office", "work", "blazer", "suit", "shirt"),
    "classic": ("classic", "luxe", "elegant", "chic", "trench"),
    "street": ("street", "graphic", "oversized", "hoodie", "sneaker"),
    "sporty": ("sport", "sporty", "active", "gym", "sweatshirt", "sweatpants"),
    "outdoor": ("outdoor", "hiking", "parka", "rain", "travel", "backpack"),
    "vintage": ("vintage", "retro", "boho", "suede"),
    "date": ("date", "romantic", "lace", "dinner"),
}

SKIP_CATEGORY_KEYWORDS = (
    "beauty",
    "lipstick",
    "makeup",
    "nail",
    "fragrance",
    "perfume",
    "eyeshadow",
    "mascara",
    "tech",
    "phone",
    "tablet",
    "ipad",
    "background",
    "text",
    "decor",
)

CATEGORY_KEYWORDS = (
    ("dress", ("dress", "gown")),
    ("outerwear", ("outerwear", "coat", "jacket", "blazer", "cardigan", "vest", "parka", "trench")),
    ("boots", ("boot", "bootie")),
    ("shoes", ("shoe", "sneaker", "sandal", "pump", "flat", "loafer", "heel")),
    ("bottom", ("jean", "pant", "trouser", "short", "skirt", "legging")),
    ("top", ("top", "shirt", "blouse", "sweater", "sweatshirt", "hoodie", "tee", "t-shirt", "tank", "tunic")),
    ("bag", ("bag", "backpack", "tote", "clutch", "purse", "handbag", "luggage", "wallet")),
    ("accessory", ("earring", "necklace", "ring", "bracelet", "watch", "hat", "scarf", "sunglasses", "belt")),
)

OCCASION_ALIASES = {
    "work": "work",
    "meeting": "work",
    "office": "work",
    "school": "school",
    "class": "school",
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


@dataclass(frozen=True)
class OutfitItem:
    category: str
    color: str
    season: str
    style_tags: tuple[str, ...]


@dataclass(frozen=True)
class RecommendationContext:
    occasion: str | None = None
    weather_condition: str | None = None
    temperature_celsius: float | None = None
    preferred_style: str | None = None


@dataclass(frozen=True)
class TrainingExample:
    items: tuple[OutfitItem, ...]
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
    if not normalized:
        return "unknown"
    return "accent"


def infer_color(text: str) -> str:
    normalized = normalize(text).replace("-", " ")
    for color, aliases in COLOR_ALIASES.items():
        if any(f" {alias} " in f" {normalized} " for alias in aliases):
            return color
    return ""


def infer_season(text: str) -> str:
    normalized = normalize(text)
    if any(keyword in normalized for keyword in ("winter", "cold", "snow", "parka", "coat")):
        return "winter"
    if any(keyword in normalized for keyword in ("summer", "swim", "beach", "sandal")):
        return "summer"
    if "spring" in normalized:
        return "spring"
    if "fall" in normalized or "autumn" in normalized:
        return "fall"
    return "all_season"


def infer_style_tags(text: str) -> tuple[str, ...]:
    normalized = normalize(text)
    tags = [
        tag
        for tag, keywords in STYLE_KEYWORDS.items()
        if any(keyword in normalized for keyword in keywords)
    ]
    return tuple(sorted(set(tags)))


def canonical_category(category_name: str, item_name: str) -> str | None:
    text = f"{category_name} {item_name}".lower()
    if any(keyword in text for keyword in SKIP_CATEGORY_KEYWORDS):
        return None
    for category, keywords in CATEGORY_KEYWORDS:
        if any(keyword in text for keyword in keywords):
            return category
    return None


def load_category_names(dataset_dir: Path) -> dict[int, str]:
    category_path = dataset_dir / "category_id.txt"
    if not category_path.exists():
        return {}

    names: dict[int, str] = {}
    for line in category_path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        category_id, _, name = line.partition(" ")
        if category_id.isdigit() and name:
            names[int(category_id)] = name.strip()
    return names


def select_v1_items(items: list[OutfitItem]) -> tuple[OutfitItem, ...]:
    selected: list[OutfitItem] = []
    for category in ("dress", "top", "bottom", "outerwear", "shoes", "bag", "accessory"):
        for item in items:
            if item.category == category and item not in selected:
                selected.append(item)
                break
        if len(selected) == 4:
            break
    return tuple(selected)


def load_polyvore_item_lookup(dataset_dir: Path) -> tuple[dict[str, OutfitItem], dict[str, int]]:
    category_names = load_category_names(dataset_dir)
    item_lookup: dict[str, OutfitItem] = {}
    stats = {
        "raw_items": 0,
        "mapped_items": 0,
        "skipped_items": 0,
    }

    for file_name in ("train_no_dup.json", "valid_no_dup.json", "test_no_dup.json"):
        path = dataset_dir / file_name
        if not path.exists():
            continue
        outfits = json.loads(path.read_text(encoding="utf-8"))
        for outfit in outfits:
            outfit_text = " ".join(filter(None, (outfit.get("name"), outfit.get("desc"))))
            outfit_tags = set(infer_style_tags(outfit_text))
            outfit_season = infer_season(outfit_text)
            set_id = str(outfit.get("set_id", ""))
            for raw_item in outfit.get("items", []):
                stats["raw_items"] += 1
                item_name = raw_item.get("name") or ""
                category_id = raw_item.get("categoryid")
                category_name = category_names.get(category_id, "")
                category = canonical_category(category_name, item_name)
                if category is None:
                    stats["skipped_items"] += 1
                    continue

                item_text = f"{category_name} {item_name}"
                item_tags = tuple(sorted(set(infer_style_tags(item_text)) | outfit_tags))
                item = OutfitItem(
                    category=category,
                    color=infer_color(item_text),
                    season=infer_season(item_text) if infer_season(item_text) != "all_season" else outfit_season,
                    style_tags=item_tags,
                )
                item_ref = f"{set_id}_{raw_item.get('index')}"
                item_lookup[item_ref] = item
                stats["mapped_items"] += 1
    return item_lookup, stats


def load_polyvore_examples(dataset_dir: Path, max_examples: int | None = None) -> tuple[list[TrainingExample], dict[str, int]]:
    item_lookup, stats = load_polyvore_item_lookup(dataset_dir)
    examples: list[TrainingExample] = []
    skipped_lines = 0
    compatibility_path = dataset_dir / "fashion_compatibility_prediction.txt"
    if not compatibility_path.exists():
        raise FileNotFoundError(f"Missing Polyvore compatibility file: {compatibility_path}")

    for line in compatibility_path.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) < 3:
            skipped_lines += 1
            continue

        label = float(parts[0])
        raw_items = [item_lookup[item_ref] for item_ref in parts[1:] if item_ref in item_lookup]
        items = select_v1_items(raw_items)
        if len(items) < 2:
            skipped_lines += 1
            continue

        examples.append(TrainingExample(items, RecommendationContext(), label))
        if max_examples is not None and len(examples) >= max_examples:
            break

    stats["compatibility_lines"] = sum(1 for _ in compatibility_path.read_text(encoding="utf-8").splitlines())
    stats["training_examples"] = len(examples)
    stats["skipped_compatibility_lines"] = skipped_lines
    return examples, stats


def category_counts(items: Iterable[OutfitItem]) -> dict[str, int]:
    counts = {category: 0 for category in CATEGORIES}
    for item in items:
        counts[item.category] = counts.get(item.category, 0) + 1
    return counts


def skeleton_name(items: tuple[OutfitItem, ...]) -> str:
    counts = category_counts(items)
    top_bottom = counts["top"] == 1 and counts["bottom"] == 1 and counts["dress"] == 0
    dress = counts["dress"] == 1 and counts["top"] == 0 and counts["bottom"] == 0
    duplicate_core = (
        counts["top"] > 1
        or counts["bottom"] > 1
        or counts["dress"] > 1
        or counts["outerwear"] > 1
        or counts["shoes"] + counts["boots"] > 1
    )
    support_only = counts["top"] + counts["bottom"] + counts["dress"] == 0
    if duplicate_core:
        return "duplicate_core"
    if support_only:
        return "support_only"
    if top_bottom:
        return "top_bottom"
    if dress:
        return "dress"
    return "mixed_core"


def put(features: dict[str, float], name: str, value: float = 1.0) -> None:
    features[name] = features.get(name, 0.0) + value


def extract_features(items: tuple[OutfitItem, ...], context: RecommendationContext) -> dict[str, float]:
    features: dict[str, float] = {"bias": 1.0}
    counts = category_counts(items)
    categories = [item.category for item in items if item.category]
    colors = [normalize(item.color) for item in items if normalize(item.color)]
    color_groups = [color_group(color) for color in colors]
    all_tags: list[str] = [
        normalize(tag)
        for item in items
        for tag in item.style_tags
        if normalize(tag)
    ]
    tag_counts = {tag: all_tags.count(tag) for tag in set(all_tags)}
    occasion = normalize_occasion(context.occasion)
    preferred_style = normalize(context.preferred_style)
    temp_bucket = temperature_bucket(context.temperature_celsius)
    weather = weather_bucket(context.weather_condition)

    put(features, f"item_count:{min(len(items), 4)}")
    put(features, f"skeleton:{skeleton_name(items)}")

    for category, count in counts.items():
        if count:
            put(features, f"has:{category}")
            put(features, f"category_count:{category}:{min(count, 2)}")

    sorted_categories = sorted(categories)
    for index, first in enumerate(sorted_categories):
        for second in sorted_categories[index + 1:]:
            put(features, f"category_pair:{first}+{second}")

    unique_colors = set(colors)
    if unique_colors:
        put(features, f"color_count:{min(len(unique_colors), 3)}")
    for group in color_groups:
        put(features, f"color_group:{group}")
    for index, first in enumerate(sorted(color_groups)):
        for second in sorted(color_groups)[index + 1:]:
            put(features, f"color_group_pair:{first}+{second}")

    for tag, count in tag_counts.items():
        put(features, f"tag_any:{tag}")
        if preferred_style and tag == preferred_style:
            put(features, f"preferred_style:{preferred_style}|tag_any:{tag}")
        if count >= 2:
            put(features, f"tag_shared:{tag}")
            if occasion:
                put(features, f"occasion:{occasion}|tag_shared:{tag}")
            if preferred_style:
                put(features, f"preferred_style:{preferred_style}|tag_shared:{tag}")

    for item in items:
        for tag in item.style_tags:
            normalized_tag = normalize(tag)
            if normalized_tag:
                put(features, f"category_tag:{item.category}|{normalized_tag}")

    for category, count in counts.items():
        if count:
            put(features, f"temp:{temp_bucket}|has:{category}")
            put(features, f"weather:{weather}|has:{category}")

    return features


def apply_style_prior_overlay(weights: dict[str, float], strength: float) -> dict[str, float]:
    if strength <= 0.0:
        return weights

    overlayed = dict(weights)
    for tag in STYLE_TAGS:
        tag_any_name = f"preferred_style:{tag}|tag_any:{tag}"
        tag_shared_name = f"preferred_style:{tag}|tag_shared:{tag}"
        overlayed[tag_any_name] = round(overlayed.get(tag_any_name, 0.0) + 0.6 * strength, 6)
        overlayed[tag_shared_name] = round(overlayed.get(tag_shared_name, 0.0) + 1.2 * strength, 6)
    return dict(sorted(overlayed.items()))


def synthetic_examples() -> list[TrainingExample]:
    context = RecommendationContext("work", "clear", 16.0, "minimal")
    return [
        TrainingExample((
            OutfitItem("top", "white", "all_season", ("minimal", "business")),
            OutfitItem("bottom", "black", "all_season", ("minimal", "business")),
            OutfitItem("shoes", "black", "all_season", ("classic",)),
        ), context, 1.0),
        TrainingExample((
            OutfitItem("dress", "navy", "all_season", ("classic", "date")),
            OutfitItem("shoes", "black", "all_season", ("classic",)),
        ), RecommendationContext("date", "clear", 22.0, None), 1.0),
        TrainingExample((
            OutfitItem("top", "orange", "summer", ("street",)),
            OutfitItem("top", "purple", "summer", ("sporty",)),
            OutfitItem("accessory", "yellow", "all_season", ("street",)),
        ), context, 0.0),
        TrainingExample((
            OutfitItem("shoes", "white", "summer", ("sporty",)),
            OutfitItem("bag", "green", "all_season", ("outdoor",)),
        ), RecommendationContext("casual", "rain", 29.0, None), 0.0),
    ]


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
    rows = [(extract_features(example.items, example.context), example.target) for example in examples]
    weights: dict[str, float] = {}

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
        probability = predict_probability(weights, extract_features(example.items, example.context))
        clipped = min(max(probability, 1e-6), 1.0 - 1e-6)
        loss += -(example.target * math.log(clipped) + (1.0 - example.target) * math.log(1.0 - clipped))
        predicted = 1.0 if probability >= 0.5 else 0.0
        correct += 1 if predicted == example.target else 0
        total += 1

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
    dataset_stats: dict[str, int],
    style_prior_strength: float,
) -> dict:
    return {
        "version": "recommendation_outfit_compatibility_weights_v1",
        "model_type": "logistic_regression_feature_weights",
        "source": source,
        "feature_schema": "wearhouse_outfit_compatibility_features_v1",
        "feature_weights": weights,
        "training_summary": {
            "seed": seed,
            "train_examples": len(train_examples),
            "validation_examples": len(validation_examples),
            "validation": evaluate(weights, validation_examples),
            "dataset_stats": dataset_stats,
            "style_prior_overlay": {
                "strength": style_prior_strength,
                "features": [
                    "preferred_style:{style}|tag_any:{style}",
                    "preferred_style:{style}|tag_shared:{style}",
                ],
            },
            "dataset_policy": (
                "external outfits are normalized to WearHouse v1 categories; raw dataset files remain local-only"
            ),
        },
    }


def train_artifact(
    examples: list[TrainingExample] | None = None,
    dataset_stats: dict[str, int] | None = None,
    source: str = "synthetic_local_training",
    epochs: int = 180,
    learning_rate: float = 0.035,
    l2: float = 0.0008,
    seed: int = 20260529,
    style_prior_strength: float = DEFAULT_STYLE_PRIOR_STRENGTH,
) -> dict:
    all_examples = list(examples if examples is not None else synthetic_examples())
    if len(all_examples) < 4:
        raise ValueError("At least four compatibility training examples are required.")

    rng = random.Random(seed)
    rng.shuffle(all_examples)
    split_index = max(1, int(len(all_examples) * 0.8))
    split_index = min(split_index, len(all_examples) - 1)
    train_examples = all_examples[:split_index]
    validation_examples = all_examples[split_index:]
    trained_weights = train_weights(train_examples, epochs, learning_rate, l2, seed)
    weights = apply_style_prior_overlay(trained_weights, style_prior_strength)
    return build_artifact(
        weights,
        train_examples,
        validation_examples,
        seed,
        source,
        dataset_stats or {},
        style_prior_strength,
    )


def ensure_polyvore_dataset(local_data_dir: Path) -> Path:
    dataset_dir = local_data_dir / "polyvore"
    archive_path = local_data_dir / "polyvore.tar.gz"
    dataset_dir.mkdir(parents=True, exist_ok=True)
    if not archive_path.exists():
        local_data_dir.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(POLYVORE_ARCHIVE_URL, archive_path)
    with tarfile.open(archive_path, "r:gz") as archive:
        dataset_root = dataset_dir.resolve()
        for member in archive.getmembers():
            target = (dataset_dir / member.name).resolve()
            try:
                target.relative_to(dataset_root)
            except ValueError as exception:
                raise ValueError(f"Unsafe archive member path: {member.name}") from exception
        archive.extractall(dataset_dir)

    category_path = dataset_dir / "category_id.txt"
    if not category_path.exists():
        urllib.request.urlretrieve(POLYVORE_CATEGORY_URL, category_path)
    return dataset_dir


def main() -> None:
    parser = argparse.ArgumentParser(description="Train local WearHouse outfit compatibility weights.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--polyvore-dir", type=Path)
    parser.add_argument("--download-polyvore", action="store_true")
    parser.add_argument("--max-examples", type=int)
    parser.add_argument("--epochs", type=int, default=180)
    parser.add_argument("--learning-rate", type=float, default=0.035)
    parser.add_argument("--l2", type=float, default=0.0008)
    parser.add_argument("--seed", type=int, default=20260529)
    parser.add_argument("--style-prior-strength", type=float, default=DEFAULT_STYLE_PRIOR_STRENGTH)
    args = parser.parse_args()

    dataset_dir = args.polyvore_dir
    if args.download_polyvore:
        dataset_dir = ensure_polyvore_dataset(DEFAULT_LOCAL_DATA_DIR)

    if dataset_dir is not None:
        examples, dataset_stats = load_polyvore_examples(dataset_dir, args.max_examples)
        source = "polyvore_outfit_compatibility_local_training"
    else:
        examples = synthetic_examples()
        dataset_stats = {"training_examples": len(examples)}
        source = "synthetic_local_training"

    artifact = train_artifact(
        examples=examples,
        dataset_stats=dataset_stats,
        source=source,
        epochs=args.epochs,
        learning_rate=args.learning_rate,
        l2=args.l2,
        seed=args.seed,
        style_prior_strength=args.style_prior_strength,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {args.output}")
    print(json.dumps(artifact["training_summary"]["validation"], sort_keys=True))


if __name__ == "__main__":
    main()
