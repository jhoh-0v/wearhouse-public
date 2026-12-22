from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

from PIL import Image

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES
from ai.pipelines.train_clothing_category_classifier import (
    DATASET_LICENSE,
    DATASET_SOURCE_URL,
    DEFAULT_DATASET_NAME,
    canonical_category_from_fashion_product,
    normalize_text,
)


SOURCE_PHOTO_TYPE = "product_photo"
IGNORED_COLOR_VALUES = {"", "multi", "multicolor", "multi color", "multi-colour", "multicolour", "na", "n/a"}


def build_manifest(
    output_path: Path,
    image_root: Path,
    dataset_name: str = DEFAULT_DATASET_NAME,
    samples_per_category: int = 5,
    max_scan_rows: int = 60000,
    allow_undercoverage: bool = False,
    require_color_metadata: bool = True,
    rows: Iterable[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    if samples_per_category <= 0:
        raise ValueError("samples_per_category must be positive.")
    if max_scan_rows <= 0:
        raise ValueError("max_scan_rows must be positive.")

    source_rows = rows if rows is not None else stream_dataset_rows(dataset_name)
    selected, stats = collect_balanced_samples(
        source_rows,
        samples_per_category=samples_per_category,
        max_scan_rows=max_scan_rows,
        require_color_metadata=require_color_metadata,
    )
    missing = {
        category: samples_per_category - len(selected[category])
        for category in CANONICAL_CATEGORIES
        if len(selected[category]) < samples_per_category
    }
    if missing and not allow_undercoverage:
        raise ValueError(f"Not enough fashion product samples for categories: {missing}")

    image_root.mkdir(parents=True, exist_ok=True)
    items = write_manifest_images(
        selected,
        image_root=image_root,
        samples_per_category=samples_per_category,
        dataset_name=dataset_name,
    )
    counts = Counter(item["expected_category"] for item in items)
    report = {
        "source": dataset_name,
        "source_url": DATASET_SOURCE_URL,
        "source_license": DATASET_LICENSE,
        "source_photo_type": SOURCE_PHOTO_TYPE,
        "evaluation_scope": "product_photo_category_and_color_smoke_not_person_worn_release_evidence",
        "samples_per_category": samples_per_category,
        "require_color_metadata": require_color_metadata,
        "image_root": str(image_root),
        "items": items,
        "counts": dict(sorted(counts.items())),
        "undercovered": dict(sorted(missing.items())),
        "stats": stats,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


def stream_dataset_rows(dataset_name: str) -> Iterable[dict[str, Any]]:
    try:
        from datasets import load_dataset
    except ImportError as exception:
        raise RuntimeError("Fashion product manifest collection requires the datasets package.") from exception
    return load_dataset(dataset_name, split="train", streaming=True)


def collect_balanced_samples(
    rows: Iterable[dict[str, Any]],
    samples_per_category: int,
    max_scan_rows: int,
    require_color_metadata: bool,
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    selected: dict[str, list[dict[str, Any]]] = defaultdict(list)
    skipped: Counter[str] = Counter()
    scanned_rows = 0

    for row in rows:
        scanned_rows += 1
        if scanned_rows > max_scan_rows:
            break

        category = canonical_category_from_fashion_product(row)
        if category not in CANONICAL_CATEGORIES:
            skipped["unmapped_category"] += 1
            continue
        if len(selected[category]) >= samples_per_category:
            skipped["category_full"] += 1
            if all(len(selected[target]) >= samples_per_category for target in CANONICAL_CATEGORIES):
                break
            continue
        if row.get("image") is None:
            skipped["missing_image"] += 1
            continue
        if require_color_metadata and not normalized_base_colour(row):
            skipped["missing_color_metadata"] += 1
            continue

        selected[category].append(dict(row))

    return selected, {
        "scanned_rows": scanned_rows,
        "selected_counts": {category: len(selected[category]) for category in CANONICAL_CATEGORIES},
        "skipped": dict(sorted(skipped.items())),
    }


def write_manifest_images(
    selected: dict[str, list[dict[str, Any]]],
    image_root: Path,
    samples_per_category: int,
    dataset_name: str,
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    index = 1
    for category in CANONICAL_CATEGORIES:
        for row in selected[category][:samples_per_category]:
            image = row["image"].convert("RGB")
            filename = f"fashion_product_actual_{index:03d}.jpg"
            image_path = image_root / filename
            image.save(image_path, format="JPEG", quality=94)
            items.append(manifest_item(index, row, category, image_path, filename, image.size, dataset_name))
            index += 1
    return items


def manifest_item(
    index: int,
    row: dict[str, Any],
    category: str,
    image_path: Path,
    filename: str,
    image_size: tuple[int, int],
    dataset_name: str,
) -> dict[str, Any]:
    article_type = normalize_text(row.get("articleType"))
    product_display_name = normalize_text(row.get("productDisplayName"))
    item = {
        "index": index,
        "file": str(image_path),
        "filename": filename,
        "expected_category": category,
        "source": dataset_name,
        "source_url": DATASET_SOURCE_URL,
        "source_license": DATASET_LICENSE,
        "source_photo_type": SOURCE_PHOTO_TYPE,
        "hf_id": int(row["id"]) if row.get("id") is not None else None,
        "article_type": article_type,
        "sub_category": normalize_text(row.get("subCategory")),
        "master_category": normalize_text(row.get("masterCategory")),
        "product_display_name": product_display_name,
        "base_colour": normalized_base_colour(row),
        "usage": normalize_text(row.get("usage")),
        "gender": normalize_text(row.get("gender")),
        "image_width": int(image_size[0]),
        "image_height": int(image_size[1]),
    }
    subtype = expected_subtype(article_type, product_display_name, category)
    tryon_slot = expected_tryon_slot(article_type, product_display_name, category)
    if subtype:
        item["expected_subtype"] = subtype
    if tryon_slot:
        item["expected_tryon_slot"] = tryon_slot
    return item


def normalized_base_colour(row: dict[str, Any]) -> str:
    for key in ("baseColour", "baseColor", "base_colour", "base_color", "colour", "color"):
        value = normalize_text(row.get(key))
        if value and value.strip().lower() not in IGNORED_COLOR_VALUES:
            return value
    return ""


def expected_subtype(article_type: str, product_display_name: str, category: str) -> str | None:
    value = f"{article_type} {product_display_name}".lower()
    if category == "boots":
        return "ankle_boot" if "ankle" in value else "boot"
    if category == "shoes":
        if "sandal" in value or "flip flop" in value:
            return "sandal"
        if "heel" in value:
            return "heel"
        if "sport" in value or "sneaker" in value:
            return "sneaker"
        return "low_shoe"
    if category == "outerwear":
        if "blazer" in value:
            return "blazer"
        if "coat" in value:
            return "coat"
        if "waistcoat" in value or "vest" in value:
            return "vest"
        return "jacket"
    if category == "bottom":
        if "skirt" in value:
            return "skirt"
        if "short" in value:
            return "shorts"
        if "jean" in value:
            return "jeans"
        return "trousers"
    if category == "dress":
        return "jumpsuit" if "jumpsuit" in value else "dress"
    if category == "bag":
        if "backpack" in value:
            return "backpack"
        if "wallet" in value:
            return "wallet"
        return "bag"
    if category == "accessory":
        return article_type.lower().replace(" ", "_") if article_type else None
    if category == "top":
        if "sweater" in value:
            return "knit_top"
        if "sweatshirt" in value or "hoodie" in value:
            return "sweatshirt"
        if "shirt" in value:
            return "shirt"
        return "top"
    return None


def expected_tryon_slot(article_type: str, product_display_name: str, category: str) -> str | None:
    subtype = expected_subtype(article_type, product_display_name, category)
    if category == "top":
        return "upper_body"
    if category == "bottom":
        return "lower_body_skirt" if subtype == "skirt" else "lower_body_short" if subtype == "shorts" else "lower_body"
    if category == "outerwear":
        if subtype == "coat":
            return "outer_layer_long"
        if subtype == "vest":
            return "outer_layer_sleeveless"
        return "outer_layer"
    if category == "dress":
        return "full_body_pants" if subtype == "jumpsuit" else "full_body_dress"
    if category == "boots":
        return "footwear_high_shaft"
    if category == "shoes":
        return "footwear_low"
    if category == "bag":
        return "carried_item_back" if subtype == "backpack" else "carried_item"
    if category == "accessory":
        return "accessory_overlay"
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Build a local fashion-product actual-photo smoke manifest.")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--image-root", required=True, type=Path)
    parser.add_argument("--dataset-name", default=DEFAULT_DATASET_NAME)
    parser.add_argument("--samples-per-category", type=int, default=5)
    parser.add_argument("--max-scan-rows", type=int, default=60000)
    parser.add_argument("--allow-undercoverage", action="store_true")
    parser.add_argument("--allow-missing-color-metadata", action="store_true")
    args = parser.parse_args()

    report = build_manifest(
        output_path=args.output,
        image_root=args.image_root,
        dataset_name=args.dataset_name,
        samples_per_category=args.samples_per_category,
        max_scan_rows=args.max_scan_rows,
        allow_undercoverage=args.allow_undercoverage,
        require_color_metadata=not args.allow_missing_color_metadata,
    )
    print(json.dumps({
        "items": len(report["items"]),
        "counts": report["counts"],
        "undercovered": report["undercovered"],
        "output": str(args.output),
        "image_root": str(args.image_root),
    }, ensure_ascii=False, indent=2, sort_keys=True))
    return 0 if not report["undercovered"] or args.allow_undercoverage else 1


if __name__ == "__main__":
    raise SystemExit(main())
