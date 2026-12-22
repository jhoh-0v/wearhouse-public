from __future__ import annotations

import argparse
import csv
import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image


SOURCE_NAME = "open_images_v7"
SOURCE_LICENSE_NOTE = "annotations_cc_by_4_0_images_listed_cc_by_2_0_verify_image_license_before_redistribution"

BOOT_DISPLAY_NAMES = {"boot"}
PERSON_CONTEXT_DISPLAY_NAMES = {"person", "man", "woman", "boy", "girl", "human body"}
IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png")


@dataclass(frozen=True)
class NormalizedBox:
    image_id: str
    label_name: str
    display_name: str
    xmin: float
    xmax: float
    ymin: float
    ymax: float
    attributes: dict[str, Any]


@dataclass(frozen=True)
class PixelBox:
    left: int
    top: int
    right: int
    bottom: int

    @property
    def width(self) -> int:
        return self.right - self.left

    @property
    def height(self) -> int:
        return self.bottom - self.top


def build_manifest(
    class_descriptions_csv: Path,
    bbox_csv: Path,
    image_root: Path,
    output_path: Path,
    crop_root: Path | None = None,
    max_examples: int | None = None,
    require_person_context: bool = True,
    allow_missing_images: bool = False,
    min_crop_short_side: int | None = 32,
) -> dict[str, Any]:
    class_names = load_class_descriptions(class_descriptions_csv)
    target_label_names = label_names_for_display_names(class_names, BOOT_DISPLAY_NAMES)
    person_label_names = label_names_for_display_names(class_names, PERSON_CONTEXT_DISPLAY_NAMES)
    if not target_label_names:
        raise ValueError("No Open Images Boot class label found in class descriptions.")

    boxes_by_image = load_relevant_boxes(
        bbox_csv=bbox_csv,
        class_names=class_names,
        target_label_names=target_label_names,
        person_label_names=person_label_names,
    )

    counts: Counter[str] = Counter()
    skipped: Counter[str] = Counter()
    items: list[dict[str, Any]] = []
    for image_id in sorted(boxes_by_image):
        group = boxes_by_image[image_id]
        image_path = resolve_image_path(image_root, image_id)
        if image_path is None:
            skipped["missing_image_file"] += len(group["target"])
            if not allow_missing_images:
                continue

        image_size = (0, 0)
        if image_path is not None:
            with Image.open(image_path) as image:
                image_size = image.size

        for box in group["target"]:
            if max_examples is not None and counts["boots"] >= max_examples:
                break
            person_context = best_person_context(box, group["person"])
            if require_person_context and person_context is None:
                skipped["no_person_context"] += 1
                continue
            if image_path is None:
                item = manifest_item(box, None, None, person_context)
            else:
                pixel_box = to_pixel_box(box, image_size)
                quality = crop_quality_metadata(pixel_box)
                if min_crop_short_side is not None and quality["crop_short_side"] < min_crop_short_side:
                    skipped["crop_short_side_below_threshold"] += 1
                    continue
                file_path = write_crop(image_path, crop_root, image_id, box, pixel_box) if crop_root is not None else image_path
                item = manifest_item(box, image_path, pixel_box, person_context)
                item["file"] = str(file_path)
                item.update(quality)
            items.append(item)
            counts["boots"] += 1

    report = {
        "source": SOURCE_NAME,
        "source_license": SOURCE_LICENSE_NOTE,
        "class_descriptions_csv": str(class_descriptions_csv),
        "bbox_csv": str(bbox_csv),
        "image_root": str(image_root),
        "crop_root": str(crop_root) if crop_root is not None else None,
        "items": items,
        "counts": dict(sorted(counts.items())),
        "skipped": dict(sorted(skipped.items())),
        "target_labels": sorted(target_label_names),
        "person_context_labels": sorted(person_label_names),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


def load_class_descriptions(path: Path) -> dict[str, str]:
    rows = list(csv.reader(path.read_text(encoding="utf-8").splitlines()))
    if not rows:
        return {}

    first = [cell.strip().lower() for cell in rows[0]]
    has_header = "labelname" in first and any(cell in {"displayname", "name"} for cell in first)
    if has_header:
        with path.open("r", encoding="utf-8", newline="") as handle:
            reader = csv.DictReader(handle)
            return {
                str(row.get("LabelName") or row.get("labelname") or "").strip(): str(
                    row.get("DisplayName") or row.get("displayname") or row.get("Name") or row.get("name") or ""
                ).strip()
                for row in reader
                if str(row.get("LabelName") or row.get("labelname") or "").strip()
            }

    return {row[0].strip(): row[1].strip() for row in rows if len(row) >= 2 and row[0].strip()}


def label_names_for_display_names(class_names: dict[str, str], display_names: set[str]) -> set[str]:
    normalized_targets = {normalize_display_name(value) for value in display_names}
    return {
        label_name
        for label_name, display_name in class_names.items()
        if normalize_display_name(display_name) in normalized_targets
    }


def normalize_display_name(value: str) -> str:
    return value.strip().lower().replace("_", " ").replace("-", " ")


def load_relevant_boxes(
    bbox_csv: Path,
    class_names: dict[str, str],
    target_label_names: set[str],
    person_label_names: set[str],
) -> dict[str, dict[str, list[NormalizedBox]]]:
    boxes: dict[str, dict[str, list[NormalizedBox]]] = defaultdict(lambda: {"target": [], "person": []})
    with bbox_csv.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            label_name = str(row.get("LabelName", "")).strip()
            if label_name not in target_label_names and label_name not in person_label_names:
                continue
            box = normalized_box_from_row(row, class_names.get(label_name, label_name))
            if box is None:
                continue
            key = "target" if label_name in target_label_names else "person"
            boxes[box.image_id][key].append(box)
    return boxes


def normalized_box_from_row(row: dict[str, str], display_name: str) -> NormalizedBox | None:
    try:
        xmin = float(row["XMin"])
        xmax = float(row["XMax"])
        ymin = float(row["YMin"])
        ymax = float(row["YMax"])
    except (KeyError, TypeError, ValueError):
        return None
    if not (0.0 <= xmin < xmax <= 1.0 and 0.0 <= ymin < ymax <= 1.0):
        return None

    image_id = str(row.get("ImageID", "")).strip()
    label_name = str(row.get("LabelName", "")).strip()
    if not image_id or not label_name:
        return None

    return NormalizedBox(
        image_id=image_id,
        label_name=label_name,
        display_name=display_name,
        xmin=xmin,
        xmax=xmax,
        ymin=ymin,
        ymax=ymax,
        attributes={
            "is_occluded": row.get("IsOccluded"),
            "is_truncated": row.get("IsTruncated"),
            "is_group_of": row.get("IsGroupOf"),
            "is_depiction": row.get("IsDepiction"),
            "is_inside": row.get("IsInside"),
        },
    )


def resolve_image_path(image_root: Path, image_id: str) -> Path | None:
    candidates = [image_root / image_id, *(image_root / f"{image_id}{extension}" for extension in IMAGE_EXTENSIONS)]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def best_person_context(boot: NormalizedBox, people: list[NormalizedBox]) -> NormalizedBox | None:
    candidates = [person for person in people if is_likely_worn_by_person(boot, person)]
    if not candidates:
        return None
    return max(candidates, key=lambda person: person_context_score(boot, person))


def is_likely_worn_by_person(boot: NormalizedBox, person: NormalizedBox) -> bool:
    person_width = person.xmax - person.xmin
    person_height = person.ymax - person.ymin
    if person_width <= 0 or person_height <= 0:
        return False

    boot_center_x = (boot.xmin + boot.xmax) / 2.0
    boot_center_y = (boot.ymin + boot.ymax) / 2.0
    horizontal_margin = max(0.04, person_width * 0.20)
    lower_body_top = person.ymin + (person_height * 0.45)
    extended_bottom = person.ymax + max(0.03, person_height * 0.12)
    return (
        person.xmin - horizontal_margin <= boot_center_x <= person.xmax + horizontal_margin
        and lower_body_top <= boot_center_y <= extended_bottom
        and boot.ymin >= person.ymin + (person_height * 0.35)
    )


def person_context_score(boot: NormalizedBox, person: NormalizedBox) -> float:
    person_center_x = (person.xmin + person.xmax) / 2.0
    boot_center_x = (boot.xmin + boot.xmax) / 2.0
    person_height = max(0.001, person.ymax - person.ymin)
    lower_body_y = person.ymin + (person_height * 0.75)
    horizontal_distance = abs(person_center_x - boot_center_x)
    vertical_distance = abs(((boot.ymin + boot.ymax) / 2.0) - lower_body_y)
    return 1.0 - horizontal_distance - vertical_distance


def to_pixel_box(box: NormalizedBox, image_size: tuple[int, int]) -> PixelBox:
    width, height = image_size
    left = max(0, min(width, int(round(box.xmin * width))))
    right = max(0, min(width, int(round(box.xmax * width))))
    top = max(0, min(height, int(round(box.ymin * height))))
    bottom = max(0, min(height, int(round(box.ymax * height))))
    return PixelBox(left, top, right, bottom)


def write_crop(image_path: Path, crop_root: Path, image_id: str, box: NormalizedBox, pixel_box: PixelBox) -> Path:
    crop_root.mkdir(parents=True, exist_ok=True)
    with Image.open(image_path) as image:
        crop = image.convert("RGB").crop((pixel_box.left, pixel_box.top, pixel_box.right, pixel_box.bottom))
        crop_path = crop_root / f"{image_id}_{box.label_name.strip('/').replace('/', '_')}_{pixel_box.left}_{pixel_box.top}.jpg"
        crop.save(crop_path, format="JPEG", quality=94)
        return crop_path


def crop_quality_metadata(box: PixelBox) -> dict[str, Any]:
    short_side = min(box.width, box.height)
    aspect_ratio = round(max(box.width, box.height) / float(max(1, short_side)), 4)
    flags = []
    if short_side < 32:
        flags.append("crop_short_side_below_32")
    if aspect_ratio > 6.0:
        flags.append("extreme_crop_aspect_ratio")
    return {
        "crop_width": box.width,
        "crop_height": box.height,
        "crop_short_side": short_side,
        "crop_aspect_ratio": aspect_ratio,
        "mask_area_ratio": None,
        "crop_quality_flags": flags,
    }


def manifest_item(
    box: NormalizedBox,
    image_path: Path | None,
    pixel_box: PixelBox | None,
    person_context: NormalizedBox | None,
) -> dict[str, Any]:
    bbox = [pixel_box.left, pixel_box.top, pixel_box.width, pixel_box.height] if pixel_box is not None else None
    item = {
        "file": str(image_path) if image_path is not None else "",
        "original_file": str(image_path) if image_path is not None else "",
        "expected_category": "boots",
        "expected_subtype": "ankle_boot",
        "expected_tryon_slot": "footwear_high_shaft",
        "source": SOURCE_NAME,
        "source_license": SOURCE_LICENSE_NOTE,
        "source_image_id": box.image_id,
        "source_file_name": f"{box.image_id}.jpg",
        "source_annotation_id": f"{box.image_id}:{box.label_name}:{box.xmin:.6f}:{box.ymin:.6f}:{box.xmax:.6f}:{box.ymax:.6f}",
        "source_category": box.display_name,
        "source_bbox_normalized": {
            "xmin": box.xmin,
            "xmax": box.xmax,
            "ymin": box.ymin,
            "ymax": box.ymax,
        },
        "source_attributes": box.attributes,
        "person_context": person_context is not None,
    }
    if bbox is not None:
        item["bbox"] = bbox
    if person_context is not None:
        item["person_context_bbox_normalized"] = {
            "xmin": person_context.xmin,
            "xmax": person_context.xmax,
            "ymin": person_context.ymin,
            "ymax": person_context.ymax,
        }
        item["person_context_category"] = person_context.display_name
    return item


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a local Open Images boots recognition/detection manifest.")
    parser.add_argument("--class-descriptions-csv", required=True, type=Path)
    parser.add_argument("--bbox-csv", required=True, type=Path)
    parser.add_argument("--image-root", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--crop-root", type=Path)
    parser.add_argument("--max-examples", type=int)
    parser.add_argument("--allow-product-shots", action="store_true")
    parser.add_argument("--allow-missing-images", action="store_true")
    parser.add_argument("--min-crop-short-side", type=int, default=32)
    args = parser.parse_args()

    report = build_manifest(
        class_descriptions_csv=args.class_descriptions_csv,
        bbox_csv=args.bbox_csv,
        image_root=args.image_root,
        output_path=args.output,
        crop_root=args.crop_root,
        max_examples=args.max_examples,
        require_person_context=not args.allow_product_shots,
        allow_missing_images=args.allow_missing_images,
        min_crop_short_side=args.min_crop_short_side,
    )
    print(json.dumps({"items": len(report["items"]), "counts": report["counts"], "skipped": report["skipped"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
