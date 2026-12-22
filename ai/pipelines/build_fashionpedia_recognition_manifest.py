from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw


SOURCE_NAME = "fashionpedia"
SOURCE_LICENSE_NOTE = "annotations_ontology_cc_by_4_0_images_follow_original_source_terms"


@dataclass(frozen=True)
class CategoryMapping:
    canonical_category: str
    expected_subtype: str | None
    expected_tryon_slot: str | None
    acceptable_categories: tuple[str, ...] = ()


FASHIONPEDIA_CATEGORY_MAP: dict[str, CategoryMapping] = {
    "shirt, blouse": CategoryMapping("top", "shirt", "upper_body"),
    "shirt": CategoryMapping("top", "shirt", "upper_body"),
    "top": CategoryMapping("top", "t_shirt", "upper_body"),
    "t-shirt": CategoryMapping("top", "t_shirt", "upper_body"),
    "top, t-shirt, sweatshirt": CategoryMapping("top", "t_shirt", "upper_body"),
    "sweater": CategoryMapping("top", "knit_top", "upper_body"),
    "hoodie": CategoryMapping("top", "hoodie", "upper_body"),
    "pants": CategoryMapping("bottom", "trousers", "lower_body"),
    "trousers": CategoryMapping("bottom", "trousers", "lower_body"),
    "jeans": CategoryMapping("bottom", "jeans", "lower_body"),
    "shorts": CategoryMapping("bottom", "shorts", "lower_body_short"),
    "skirt": CategoryMapping("bottom", "skirt", "lower_body_skirt"),
    "leggings": CategoryMapping("bottom", "leggings", "lower_body"),
    "tights": CategoryMapping("bottom", "leggings", "lower_body"),
    "tights, stockings": CategoryMapping("bottom", "leggings", "lower_body"),
    "jacket": CategoryMapping("outerwear", "jacket", "outer_layer"),
    "coat": CategoryMapping("outerwear", "coat", "outer_layer_long"),
    "cardigan": CategoryMapping("outerwear", "cardigan", "outer_layer"),
    "vest": CategoryMapping("outerwear", "vest", "outer_layer_sleeveless"),
    "cape": CategoryMapping("outerwear", "coat", "outer_layer_long"),
    "dress": CategoryMapping("dress", "dress", "full_body_dress"),
    "jumpsuit": CategoryMapping("dress", "jumpsuit", "full_body_pants"),
    "shoe": CategoryMapping("shoes", None, "footwear_low", ("boots",)),
    "shoes": CategoryMapping("shoes", None, "footwear_low", ("boots",)),
    "bag": CategoryMapping("bag", None, "carried_item"),
    "bag, wallet": CategoryMapping("bag", None, "carried_item"),
    "glasses": CategoryMapping("accessory", "glasses", "accessory_overlay"),
    "hat": CategoryMapping("accessory", "hat", "accessory_overlay"),
    "headband": CategoryMapping("accessory", "hat", "accessory_overlay"),
    "headband, head covering, hair accessory": CategoryMapping("accessory", "hat", "accessory_overlay"),
    "tie": CategoryMapping("accessory", "tie", "accessory_overlay"),
    "glove": CategoryMapping("accessory", None, "accessory_overlay"),
    "watch": CategoryMapping("accessory", "watch", "accessory_overlay"),
    "belt": CategoryMapping("accessory", "belt", "accessory_overlay"),
    "scarf": CategoryMapping("accessory", "scarf", "accessory_overlay"),
}


def load_annotations(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def build_manifest(
    annotations_path: Path,
    image_root: Path,
    output_path: Path,
    crop_root: Path | None = None,
    max_per_category: int | None = None,
    allow_missing_images: bool = False,
    use_segmentation_mask: bool = True,
    min_crop_short_side: int | None = None,
    min_mask_area_ratio: float | None = None,
) -> dict[str, Any]:
    payload = load_annotations(annotations_path)
    images = {item["id"]: item for item in payload.get("images", []) if "id" in item}
    categories = {
        item["id"]: normalize_category_name(str(item.get("name", "")))
        for item in payload.get("categories", [])
        if "id" in item
    }
    counts: Counter[str] = Counter()
    skipped: Counter[str] = Counter()
    items: list[dict[str, Any]] = []

    for annotation in payload.get("annotations", []):
        category_name = categories.get(annotation.get("category_id"))
        mapping = FASHIONPEDIA_CATEGORY_MAP.get(category_name or "")
        if mapping is None:
            skipped["unmapped_category"] += 1
            continue
        if max_per_category is not None and counts[mapping.canonical_category] >= max_per_category:
            skipped["category_limit"] += 1
            continue

        image_info = images.get(annotation.get("image_id"))
        if image_info is None:
            skipped["missing_image_metadata"] += 1
            continue
        image_path = image_root / str(image_info.get("file_name"))
        if not image_path.exists() and not allow_missing_images:
            skipped["missing_image_file"] += 1
            continue

        manifest_image_path = image_path
        crop_bounds = annotation.get("bbox")
        crop_quality: dict[str, Any] = {}
        if crop_root is not None and image_path.exists() and is_valid_bbox(crop_bounds):
            crop_result = write_annotation_crop(
                image_path,
                crop_root,
                annotation,
                use_segmentation_mask=use_segmentation_mask,
            )
            manifest_image_path = crop_result["file"]
            crop_quality = crop_result["quality"]
            quality_skip = crop_quality_skip_reason(
                crop_quality,
                min_crop_short_side=min_crop_short_side,
                min_mask_area_ratio=min_mask_area_ratio,
            )
            if quality_skip is not None:
                skipped[quality_skip] += 1
                continue

        item = {
            "file": str(manifest_image_path),
            "original_file": str(image_path),
            "expected_category": mapping.canonical_category,
            "source": SOURCE_NAME,
            "source_license": SOURCE_LICENSE_NOTE,
            "source_image_id": image_info.get("id"),
            "source_file_name": image_info.get("file_name"),
            "source_annotation_id": annotation.get("id"),
            "source_category": category_name,
            "bbox": crop_bounds,
        }
        item.update(crop_quality)
        if mapping.expected_subtype is not None:
            item["expected_subtype"] = mapping.expected_subtype
        if mapping.expected_tryon_slot is not None:
            item["expected_tryon_slot"] = mapping.expected_tryon_slot
        if mapping.acceptable_categories:
            item["acceptable_categories"] = sorted({
                mapping.canonical_category,
                *mapping.acceptable_categories,
            })

        items.append(item)
        counts[mapping.canonical_category] += 1

    report = {
        "source": SOURCE_NAME,
        "source_license": SOURCE_LICENSE_NOTE,
        "annotations": str(annotations_path),
        "image_root": str(image_root),
        "crop_root": str(crop_root) if crop_root is not None else None,
        "items": items,
        "counts": dict(sorted(counts.items())),
        "skipped": dict(sorted(skipped.items())),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


def write_annotation_crop(
    image_path: Path,
    crop_root: Path,
    annotation: dict[str, Any],
    use_segmentation_mask: bool = True,
) -> dict[str, Any]:
    crop_root.mkdir(parents=True, exist_ok=True)
    bbox = annotation["bbox"]
    x, y, width, height = [float(value) for value in bbox]
    with Image.open(image_path) as image:
        left = max(0, int(round(x)))
        top = max(0, int(round(y)))
        right = min(image.width, int(round(x + width)))
        bottom = min(image.height, int(round(y + height)))
        rgb = image.convert("RGB")
        mask = annotation_mask(annotation, image.size) if use_segmentation_mask else None
        crop = rgb.crop((left, top, right, bottom))
        mask_area_ratio = None
        if mask is not None:
            mask_crop = mask.crop((left, top, right, bottom))
            mask_area_ratio = mask_pixel_ratio(mask_crop)
            crop = composite_neutral_background(crop, mask_crop)
        crop_path = crop_root / f"{annotation.get('image_id')}_{annotation.get('id')}.jpg"
        crop.save(crop_path, format="JPEG", quality=94)
        quality = crop_quality_metadata(crop.size, mask_area_ratio)
        return {
            "file": crop_path,
            "quality": quality,
        }


def normalize_category_name(value: str) -> str:
    return value.strip().lower().replace("_", "-")


def is_valid_bbox(value: Any) -> bool:
    if not isinstance(value, list) or len(value) != 4:
        return False
    try:
        _, _, width, height = [float(item) for item in value]
    except (TypeError, ValueError):
        return False
    return width > 1 and height > 1


def annotation_mask(annotation: dict[str, Any], image_size: tuple[int, int]) -> Image.Image | None:
    segmentation = annotation.get("segmentation")
    if not isinstance(segmentation, list):
        return None

    mask = Image.new("L", image_size, 0)
    draw = ImageDraw.Draw(mask)
    drawn = False
    for polygon in segmentation:
        if not isinstance(polygon, list) or len(polygon) < 6:
            continue
        points = []
        for index in range(0, len(polygon) - 1, 2):
            try:
                points.append((float(polygon[index]), float(polygon[index + 1])))
            except (TypeError, ValueError):
                points = []
                break
        if len(points) >= 3:
            draw.polygon(points, fill=255)
            drawn = True
    return mask if drawn else None


def composite_neutral_background(crop: Image.Image, mask: Image.Image) -> Image.Image:
    background = Image.new("RGB", crop.size, (244, 244, 244))
    return Image.composite(crop.convert("RGB"), background, mask.convert("L"))


def mask_pixel_ratio(mask: Image.Image) -> float:
    pixels = mask.convert("L")
    width, height = pixels.size
    if width == 0 or height == 0:
        return 0.0
    data = pixels.point(lambda value: 255 if value > 0 else 0)
    nonzero = int(sum(data.histogram()[1:]))
    return round(nonzero / float(width * height), 4)


def crop_quality_metadata(size: tuple[int, int], mask_area_ratio: float | None) -> dict[str, Any]:
    width, height = size
    short_side = min(width, height)
    aspect_ratio = round(max(width, height) / float(max(1, short_side)), 4)
    flags = []
    if short_side < 48:
        flags.append("crop_short_side_below_48")
    if aspect_ratio > 6.0:
        flags.append("extreme_crop_aspect_ratio")
    if mask_area_ratio is not None and mask_area_ratio < 0.18:
        flags.append("low_mask_coverage")
    return {
        "crop_width": width,
        "crop_height": height,
        "crop_short_side": short_side,
        "crop_aspect_ratio": aspect_ratio,
        "mask_area_ratio": mask_area_ratio,
        "crop_quality_flags": flags,
    }


def crop_quality_skip_reason(
    quality: dict[str, Any],
    min_crop_short_side: int | None,
    min_mask_area_ratio: float | None,
) -> str | None:
    crop_short_side = quality.get("crop_short_side")
    if min_crop_short_side is not None and isinstance(crop_short_side, int) and crop_short_side < min_crop_short_side:
        return "crop_short_side_below_threshold"

    mask_area_ratio = quality.get("mask_area_ratio")
    if (
        min_mask_area_ratio is not None
        and isinstance(mask_area_ratio, (int, float))
        and float(mask_area_ratio) < min_mask_area_ratio
    ):
        return "mask_area_ratio_below_threshold"
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a local Fashionpedia recognition evaluation manifest.")
    parser.add_argument("--annotations", required=True, type=Path)
    parser.add_argument("--image-root", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--crop-root", type=Path)
    parser.add_argument("--max-per-category", type=int)
    parser.add_argument("--allow-missing-images", action="store_true")
    parser.add_argument("--no-segmentation-mask", action="store_true")
    parser.add_argument("--min-crop-short-side", type=int)
    parser.add_argument("--min-mask-area-ratio", type=float)
    args = parser.parse_args()

    report = build_manifest(
        annotations_path=args.annotations,
        image_root=args.image_root,
        output_path=args.output,
        crop_root=args.crop_root,
        max_per_category=args.max_per_category,
        allow_missing_images=args.allow_missing_images,
        use_segmentation_mask=not args.no_segmentation_mask,
        min_crop_short_side=args.min_crop_short_side,
        min_mask_area_ratio=args.min_mask_area_ratio,
    )
    print(json.dumps({
        "items": len(report["items"]),
        "counts": report["counts"],
        "skipped": report["skipped"],
        "output": str(args.output),
    }, ensure_ascii=False, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
