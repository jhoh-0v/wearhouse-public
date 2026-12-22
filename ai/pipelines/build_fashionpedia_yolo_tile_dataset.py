from __future__ import annotations

import argparse
import json
import shutil
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image

from ai.inference.representative_cropper import CropBounds
from ai.pipelines.build_fashionpedia_recognition_manifest import (
    FASHIONPEDIA_CATEGORY_MAP,
    SOURCE_LICENSE_NOTE,
    SOURCE_NAME,
    normalize_category_name,
)
from ai.pipelines.build_fashionpedia_yolo_dataset import (
    YOLO_CATEGORIES,
    as_positive_int,
    dataset_yaml,
    format_yolo_value,
    normalized_bbox_source,
    safe_stem,
)


@dataclass(frozen=True)
class TileAnnotation:
    image_id: int
    annotation_id: int
    image_file: Path
    source_image_key: str
    output_stem: str
    category: str
    source_category: str
    original_bbox: tuple[float, float, float, float]
    image_width: int
    image_height: int
    tile_bounds: CropBounds
    tile_bbox: tuple[float, float, float, float]


def build_tile_dataset(
    annotations_path: Path,
    image_root: Path,
    output_root: Path,
    target_categories: set[str] | None = None,
    exclude_manifests: list[Path] | None = None,
    max_per_category: int | None = None,
    validation_per_category: int | None = None,
    tile_scale: float = 4.0,
    min_tile_size: int = 160,
    max_tile_size: int = 512,
) -> dict[str, Any]:
    targets = validate_target_categories(target_categories or {"accessory"})
    validate_tile_arguments(tile_scale, min_tile_size, max_tile_size)
    excluded_image_names = load_excluded_image_names(exclude_manifests or [])
    clear_split_dirs(output_root)

    payload = json.loads(annotations_path.read_text(encoding="utf-8"))
    images = {
        int(item["id"]): item
        for item in payload.get("images", [])
        if isinstance(item, dict) and "id" in item
    }
    categories = {
        item["id"]: normalize_category_name(str(item.get("name", "")))
        for item in payload.get("categories", [])
        if isinstance(item, dict) and "id" in item
    }

    selected: list[TileAnnotation] = []
    counts: Counter[str] = Counter()
    source_label_counts: dict[str, Counter[str]] = defaultdict(Counter)
    skipped: Counter[str] = Counter()

    for annotation in payload.get("annotations", []):
        if not isinstance(annotation, dict):
            continue

        category_name = categories.get(annotation.get("category_id"))
        mapping = FASHIONPEDIA_CATEGORY_MAP.get(category_name or "")
        if mapping is None:
            skipped["unmapped_category"] += 1
            continue

        category = mapping.canonical_category
        if category not in targets:
            skipped["non_target_category"] += 1
            continue
        if max_per_category is not None and counts[category] >= max_per_category:
            skipped["category_limit"] += 1
            continue

        image_info = images.get(int(annotation.get("image_id", -1)))
        if image_info is None:
            skipped["missing_image_metadata"] += 1
            continue

        source_file_name = str(image_info.get("file_name"))
        source_name = Path(source_file_name).name
        if source_name in excluded_image_names:
            skipped["excluded_image_file"] += 1
            continue

        image_path = image_root / source_file_name
        if not image_path.exists():
            skipped["missing_image_file"] += 1
            continue

        image_width = as_positive_int(image_info.get("width"))
        image_height = as_positive_int(image_info.get("height"))
        if image_width is None or image_height is None:
            skipped["missing_image_size"] += 1
            continue

        original_bbox = normalized_bbox_source(annotation.get("bbox"))
        if original_bbox is None:
            skipped["invalid_bbox"] += 1
            continue

        tile_bounds = tile_bounds_for_bbox(
            original_bbox,
            image_width,
            image_height,
            tile_scale=tile_scale,
            min_tile_size=min_tile_size,
            max_tile_size=max_tile_size,
        )
        tile_bbox = bbox_relative_to_tile(original_bbox, tile_bounds)
        if not is_bbox_inside_tile(tile_bbox, tile_bounds):
            skipped["invalid_tile_bbox"] += 1
            continue

        image_id = int(image_info["id"])
        annotation_id = int(annotation.get("id", len(selected) + 1))
        base_stem = safe_stem(image_id, source_name)
        selected.append(
            TileAnnotation(
                image_id=image_id,
                annotation_id=annotation_id,
                image_file=image_path,
                source_image_key=base_stem,
                output_stem=f"{base_stem}_{annotation_id}",
                category=category,
                source_category=category_name or "unknown",
                original_bbox=original_bbox,
                image_width=image_width,
                image_height=image_height,
                tile_bounds=tile_bounds,
                tile_bbox=tile_bbox,
            )
        )
        counts[category] += 1
        source_label_counts[category][category_name or "unknown"] += 1

    train_items, validation_items = split_train_validation_items(selected, validation_per_category)
    copied_train, written_train = write_split_items(train_items, output_root, "train")
    copied_validation = 0
    written_validation = 0
    if validation_items:
        copied_validation, written_validation = write_split_items(validation_items, output_root, "val")

    yaml_path = output_root / "dataset.yaml"
    yaml_path.write_text(dataset_yaml(output_root, "train", "val" if validation_items else "train"), encoding="utf-8")

    report = {
        "source": SOURCE_NAME,
        "source_license": SOURCE_LICENSE_NOTE,
        "annotations": str(annotations_path),
        "image_root": str(image_root),
        "output_root": str(output_root),
        "target_categories": sorted(targets),
        "exclude_manifests": [str(path) for path in exclude_manifests or []],
        "excluded_image_files": len(excluded_image_names),
        "tile_scale": tile_scale,
        "min_tile_size": min_tile_size,
        "max_tile_size": max_tile_size,
        "items": len(selected),
        "tile_files": len(selected),
        "copied_images": copied_train,
        "written_label_files": written_train,
        "validation_per_category": validation_per_category,
        "validation_tile_files": len(validation_items),
        "validation_copied_images": copied_validation,
        "validation_written_label_files": written_validation,
        "counts": {category: counts.get(category, 0) for category in YOLO_CATEGORIES},
        "split_counts": {
            "train": category_counts(train_items),
            "val": category_counts(validation_items),
        },
        "source_label_counts": {
            category: dict(sorted(source_label_counts[category].items()))
            for category in YOLO_CATEGORIES
        },
        "split_source_label_counts": {
            "train": source_label_counts_by_category(train_items),
            "val": source_label_counts_by_category(validation_items),
        },
        "original_bbox_statistics": bbox_statistics_by_category(selected, mode="original"),
        "tile_bbox_statistics": bbox_statistics_by_category(selected, mode="tile"),
        "area_ratio_gain": area_ratio_gain_by_category(selected),
        "skipped": dict(sorted(skipped.items())),
        "class_mapping": {index: category for index, category in enumerate(YOLO_CATEGORIES)},
        "notes": [
            "local_training_dataset_only",
            "tile_images_are_derived_from_local_source_images",
            "raw_images_tiles_and_labels_must_remain_outside_repository",
            "intended_for_small_object_auxiliary_detector_experiments",
        ],
    }
    (output_root / "build_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return report


def load_excluded_image_names(manifest_paths: list[Path]) -> set[str]:
    names: set[str] = set()
    for manifest_path in manifest_paths:
        payload = json.loads(manifest_path.read_text(encoding="utf-8"))
        raw_items = payload.get("items", payload if isinstance(payload, list) else [])
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            for key in ("original_file", "source_image_file", "full_image_file", "source_file_name"):
                value = item.get(key)
                if value:
                    names.add(Path(str(value)).name)
    return names


def validate_target_categories(target_categories: set[str]) -> set[str]:
    invalid = sorted(category for category in target_categories if category not in YOLO_CATEGORIES)
    if invalid:
        raise ValueError(f"Unsupported target categories: {', '.join(invalid)}")
    return set(target_categories)


def validate_tile_arguments(tile_scale: float, min_tile_size: int, max_tile_size: int) -> None:
    if tile_scale <= 1.0:
        raise ValueError("tile_scale must be greater than 1.0.")
    if min_tile_size <= 0:
        raise ValueError("min_tile_size must be positive.")
    if max_tile_size < min_tile_size:
        raise ValueError("max_tile_size must be greater than or equal to min_tile_size.")


def clear_split_dirs(output_root: Path) -> None:
    for split in ("train", "val"):
        image_dir = output_root / "images" / split
        label_dir = output_root / "labels" / split
        if image_dir.exists():
            shutil.rmtree(image_dir)
        if label_dir.exists():
            shutil.rmtree(label_dir)


def tile_bounds_for_bbox(
    bbox: tuple[float, float, float, float],
    image_width: int,
    image_height: int,
    tile_scale: float,
    min_tile_size: int,
    max_tile_size: int,
) -> CropBounds:
    x, y, width, height = bbox
    desired = int(round(max(width, height) * tile_scale))
    desired = max(min_tile_size, min(max_tile_size, desired))
    tile_width = min(desired, image_width)
    tile_height = min(desired, image_height)

    center_x = x + (width / 2.0)
    center_y = y + (height / 2.0)
    left = clamp_int(round(center_x - (tile_width / 2.0)), 0, max(0, image_width - tile_width))
    top = clamp_int(round(center_y - (tile_height / 2.0)), 0, max(0, image_height - tile_height))
    return CropBounds(left=left, top=top, right=left + tile_width, bottom=top + tile_height)


def bbox_relative_to_tile(
    bbox: tuple[float, float, float, float],
    tile_bounds: CropBounds,
) -> tuple[float, float, float, float]:
    x, y, width, height = bbox
    return x - tile_bounds.left, y - tile_bounds.top, width, height


def is_bbox_inside_tile(
    bbox: tuple[float, float, float, float],
    tile_bounds: CropBounds,
) -> bool:
    x, y, width, height = bbox
    tile_width = tile_bounds.right - tile_bounds.left
    tile_height = tile_bounds.bottom - tile_bounds.top
    return x >= 0 and y >= 0 and x + width <= tile_width and y + height <= tile_height


def split_train_validation_items(
    items: list[TileAnnotation],
    validation_per_category: int | None,
) -> tuple[list[TileAnnotation], list[TileAnnotation]]:
    if validation_per_category is None or validation_per_category <= 0:
        return list(items), []

    grouped: dict[str, list[TileAnnotation]] = defaultdict(list)
    for item in items:
        grouped[item.source_image_key].append(item)

    target = int(validation_per_category)
    validation_counts: Counter[str] = Counter()
    validation_keys: set[str] = set()
    for key, group in sorted(grouped.items()):
        categories = {item.category for item in group}
        if any(validation_counts[category] < target for category in categories):
            validation_keys.add(key)
            for item in group:
                validation_counts[item.category] += 1

    train_items = [item for item in items if item.source_image_key not in validation_keys]
    validation_items = [item for item in items if item.source_image_key in validation_keys]
    return train_items, validation_items


def write_split_items(items: list[TileAnnotation], output_root: Path, split: str) -> tuple[int, int]:
    image_output_dir = output_root / "images" / split
    label_output_dir = output_root / "labels" / split
    image_output_dir.mkdir(parents=True, exist_ok=True)
    label_output_dir.mkdir(parents=True, exist_ok=True)

    copied_images = 0
    written_labels = 0
    for item in sorted(items, key=lambda current: current.output_stem):
        with Image.open(item.image_file) as image:
            tile = image.convert("RGB").crop(
                (item.tile_bounds.left, item.tile_bounds.top, item.tile_bounds.right, item.tile_bounds.bottom)
            )
            tile.save(image_output_dir / f"{item.output_stem}.jpg", format="JPEG", quality=95)
            copied_images += 1

        (label_output_dir / f"{item.output_stem}.txt").write_text(
            yolo_tile_label_line(item) + "\n",
            encoding="utf-8",
        )
        written_labels += 1

    return copied_images, written_labels


def yolo_tile_label_line(item: TileAnnotation) -> str:
    class_id = YOLO_CATEGORIES.index(item.category)
    x, y, width, height = item.tile_bbox
    tile_width = item.tile_bounds.right - item.tile_bounds.left
    tile_height = item.tile_bounds.bottom - item.tile_bounds.top
    x_center = (x + (width / 2.0)) / tile_width
    y_center = (y + (height / 2.0)) / tile_height
    normalized_width = width / tile_width
    normalized_height = height / tile_height
    return " ".join(
        format_yolo_value(value)
        for value in (class_id, x_center, y_center, normalized_width, normalized_height)
    )


def category_counts(items: list[TileAnnotation]) -> dict[str, int]:
    counts: Counter[str] = Counter(item.category for item in items)
    return {category: counts.get(category, 0) for category in YOLO_CATEGORIES}


def source_label_counts_by_category(items: list[TileAnnotation]) -> dict[str, dict[str, int]]:
    counts: dict[str, Counter[str]] = defaultdict(Counter)
    for item in items:
        counts[item.category][item.source_category] += 1
    return {
        category: dict(sorted(counts[category].items()))
        for category in YOLO_CATEGORIES
    }


def bbox_statistics_by_category(
    items: list[TileAnnotation],
    mode: str,
) -> dict[str, dict[str, float | int]]:
    grouped: dict[str, list[TileAnnotation]] = defaultdict(list)
    for item in items:
        grouped[item.category].append(item)
    return {
        category: bbox_statistics(grouped.get(category, []), mode)
        for category in YOLO_CATEGORIES
    }


def bbox_statistics(items: list[TileAnnotation], mode: str) -> dict[str, float | int]:
    if not items:
        return {
            "count": 0,
            "median_area_ratio": 0.0,
            "median_short_side_ratio": 0.0,
            "tiny_bbox_count": 0,
        }

    area_ratios = sorted(area_ratio(item, mode) for item in items)
    short_side_ratios = sorted(short_side_ratio(item, mode) for item in items)
    tiny_bbox_count = sum(1 for value in area_ratios if value < 0.01)
    return {
        "count": len(items),
        "median_area_ratio": round(median(area_ratios), 4),
        "median_short_side_ratio": round(median(short_side_ratios), 4),
        "tiny_bbox_count": tiny_bbox_count,
    }


def area_ratio_gain_by_category(items: list[TileAnnotation]) -> dict[str, float]:
    grouped: dict[str, list[TileAnnotation]] = defaultdict(list)
    for item in items:
        grouped[item.category].append(item)

    gains = {}
    for category in YOLO_CATEGORIES:
        values = [
            area_ratio(item, "tile") / area_ratio(item, "original")
            for item in grouped.get(category, [])
            if area_ratio(item, "original") > 0
        ]
        gains[category] = round(median(sorted(values)), 4) if values else 0.0
    return gains


def area_ratio(item: TileAnnotation, mode: str) -> float:
    bbox = item.tile_bbox if mode == "tile" else item.original_bbox
    if mode == "tile":
        denominator = max(1, (item.tile_bounds.right - item.tile_bounds.left) * (item.tile_bounds.bottom - item.tile_bounds.top))
    else:
        denominator = max(1, item.image_width * item.image_height)
    return (bbox[2] * bbox[3]) / float(denominator)


def short_side_ratio(item: TileAnnotation, mode: str) -> float:
    bbox = item.tile_bbox if mode == "tile" else item.original_bbox
    if mode == "tile":
        denominator_width = max(1, item.tile_bounds.right - item.tile_bounds.left)
        denominator_height = max(1, item.tile_bounds.bottom - item.tile_bounds.top)
    else:
        denominator_width = max(1, item.image_width)
        denominator_height = max(1, item.image_height)
    return min(bbox[2] / float(denominator_width), bbox[3] / float(denominator_height))


def median(values: list[float]) -> float:
    if not values:
        return 0.0
    midpoint = len(values) // 2
    if len(values) % 2 == 1:
        return values[midpoint]
    return (values[midpoint - 1] + values[midpoint]) / 2.0


def clamp_int(value: int, minimum: int, maximum: int) -> int:
    return max(minimum, min(maximum, value))


def main() -> None:
    parser = argparse.ArgumentParser(description="Build local small-object YOLO tile datasets from Fashionpedia annotations.")
    parser.add_argument("--annotations", required=True, type=Path)
    parser.add_argument("--image-root", required=True, type=Path)
    parser.add_argument("--output-root", required=True, type=Path)
    parser.add_argument("--target-category", action="append", choices=YOLO_CATEGORIES, default=[])
    parser.add_argument(
        "--exclude-manifest",
        action="append",
        type=Path,
        default=[],
        help="Exclude source images referenced by held-out manifests to avoid train/evaluation overlap.",
    )
    parser.add_argument("--max-per-category", type=int)
    parser.add_argument("--validation-per-category", type=int)
    parser.add_argument("--tile-scale", type=float, default=4.0)
    parser.add_argument("--min-tile-size", type=int, default=160)
    parser.add_argument("--max-tile-size", type=int, default=512)
    args = parser.parse_args()

    report = build_tile_dataset(
        annotations_path=args.annotations,
        image_root=args.image_root,
        output_root=args.output_root,
        target_categories=set(args.target_category or ["accessory"]),
        exclude_manifests=args.exclude_manifest,
        max_per_category=args.max_per_category,
        validation_per_category=args.validation_per_category,
        tile_scale=args.tile_scale,
        min_tile_size=args.min_tile_size,
        max_tile_size=args.max_tile_size,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
