from __future__ import annotations

import argparse
import json
import shutil
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ai.pipelines.build_fashionpedia_recognition_manifest import (
    FASHIONPEDIA_CATEGORY_MAP,
    SOURCE_LICENSE_NOTE,
    SOURCE_NAME,
    normalize_category_name,
)


YOLO_CATEGORIES = (
    "top",
    "bottom",
    "outerwear",
    "dress",
    "shoes",
    "boots",
    "bag",
    "accessory",
)


@dataclass(frozen=True)
class YoloAnnotation:
    image_id: int
    image_file: Path
    output_stem: str
    category: str
    source_category: str
    bbox: tuple[float, float, float, float]
    image_width: int
    image_height: int
    segmentation: list[Any]


def build_dataset(
    annotations_path: Path,
    image_root: Path,
    output_root: Path,
    split: str = "train",
    max_per_category: int | None = None,
    validation_per_category: int | None = None,
    copy_images: bool = True,
    label_format: str = "bbox",
    allow_missing_images: bool = False,
) -> dict[str, Any]:
    if label_format not in {"bbox", "segment"}:
        raise ValueError("label_format must be either 'bbox' or 'segment'.")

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

    image_output_dir = output_root / "images" / split
    label_output_dir = output_root / "labels" / split
    if image_output_dir.exists():
        shutil.rmtree(image_output_dir)
    if label_output_dir.exists():
        shutil.rmtree(label_output_dir)
    image_output_dir.mkdir(parents=True, exist_ok=True)
    label_output_dir.mkdir(parents=True, exist_ok=True)

    selected: list[YoloAnnotation] = []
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
        if max_per_category is not None and counts[category] >= max_per_category:
            skipped["category_limit"] += 1
            continue

        image_info = images.get(int(annotation.get("image_id", -1)))
        if image_info is None:
            skipped["missing_image_metadata"] += 1
            continue
        image_path = image_root / str(image_info.get("file_name"))
        if not image_path.exists() and not allow_missing_images:
            skipped["missing_image_file"] += 1
            continue

        bbox = normalized_bbox_source(annotation.get("bbox"))
        if bbox is None:
            skipped["invalid_bbox"] += 1
            continue

        width = as_positive_int(image_info.get("width"))
        height = as_positive_int(image_info.get("height"))
        if width is None or height is None:
            skipped["missing_image_size"] += 1
            continue

        segmentation = annotation.get("segmentation")
        if label_format == "segment" and not largest_polygon(segmentation, width, height):
            skipped["missing_segmentation"] += 1
            continue

        image_id = int(image_info["id"])
        source_name = Path(str(image_info.get("file_name"))).name
        output_stem = safe_stem(image_id, source_name)
        selected.append(
            YoloAnnotation(
                image_id=image_id,
                image_file=image_path,
                output_stem=output_stem,
                category=category,
                source_category=category_name or "unknown",
                bbox=bbox,
                image_width=width,
                image_height=height,
                segmentation=segmentation if isinstance(segmentation, list) else [],
            )
        )
        counts[category] += 1
        source_label_counts[category][category_name or "unknown"] += 1

    grouped: dict[str, list[YoloAnnotation]] = defaultdict(list)
    for item in selected:
        grouped[item.output_stem].append(item)

    train_groups, validation_groups = split_train_validation_groups(grouped, validation_per_category)

    copied_images, written_labels = write_split_groups(
        train_groups,
        output_root,
        split,
        copy_images,
        label_format,
    )
    validation_copied_images = 0
    validation_written_labels = 0
    if validation_groups:
        validation_copied_images, validation_written_labels = write_split_groups(
            validation_groups,
            output_root,
            "val",
            copy_images,
            label_format,
        )

    yaml_path = output_root / "dataset.yaml"
    yaml_path.write_text(dataset_yaml(output_root, split, "val" if validation_groups else split), encoding="utf-8")

    report = {
        "source": SOURCE_NAME,
        "source_license": SOURCE_LICENSE_NOTE,
        "annotations": str(annotations_path),
        "image_root": str(image_root),
        "output_root": str(output_root),
        "split": split,
        "label_format": label_format,
        "copy_images": copy_images,
        "items": len(selected),
        "image_files": len(grouped),
        "copied_images": copied_images,
        "written_label_files": written_labels,
        "validation_per_category": validation_per_category,
        "validation_image_files": len(validation_groups),
        "validation_copied_images": validation_copied_images,
        "validation_written_label_files": validation_written_labels,
        "split_counts": {
            "train": category_counts(train_groups),
            "val": category_counts(validation_groups),
        },
        "split_source_label_counts": {
            "train": source_label_counts_by_category(train_groups),
            "val": source_label_counts_by_category(validation_groups),
        },
        "counts": {category: counts.get(category, 0) for category in YOLO_CATEGORIES},
        "source_label_counts": {
            category: dict(sorted(source_label_counts[category].items()))
            for category in YOLO_CATEGORIES
        },
        "bbox_statistics": bbox_statistics_by_category(selected),
        "skipped": dict(sorted(skipped.items())),
        "class_mapping": {index: category for index, category in enumerate(YOLO_CATEGORIES)},
        "notes": [
            "local_training_dataset_only",
            "raw_images_and_labels_must_remain_outside_repository",
            "fashionpedia_shoe_labels_map_to_shoes_not_boots",
        ],
    }
    (output_root / "build_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return report


def split_train_validation_groups(
    grouped: dict[str, list[YoloAnnotation]],
    validation_per_category: int | None,
) -> tuple[dict[str, list[YoloAnnotation]], dict[str, list[YoloAnnotation]]]:
    if validation_per_category is None or validation_per_category <= 0:
        return dict(grouped), {}

    target = int(validation_per_category)
    validation_counts: Counter[str] = Counter()
    validation_stems: set[str] = set()

    for stem, annotations in sorted(grouped.items()):
        categories = {annotation.category for annotation in annotations}
        if any(validation_counts[category] < target for category in categories):
            validation_stems.add(stem)
            for annotation in annotations:
                validation_counts[annotation.category] += 1

    train_groups = {
        stem: annotations
        for stem, annotations in grouped.items()
        if stem not in validation_stems
    }
    validation_groups = {
        stem: annotations
        for stem, annotations in grouped.items()
        if stem in validation_stems
    }
    return train_groups, validation_groups


def write_split_groups(
    grouped: dict[str, list[YoloAnnotation]],
    output_root: Path,
    split: str,
    copy_images: bool,
    label_format: str,
) -> tuple[int, int]:
    image_output_dir = output_root / "images" / split
    label_output_dir = output_root / "labels" / split
    image_output_dir.mkdir(parents=True, exist_ok=True)
    label_output_dir.mkdir(parents=True, exist_ok=True)

    copied_images = 0
    written_labels = 0
    for stem, annotations in sorted(grouped.items()):
        first = annotations[0]
        if copy_images and first.image_file.exists():
            suffix = first.image_file.suffix or ".jpg"
            shutil.copy2(first.image_file, image_output_dir / f"{stem}{suffix}")
            copied_images += 1

        lines = [
            yolo_label_line(annotation, label_format)
            for annotation in annotations
        ]
        (label_output_dir / f"{stem}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
        written_labels += 1
    return copied_images, written_labels


def category_counts(grouped: dict[str, list[YoloAnnotation]]) -> dict[str, int]:
    counts: Counter[str] = Counter()
    for annotations in grouped.values():
        for annotation in annotations:
            counts[annotation.category] += 1
    return {category: counts.get(category, 0) for category in YOLO_CATEGORIES}


def source_label_counts_by_category(grouped: dict[str, list[YoloAnnotation]]) -> dict[str, dict[str, int]]:
    counts: dict[str, Counter[str]] = defaultdict(Counter)
    for annotations in grouped.values():
        for annotation in annotations:
            counts[annotation.category][annotation.source_category] += 1
    return {
        category: dict(sorted(counts[category].items()))
        for category in YOLO_CATEGORIES
    }


def bbox_statistics_by_category(annotations: list[YoloAnnotation]) -> dict[str, dict[str, float | int]]:
    grouped: dict[str, list[YoloAnnotation]] = defaultdict(list)
    for annotation in annotations:
        grouped[annotation.category].append(annotation)

    return {
        category: bbox_statistics(grouped.get(category, []))
        for category in YOLO_CATEGORIES
    }


def bbox_statistics(annotations: list[YoloAnnotation]) -> dict[str, float | int]:
    if not annotations:
        return {
            "count": 0,
            "median_area_ratio": 0.0,
            "median_short_side_ratio": 0.0,
            "tiny_bbox_count": 0,
        }

    area_ratios = sorted(
        (annotation.bbox[2] * annotation.bbox[3]) / float(max(1, annotation.image_width * annotation.image_height))
        for annotation in annotations
    )
    short_side_ratios = sorted(
        min(annotation.bbox[2] / float(max(1, annotation.image_width)), annotation.bbox[3] / float(max(1, annotation.image_height)))
        for annotation in annotations
    )
    tiny_bbox_count = sum(1 for value in area_ratios if value < 0.01)
    return {
        "count": len(annotations),
        "median_area_ratio": round(median(area_ratios), 4),
        "median_short_side_ratio": round(median(short_side_ratios), 4),
        "tiny_bbox_count": tiny_bbox_count,
    }


def median(values: list[float]) -> float:
    if not values:
        return 0.0
    midpoint = len(values) // 2
    if len(values) % 2 == 1:
        return values[midpoint]
    return (values[midpoint - 1] + values[midpoint]) / 2.0


def yolo_label_line(annotation: YoloAnnotation, label_format: str) -> str:
    class_id = YOLO_CATEGORIES.index(annotation.category)
    if label_format == "segment":
        polygon = largest_polygon(annotation.segmentation, annotation.image_width, annotation.image_height)
        if polygon:
            values = [class_id, *polygon]
            return " ".join(format_yolo_value(value) for value in values)

    x, y, width, height = annotation.bbox
    x_center = (x + (width / 2.0)) / annotation.image_width
    y_center = (y + (height / 2.0)) / annotation.image_height
    normalized_width = width / annotation.image_width
    normalized_height = height / annotation.image_height
    return " ".join(
        format_yolo_value(value)
        for value in (class_id, x_center, y_center, normalized_width, normalized_height)
    )


def largest_polygon(segmentation: Any, image_width: int, image_height: int) -> list[float]:
    if not isinstance(segmentation, list):
        return []

    candidates: list[list[float]] = []
    for polygon in segmentation:
        if not isinstance(polygon, list) or len(polygon) < 6:
            continue
        values: list[float] = []
        valid = True
        for index in range(0, len(polygon) - 1, 2):
            try:
                x = max(0.0, min(float(polygon[index]), float(image_width))) / image_width
                y = max(0.0, min(float(polygon[index + 1]), float(image_height))) / image_height
            except (TypeError, ValueError, ZeroDivisionError):
                valid = False
                break
            values.extend([x, y])
        if valid and len(values) >= 6:
            candidates.append(values)

    if not candidates:
        return []
    return max(candidates, key=polygon_area)


def polygon_area(values: list[float]) -> float:
    area = 0.0
    points = list(zip(values[0::2], values[1::2], strict=False))
    for index, (x1, y1) in enumerate(points):
        x2, y2 = points[(index + 1) % len(points)]
        area += (x1 * y2) - (x2 * y1)
    return abs(area) / 2.0


def normalized_bbox_source(value: Any) -> tuple[float, float, float, float] | None:
    if not isinstance(value, list) or len(value) != 4:
        return None
    try:
        x, y, width, height = [float(item) for item in value]
    except (TypeError, ValueError):
        return None
    if width <= 1 or height <= 1:
        return None
    return x, y, width, height


def as_positive_int(value: Any) -> int | None:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed > 0 else None


def safe_stem(image_id: int, source_name: str) -> str:
    stem = Path(source_name).stem
    safe = "".join(char if char.isalnum() or char in {"-", "_"} else "_" for char in stem)
    return f"{image_id}_{safe}"


def format_yolo_value(value: int | float) -> str:
    if isinstance(value, int):
        return str(value)
    return f"{max(0.0, min(1.0, value)):.6f}"


def dataset_yaml(output_root: Path, split: str, validation_split: str) -> str:
    names = "\n".join(f"  {index}: {category}" for index, category in enumerate(YOLO_CATEGORIES))
    return (
        f"path: {output_root.as_posix()}\n"
        f"train: images/{split}\n"
        f"val: images/{validation_split}\n"
        "names:\n"
        f"{names}\n"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a local YOLO training dataset from Fashionpedia annotations.")
    parser.add_argument("--annotations", required=True, type=Path)
    parser.add_argument("--image-root", required=True, type=Path)
    parser.add_argument("--output-root", required=True, type=Path)
    parser.add_argument("--split", default="train")
    parser.add_argument("--max-per-category", type=int)
    parser.add_argument("--validation-per-category", type=int)
    parser.add_argument("--label-format", choices=["bbox", "segment"], default="bbox")
    parser.add_argument("--no-copy-images", action="store_true")
    parser.add_argument("--allow-missing-images", action="store_true")
    args = parser.parse_args()

    report = build_dataset(
        annotations_path=args.annotations,
        image_root=args.image_root,
        output_root=args.output_root,
        split=args.split,
        max_per_category=args.max_per_category,
        validation_per_category=args.validation_per_category,
        copy_images=not args.no_copy_images,
        label_format=args.label_format,
        allow_missing_images=args.allow_missing_images,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
