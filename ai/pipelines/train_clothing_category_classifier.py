from __future__ import annotations

import argparse
import json
import os
import random
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

import numpy as np
from PIL import Image, ImageEnhance, ImageOps

from ai.inference.clothing_category_classifier import (
    CANONICAL_CATEGORIES,
    CATEGORY_CLASSIFIER_FEATURE_SCHEMA,
    CATEGORY_CLASSIFIER_VERSION,
    DEFAULT_CATEGORY_CLASSIFIER_PATH,
)


DEFAULT_DATASET_NAME = "ashraq/fashion-product-images-small"
DEFAULT_LOCAL_DATA_DIR = Path(__file__).resolve().parents[1] / ".local_data"
DEFAULT_EMBEDDING_CACHE_PATH = DEFAULT_LOCAL_DATA_DIR / "clothing_category_classifier_embeddings.npz"
DATASET_LICENSE = "CC0-1.0"
DATASET_SOURCE_URL = "https://huggingface.co/datasets/ashraq/fashion-product-images-small"

TOP_ARTICLE_TYPES = {
    "Shirts",
    "Tshirts",
    "Tops",
    "Kurtas",
    "Tunics",
    "Sweatshirts",
    "Sweaters",
    "Rompers",
}
BOTTOM_ARTICLE_TYPES = {
    "Jeans",
    "Trousers",
    "Track Pants",
    "Shorts",
    "Skirts",
    "Leggings",
    "Capris",
    "Jeggings",
}
OUTERWEAR_ARTICLE_TYPES = {
    "Jackets",
    "Blazers",
    "Waistcoat",
    "Coats",
    "Shrug",
}
DRESS_ARTICLE_TYPES = {
    "Dresses",
    "Jumpsuit",
}
SHOE_ARTICLE_TYPES = {
    "Casual Shoes",
    "Sports Shoes",
    "Formal Shoes",
    "Heels",
    "Flats",
    "Sandals",
    "Flip Flops",
}
BOOT_ARTICLE_TYPES = {"Boots"}
BAG_ARTICLE_TYPES = {
    "Handbags",
    "Backpacks",
    "Clutches",
    "Duffel Bag",
    "Laptop Bag",
    "Messenger Bag",
    "Wallets",
}
ACCESSORY_ARTICLE_TYPES = {
    "Watches",
    "Sunglasses",
    "Belts",
    "Caps",
    "Hats",
    "Scarves",
    "Jewellery",
    "Earrings",
    "Necklace and Chains",
    "Bracelet",
    "Ring",
    "Pendant",
    "Mufflers",
    "Ties",
    "Gloves",
}
UNSAFE_ARTICLE_TYPES = {
    "Socks",
    "Stockings",
    "Booties",
}


@dataclass(frozen=True)
class FashionProductSample:
    item_id: int
    label: str
    article_type: str
    product_display_name: str
    augmentation_index: int = 0
    source: str = DEFAULT_DATASET_NAME


@dataclass(frozen=True)
class TrainingArrays:
    embeddings: np.ndarray
    labels: np.ndarray
    splits: np.ndarray
    samples: tuple[FashionProductSample, ...]


def normalize_text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def canonical_category_from_fashion_product(row: dict[str, Any]) -> str | None:
    article_type = normalize_text(row.get("articleType"))
    sub_category = normalize_text(row.get("subCategory"))
    master_category = normalize_text(row.get("masterCategory"))
    name = normalize_text(row.get("productDisplayName")).lower()
    has_boot_name = " boot" in f" {name}" or "boots" in name

    if article_type in UNSAFE_ARTICLE_TYPES:
        return None
    if article_type in BOOT_ARTICLE_TYPES:
        return "boots"
    if article_type in BAG_ARTICLE_TYPES or sub_category in {"Bags", "Wallets"}:
        return "bag"
    if article_type in OUTERWEAR_ARTICLE_TYPES:
        return "outerwear"
    if article_type in DRESS_ARTICLE_TYPES:
        return "dress"
    if article_type in BOTTOM_ARTICLE_TYPES or sub_category == "Bottomwear":
        return "bottom"
    if article_type in SHOE_ARTICLE_TYPES or sub_category in {"Shoes", "Sandal", "Flip Flops"}:
        if has_boot_name and article_type not in {"Sandals", "Flip Flops"}:
            return "boots"
        return "shoes"
    if article_type in TOP_ARTICLE_TYPES or sub_category == "Topwear":
        return "top"
    if article_type in ACCESSORY_ARTICLE_TYPES or master_category == "Accessories":
        return "accessory"
    return None


def resolve_training_device(requested: str | None) -> str:
    normalized = (requested or "cpu").strip().lower()
    if normalized in {"cuda", "gpu"}:
        return "cuda"
    if normalized == "auto":
        return "auto"
    return "cpu"


def load_manifest_excluded_ids(path: Path | None) -> set[int]:
    if path is None:
        return set()
    payload = json.loads(path.read_text(encoding="utf-8"))
    items = payload.get("items", payload if isinstance(payload, list) else [])
    return {
        int(item["hf_id"])
        for item in items
        if isinstance(item, dict) and item.get("hf_id") is not None
    }


def collect_balanced_stream_samples(
    dataset_name: str,
    train_per_category: int,
    validation_per_category: int,
    max_scan_rows: int,
    excluded_ids: set[int] | None = None,
    allow_augmentation: bool = False,
) -> tuple[list[tuple[FashionProductSample, Any, str]], dict[str, Any]]:
    try:
        from datasets import load_dataset
    except ImportError as exception:
        raise RuntimeError("Dataset collection requires the datasets package.") from exception

    required_per_category = train_per_category + validation_per_category
    selected: dict[str, list[tuple[FashionProductSample, Any]]] = defaultdict(list)
    skipped = Counter()
    scanned_rows = 0
    excluded_ids = excluded_ids or set()

    for row in load_dataset(dataset_name, split="train", streaming=True):
        scanned_rows += 1
        if scanned_rows > max_scan_rows:
            break

        item_id = int(row["id"])
        if item_id in excluded_ids:
            skipped["excluded_manifest_id"] += 1
            continue

        label = canonical_category_from_fashion_product(row)
        if label not in CANONICAL_CATEGORIES:
            skipped["unmapped"] += 1
            continue
        if len(selected[label]) >= required_per_category:
            skipped["category_full"] += 1
            if all(len(selected[category]) >= required_per_category for category in CANONICAL_CATEGORIES):
                break
            continue

        sample = FashionProductSample(
            item_id,
            label,
            normalize_text(row.get("articleType")),
            normalize_text(row.get("productDisplayName")),
        )
        selected[label].append((sample, row["image"].convert("RGB")))

    missing = {
        category: required_per_category - len(selected[category])
        for category in CANONICAL_CATEGORIES
        if len(selected[category]) < required_per_category
    }
    if missing and not allow_augmentation:
        raise ValueError(f"Not enough mapped samples for categories: {missing}")
    if missing and any(len(selected[category]) == 0 for category in missing):
        empty_categories = {category: count for category, count in missing.items() if len(selected[category]) == 0}
        raise ValueError(f"Cannot augment categories with no mapped samples: {empty_categories}")

    flattened: list[tuple[FashionProductSample, Any, str]] = []
    augmented_counts: dict[str, int] = {}
    for category in CANONICAL_CATEGORIES:
        category_rows = selected[category]
        if len(category_rows) >= required_per_category:
            flattened.extend((sample, image, "train") for sample, image in category_rows[:train_per_category])
            flattened.extend(
                (sample, image, "validation")
                for sample, image in category_rows[train_per_category:required_per_category]
            )
            augmented_counts[category] = 0
            continue

        train_source_count = max(1, int(round(len(category_rows) * train_per_category / required_per_category)))
        train_source_count = min(len(category_rows) - 1, train_source_count) if len(category_rows) > 1 else 1
        train_sources = category_rows[:train_source_count]
        validation_sources = category_rows[train_source_count:] or category_rows[:1]

        train_rows = expand_with_augmentations(train_sources, train_per_category)
        validation_rows = expand_with_augmentations(validation_sources, validation_per_category)
        flattened.extend((sample, image, "train") for sample, image in train_rows)
        flattened.extend((sample, image, "validation") for sample, image in validation_rows)
        augmented_counts[category] = len(train_rows) + len(validation_rows) - len(category_rows)

    stats = {
        "dataset_name": dataset_name,
        "dataset_source_url": DATASET_SOURCE_URL,
        "dataset_license": DATASET_LICENSE,
        "scanned_rows": scanned_rows,
        "selected_counts": {category: len(selected[category]) for category in CANONICAL_CATEGORIES},
        "effective_counts": {category: required_per_category for category in CANONICAL_CATEGORIES},
        "augmented_counts": augmented_counts,
        "skipped": dict(skipped),
        "excluded_manifest_ids": len(excluded_ids),
    }
    return flattened, stats


def expand_with_augmentations(
    rows: list[tuple[FashionProductSample, Image.Image]],
    target_count: int,
) -> list[tuple[FashionProductSample, Image.Image]]:
    expanded: list[tuple[FashionProductSample, Image.Image]] = []
    for index in range(target_count):
        sample, image = rows[index % len(rows)]
        cycle = index // len(rows)
        expanded.append((
            FashionProductSample(
                sample.item_id,
                sample.label,
                sample.article_type,
                sample.product_display_name,
                cycle,
            ),
            augment_image(image, cycle),
        ))
    return expanded


def augment_image(image: Image.Image, index: int) -> Image.Image:
    if index == 0:
        return image.convert("RGB")

    augmented = image.convert("RGB")
    if index % 2 == 1:
        augmented = ImageOps.mirror(augmented)
    if index % 3 == 1:
        augmented = ImageEnhance.Brightness(augmented).enhance(1.08)
    elif index % 3 == 2:
        augmented = ImageEnhance.Brightness(augmented).enhance(0.92)
    if index % 5 in {2, 4}:
        augmented = ImageEnhance.Contrast(augmented).enhance(1.10)
    if index % 7 == 3:
        width, height = augmented.size
        inset_x = max(1, int(width * 0.035))
        inset_y = max(1, int(height * 0.035))
        augmented = augmented.crop((inset_x, inset_y, width - inset_x, height - inset_y)).resize((width, height))
    if index % 11 == 5:
        augmented = augmented.rotate(2.0, expand=False, fillcolor=(255, 255, 255))
    elif index % 11 == 6:
        augmented = augmented.rotate(-2.0, expand=False, fillcolor=(255, 255, 255))
    return augmented


def build_embeddings(
    rows: list[tuple[FashionProductSample, Any, str]],
) -> TrainingArrays:
    from ai.inference.fashion_siglip_tagger import FashionSiglipTagger
    from ai.inference.representative_cropper import ClassicalRepresentativeCropper

    cropper = ClassicalRepresentativeCropper()
    tagger = FashionSiglipTagger()
    label_lookup = {category: index for index, category in enumerate(CANONICAL_CATEGORIES)}

    embeddings: list[np.ndarray] = []
    labels: list[int] = []
    splits: list[str] = []
    samples: list[FashionProductSample] = []

    for sample, image, split in rows:
        crop, _ = cropper.crop(image, category_hint=None)
        embeddings.append(tagger.image_embedding(crop.convert("RGB")))
        labels.append(label_lookup[sample.label])
        splits.append(split)
        samples.append(sample)

    return TrainingArrays(
        np.asarray(embeddings, dtype=np.float32),
        np.asarray(labels, dtype=np.int64),
        np.asarray(splits),
        tuple(samples),
    )


def build_manifest_embeddings(
    manifest_path: Path,
    split: str,
    max_per_category: int | None = None,
    tagger: Any | None = None,
) -> tuple[TrainingArrays, dict[str, Any]]:
    if tagger is None:
        from ai.inference.fashion_siglip_tagger import FashionSiglipTagger

        tagger = FashionSiglipTagger()

    payload = json.loads(manifest_path.read_text(encoding="utf-8"))
    items = payload.get("items", payload if isinstance(payload, list) else [])
    label_lookup = {category: index for index, category in enumerate(CANONICAL_CATEGORIES)}
    counts: Counter[str] = Counter()
    skipped: Counter[str] = Counter()
    embeddings: list[np.ndarray] = []
    labels: list[int] = []
    splits: list[str] = []
    samples: list[FashionProductSample] = []

    for row_index, item in enumerate(items):
        if not isinstance(item, dict):
            skipped["invalid_row"] += 1
            continue
        label = str(item.get("expected_category") or "")
        if label not in label_lookup:
            skipped["unmapped_category"] += 1
            continue
        if max_per_category is not None and counts[label] >= max_per_category:
            skipped["category_full"] += 1
            continue
        image_path = Path(str(item.get("file") or ""))
        if not image_path.exists():
            skipped["missing_file"] += 1
            continue

        image = Image.open(image_path).convert("RGB")
        embeddings.append(tagger.image_embedding(image))
        labels.append(label_lookup[label])
        splits.append(split)
        source_annotation_id = item.get("source_annotation_id", row_index)
        samples.append(FashionProductSample(
            int(source_annotation_id),
            label,
            str(item.get("source_category") or label),
            str(item.get("filename") or image_path.name),
            source=str(item.get("source") or "manifest"),
        ))
        counts[label] += 1

    if not embeddings:
        raise ValueError(f"No valid manifest samples were loaded from {manifest_path}.")

    arrays = TrainingArrays(
        np.asarray(embeddings, dtype=np.float32),
        np.asarray(labels, dtype=np.int64),
        np.asarray(splits),
        tuple(samples),
    )
    stats = {
        "manifest": str(manifest_path),
        "split": split,
        "source": payload.get("source") if isinstance(payload, dict) else None,
        "source_license": payload.get("source_license") if isinstance(payload, dict) else None,
        "category_mapping": "External labels are normalized to WearHouse Recognition Core v1 categories.",
        "counts": dict(sorted(counts.items())),
        "skipped": dict(sorted(skipped.items())),
    }
    return arrays, stats


def merge_training_arrays(parts: list[TrainingArrays]) -> TrainingArrays:
    non_empty = [part for part in parts if len(part.labels) > 0]
    if not non_empty:
        raise ValueError("At least one non-empty training array set is required.")
    embedding_dimensions = {part.embeddings.shape[1] for part in non_empty}
    if len(embedding_dimensions) != 1:
        raise ValueError("All training arrays must use the same embedding dimension.")
    return TrainingArrays(
        np.concatenate([part.embeddings for part in non_empty], axis=0),
        np.concatenate([part.labels for part in non_empty], axis=0),
        np.concatenate([part.splits for part in non_empty], axis=0),
        tuple(sample for part in non_empty for sample in part.samples),
    )


def save_training_arrays(path: Path, arrays: TrainingArrays, stats: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        path,
        embeddings=arrays.embeddings,
        labels=arrays.labels,
        splits=arrays.splits,
        categories=np.asarray(CANONICAL_CATEGORIES),
        sample_ids=np.asarray([sample.item_id for sample in arrays.samples], dtype=np.int64),
        sample_labels=np.asarray([sample.label for sample in arrays.samples]),
        sample_article_types=np.asarray([sample.article_type for sample in arrays.samples]),
        sample_names=np.asarray([sample.product_display_name for sample in arrays.samples]),
        sample_sources=np.asarray([sample.source for sample in arrays.samples]),
        stats=json.dumps(stats, ensure_ascii=False, sort_keys=True),
    )


def load_training_arrays(path: Path) -> tuple[TrainingArrays, dict[str, Any]]:
    payload = np.load(path, allow_pickle=False)
    sample_sources = payload["sample_sources"] if "sample_sources" in payload.files else np.asarray([DEFAULT_DATASET_NAME] * len(payload["sample_ids"]))
    samples = tuple(
        FashionProductSample(int(item_id), str(label), str(article_type), str(name), source=str(source))
        for item_id, label, article_type, name, source in zip(
            payload["sample_ids"],
            payload["sample_labels"],
            payload["sample_article_types"],
            payload["sample_names"],
            sample_sources,
            strict=True,
        )
    )
    stats = json.loads(str(payload["stats"]))
    return (
        TrainingArrays(
            np.asarray(payload["embeddings"], dtype=np.float32),
            np.asarray(payload["labels"], dtype=np.int64),
            np.asarray(payload["splits"]),
            samples,
        ),
        stats,
    )


def train_linear_probe(
    arrays: TrainingArrays,
    epochs: int,
    learning_rate: float,
    weight_decay: float,
    seed: int,
) -> tuple[np.ndarray, np.ndarray]:
    rng = random.Random(seed)
    init_rng = np.random.default_rng(seed)

    embeddings = np.asarray(arrays.embeddings, dtype=np.float32)
    norms = np.clip(np.linalg.norm(embeddings, ord=2, axis=1, keepdims=True), 1e-12, None)
    x = (embeddings / norms).astype(np.float32)
    y = np.asarray(arrays.labels, dtype=np.int64)
    train_indexes = [index for index, split in enumerate(arrays.splits) if str(split) == "train"]
    if len(train_indexes) < len(CANONICAL_CATEGORIES):
        raise ValueError("At least one train sample per category is required.")

    category_count = len(CANONICAL_CATEGORIES)
    weights = init_rng.normal(0.0, 0.01, size=(category_count, x.shape[1])).astype(np.float32)
    bias = np.zeros(category_count, dtype=np.float32)

    class_counts = Counter(int(label) for label in y[train_indexes].tolist())
    missing_categories = [
        CANONICAL_CATEGORIES[index]
        for index in range(category_count)
        if class_counts.get(index, 0) == 0
    ]
    if missing_categories:
        raise ValueError(f"At least one train sample per category is required: {', '.join(missing_categories)}")

    class_weights = np.asarray(
        [1.0 / max(1, class_counts.get(index, 0)) for index in range(category_count)],
        dtype=np.float32,
    )
    class_weights = class_weights / np.clip(float(np.mean(class_weights)), 1e-12, None)

    for _ in range(epochs):
        shuffled = list(train_indexes)
        rng.shuffle(shuffled)
        batch_x = x[np.asarray(shuffled, dtype=np.int64)]
        batch_y = y[np.asarray(shuffled, dtype=np.int64)]

        logits = batch_x @ weights.T + bias
        logits = logits - np.max(logits, axis=1, keepdims=True)
        probabilities = np.exp(logits).astype(np.float32)
        probabilities = probabilities / np.clip(np.sum(probabilities, axis=1, keepdims=True), 1e-12, None)

        grad_logits = probabilities
        grad_logits[np.arange(len(batch_y)), batch_y] -= 1.0
        sample_weights = class_weights[batch_y].reshape(-1, 1)
        grad_logits = grad_logits * sample_weights / np.clip(float(np.sum(sample_weights)), 1e-12, None)

        grad_weights = grad_logits.T @ batch_x
        if weight_decay:
            grad_weights = grad_weights + (weight_decay * weights)
        grad_bias = np.sum(grad_logits, axis=0)

        weights = (weights - learning_rate * grad_weights).astype(np.float32)
        bias = (bias - learning_rate * grad_bias).astype(np.float32)

    return weights, bias


def predict_categories(embeddings: np.ndarray, weights: np.ndarray, bias: np.ndarray) -> np.ndarray:
    normalized = embeddings / np.clip(np.linalg.norm(embeddings, ord=2, axis=1, keepdims=True), 1e-12, None)
    logits = normalized @ weights.T + bias
    logits = logits - np.max(logits, axis=1, keepdims=True)
    probabilities = np.exp(logits)
    probabilities = probabilities / np.clip(np.sum(probabilities, axis=1, keepdims=True), 1e-12, None)
    return probabilities


def evaluate_arrays(arrays: TrainingArrays, weights: np.ndarray, bias: np.ndarray) -> dict[str, Any]:
    probabilities = predict_categories(arrays.embeddings, weights, bias)
    predictions = np.argmax(probabilities, axis=1)
    evaluation: dict[str, Any] = {}
    for split in ("train", "validation"):
        indexes = np.asarray([index for index, value in enumerate(arrays.splits) if str(value) == split], dtype=np.int64)
        if len(indexes) == 0:
            continue
        y_true = arrays.labels[indexes]
        y_pred = predictions[indexes]
        evaluation[split] = build_evaluation_summary(y_true, y_pred)
    return evaluation


def build_evaluation_summary(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, Any]:
    total = int(len(y_true))
    correct = int(np.sum(y_true == y_pred))
    by_category = {}
    for index, category in enumerate(CANONICAL_CATEGORIES):
        category_indexes = y_true == index
        count = int(np.sum(category_indexes))
        category_correct = int(np.sum(y_pred[category_indexes] == index))
        by_category[category] = {
            "correct": category_correct,
            "total": count,
            "accuracy": round(category_correct / count, 4) if count else 0.0,
        }
    confusion = Counter(
        f"{CANONICAL_CATEGORIES[int(actual)]}->{CANONICAL_CATEGORIES[int(predicted)]}"
        for actual, predicted in zip(y_true, y_pred, strict=True)
    )
    return {
        "correct": correct,
        "total": total,
        "accuracy": round(correct / total, 4) if total else 0.0,
        "by_category": by_category,
        "confusion": dict(sorted(confusion.items())),
    }


def load_actual_manifest_eval(path: Path, weights: np.ndarray, bias: np.ndarray) -> dict[str, Any]:
    from PIL import Image

    from ai.inference.fashion_siglip_tagger import FashionSiglipTagger

    payload = json.loads(path.read_text(encoding="utf-8"))
    items = payload.get("items", [])
    tagger = FashionSiglipTagger()
    embeddings = []
    labels = []
    records = []
    label_lookup = {category: index for index, category in enumerate(CANONICAL_CATEGORIES)}

    for item in items:
        expected = str(item.get("expected_category") or "")
        if expected not in label_lookup:
            continue
        image = Image.open(item["file"]).convert("RGB")
        embeddings.append(tagger.image_embedding(image))
        labels.append(label_lookup[expected])
        records.append(item)

    probabilities = predict_categories(np.asarray(embeddings, dtype=np.float32), weights, bias)
    predictions = np.argmax(probabilities, axis=1)
    summary = build_evaluation_summary(np.asarray(labels, dtype=np.int64), predictions)
    summary["errors"] = [
        {
            "filename": record.get("filename"),
            "expected": CANONICAL_CATEGORIES[int(expected)],
            "predicted": CANONICAL_CATEGORIES[int(predicted)],
            "confidence": round(float(np.max(probability)), 4),
            "product_display_name": record.get("product_display_name"),
        }
        for record, expected, predicted, probability in zip(records, labels, predictions, probabilities, strict=True)
        if int(expected) != int(predicted)
    ]
    return summary


def build_artifact(
    arrays: TrainingArrays,
    weights: np.ndarray,
    bias: np.ndarray,
    dataset_stats: dict[str, Any],
    seed: int,
    epochs: int,
    learning_rate: float,
    weight_decay: float,
    actual_manifest_eval: dict[str, Any] | None,
) -> dict[str, Any]:
    return {
        "version": CATEGORY_CLASSIFIER_VERSION,
        "model_type": "linear_probe_over_fashionsiglip_embedding",
        "feature_schema": CATEGORY_CLASSIFIER_FEATURE_SCHEMA,
        "categories": list(CANONICAL_CATEGORIES),
        "decision_threshold": 0.55,
        "decision_margin": 0.14,
        "weights": np.round(weights, 6).tolist(),
        "bias": np.round(bias, 6).tolist(),
        "training_summary": {
            "seed": seed,
            "epochs": epochs,
            "learning_rate": learning_rate,
            "weight_decay": weight_decay,
            "embedding_dimension": int(arrays.embeddings.shape[1]),
            "examples": int(len(arrays.labels)),
            "dataset": dataset_stats,
            "evaluation": evaluate_arrays(arrays, weights, bias),
            "actual_manifest_evaluation": actual_manifest_eval,
            "dataset_policy": (
                "External labels are normalized to WearHouse Recognition Core v1 categories; raw images stay local-only."
            ),
        },
    }


def train_artifact_from_arrays(
    arrays: TrainingArrays,
    dataset_stats: dict[str, Any] | None = None,
    epochs: int = 260,
    learning_rate: float = 0.04,
    weight_decay: float = 0.01,
    seed: int = 20260605,
    actual_manifest: Path | None = None,
) -> dict[str, Any]:
    weights, bias = train_linear_probe(arrays, epochs, learning_rate, weight_decay, seed)
    actual_manifest_eval = load_actual_manifest_eval(actual_manifest, weights, bias) if actual_manifest else None
    return build_artifact(
        arrays,
        weights,
        bias,
        dataset_stats or {},
        seed,
        epochs,
        learning_rate,
        weight_decay,
        actual_manifest_eval,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Train local WearHouse clothing category classifier.")
    parser.add_argument("--output", type=Path, default=DEFAULT_CATEGORY_CLASSIFIER_PATH)
    parser.add_argument("--embedding-cache", type=Path, default=DEFAULT_EMBEDDING_CACHE_PATH)
    parser.add_argument("--dataset-name", default=DEFAULT_DATASET_NAME)
    parser.add_argument("--train-per-category", type=int, default=240)
    parser.add_argument("--validation-per-category", type=int, default=60)
    parser.add_argument("--max-scan-rows", type=int, default=60000)
    parser.add_argument("--epochs", type=int, default=260)
    parser.add_argument("--learning-rate", type=float, default=0.04)
    parser.add_argument("--weight-decay", type=float, default=0.01)
    parser.add_argument("--seed", type=int, default=20260605)
    parser.add_argument("--exclude-manifest", type=Path)
    parser.add_argument("--actual-manifest", type=Path)
    parser.add_argument("--manifest-train", type=Path)
    parser.add_argument("--manifest-validation", type=Path)
    parser.add_argument("--manifest-train-per-category", type=int)
    parser.add_argument("--manifest-validation-per-category", type=int)
    parser.add_argument(
        "--device",
        choices=["cpu", "cuda", "gpu", "auto"],
        default="cpu",
        help="Embedding device for FashionSigLIP model loads. Defaults to cpu; cuda/auto are explicit local experiments.",
    )
    parser.add_argument(
        "--manifest-only",
        action="store_true",
        help="Train only from manifest crops; skips the default product-image dataset.",
    )
    parser.add_argument("--reuse-cache", action="store_true")
    parser.add_argument("--allow-augmentation", action="store_true")
    args = parser.parse_args()

    os.environ["WEARHOUSE_AI_DEVICE"] = resolve_training_device(args.device)

    if args.manifest_only:
        arrays = TrainingArrays(
            np.empty((0, 0), dtype=np.float32),
            np.empty((0,), dtype=np.int64),
            np.empty((0,), dtype="<U10"),
            (),
        )
        base_dataset_stats = {
            "dataset_name": "manifest_only",
            "counts": {},
            "total": 0,
            "policy": "Default product-image dataset skipped for person-worn manifest-only training.",
        }
    elif args.reuse_cache and args.embedding_cache.exists():
        arrays, base_dataset_stats = load_training_arrays(args.embedding_cache)
    else:
        rows, dataset_stats = collect_balanced_stream_samples(
            args.dataset_name,
            args.train_per_category,
            args.validation_per_category,
            args.max_scan_rows,
            load_manifest_excluded_ids(args.exclude_manifest),
            args.allow_augmentation,
        )
        arrays = build_embeddings(rows)
        base_dataset_stats = dataset_stats
        save_training_arrays(args.embedding_cache, arrays, base_dataset_stats)

    extra_arrays = [arrays]
    manifest_stats = []
    if args.manifest_train is not None:
        manifest_arrays, stats = build_manifest_embeddings(
            args.manifest_train,
            "train",
            args.manifest_train_per_category,
        )
        extra_arrays.append(manifest_arrays)
        manifest_stats.append(stats)
    if args.manifest_validation is not None:
        manifest_arrays, stats = build_manifest_embeddings(
            args.manifest_validation,
            "validation",
            args.manifest_validation_per_category,
        )
        extra_arrays.append(manifest_arrays)
        manifest_stats.append(stats)

    if manifest_stats:
        arrays = merge_training_arrays([part for part in extra_arrays if len(part.labels) > 0])
        dataset_stats = {
            "base_dataset": base_dataset_stats,
            "manifest_datasets": manifest_stats,
        }
    else:
        dataset_stats = base_dataset_stats

    if len(arrays.labels) == 0:
        raise ValueError("No training examples available. Provide manifest data or disable --manifest-only.")

    artifact = train_artifact_from_arrays(
        arrays,
        dataset_stats,
        args.epochs,
        args.learning_rate,
        args.weight_decay,
        args.seed,
        args.actual_manifest,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {args.output}")
    print(json.dumps(artifact["training_summary"]["evaluation"], ensure_ascii=False, sort_keys=True))
    if artifact["training_summary"]["actual_manifest_evaluation"]:
        print(json.dumps(artifact["training_summary"]["actual_manifest_evaluation"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
