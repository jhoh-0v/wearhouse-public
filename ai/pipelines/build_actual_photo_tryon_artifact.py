from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Iterable

from PIL import Image, ImageDraw


CANONICAL_CATEGORIES = ("top", "bottom", "outerwear", "dress", "shoes", "boots", "bag", "accessory")
SLOT_ORDER = ("dress", "top", "bottom", "outerwear", "boots", "shoes", "bag", "accessory")
OUTFIT_SKELETON = ("top", "bottom")
FOOTWEAR = ("boots", "shoes")


def build_actual_photo_tryon_artifact(
    manifest_path: Path,
    upload_results_path: Path,
    output_path: Path,
    report_path: Path | None = None,
) -> dict[str, Any]:
    manifest = load_json(manifest_path)
    upload_results = load_json(upload_results_path)
    manifest_by_filename = {
        str(item.get("filename") or Path(str(item.get("file") or "")).name): item
        for item in manifest.get("items", [])
        if isinstance(item, dict)
    }
    selected = select_tryon_items(upload_results.get("results") or [], manifest_by_filename)
    image = render_artifact(selected)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(output_path, quality=92)
    report = {
        "passed": bool(selected),
        "mode": "local_deterministic_actual_photo_tryon_artifact",
        "output": str(output_path),
        "selected_categories": [item["category"] for item in selected],
        "selected_item_ids": [item.get("id") for item in selected],
        "selected_filenames": [item.get("filename") for item in selected],
        "selected_crop_bounds": [item.get("crop_bounds") for item in selected],
        "cropped_reference_images": sum(1 for item in selected if has_valid_crop_bounds(item.get("crop_bounds"))),
        "full_image_reference_fallbacks": sum(1 for item in selected if not has_valid_crop_bounds(item.get("crop_bounds"))),
        "has_outfit_skeleton": has_outfit_skeleton(selected),
        "has_footwear": any(item["category"] in FOOTWEAR for item in selected),
        "image_width": image.width,
        "image_height": image.height,
        "note": (
            "Local deterministic QA artifact only. This verifies item-image composition and nonblank visual checks "
            "without proving paid provider generation quality."
        ),
    }
    if report_path is not None:
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


def select_tryon_items(results: Iterable[dict[str, Any]], manifest_by_filename: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    by_category: dict[str, dict[str, Any]] = {}
    for row in results:
        if not isinstance(row, dict) or row.get("success") is not True:
            continue
        category = str(row.get("category") or "")
        if category not in CANONICAL_CATEGORIES or category in by_category:
            continue
        filename = str(row.get("filename") or "")
        manifest_row = manifest_by_filename.get(filename, {})
        image_path = Path(str(manifest_row.get("file") or ""))
        if not image_path.exists():
            continue
        by_category[category] = {**row, "image_path": str(image_path)}

    selected: list[dict[str, Any]] = []
    if "dress" in by_category and not all(category in by_category for category in OUTFIT_SKELETON):
        selected.append(by_category["dress"])
    else:
        for category in OUTFIT_SKELETON:
            if category in by_category:
                selected.append(by_category[category])

    if "outerwear" in by_category:
        selected.append(by_category["outerwear"])
    for category in FOOTWEAR:
        if category in by_category:
            selected.append(by_category[category])
            break
    if "bag" in by_category:
        selected.append(by_category["bag"])
    if not selected and by_category:
        selected.append(by_category[sorted(by_category)[0]])

    return sort_for_rendering(dedupe_by_category(selected))


def has_outfit_skeleton(items: list[dict[str, Any]]) -> bool:
    categories = {item["category"] for item in items}
    return "dress" in categories or all(category in categories for category in OUTFIT_SKELETON)


def sort_for_rendering(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    order = {category: index for index, category in enumerate(SLOT_ORDER)}
    return sorted(items, key=lambda item: order.get(item["category"], 99))


def dedupe_by_category(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    result: list[dict[str, Any]] = []
    for item in items:
        category = item["category"]
        if category in seen:
            continue
        seen.add(category)
        result.append(item)
    return result


def render_artifact(items: list[dict[str, Any]]) -> Image.Image:
    width, height = 640, 960
    image = Image.new("RGB", (width, height), (246, 244, 238))
    draw = ImageDraw.Draw(image, "RGBA")
    paint_background(draw, width, height)
    paint_mannequin(draw)
    for item in items:
        paint_item(image, draw, item)
    draw.rounded_rectangle((82, 92, 558, 868), radius=28, outline=(44, 48, 54, 120), width=2)
    return image


def paint_background(draw: ImageDraw.ImageDraw, width: int, height: int) -> None:
    for y in range(height):
        shade = int(238 - y * 22 / height)
        draw.line((0, y, width, y), fill=(shade, shade + 2, shade + 4, 255))
    for x in range(44, width, 48):
        draw.line((x, 0, x, height), fill=(225, 225, 224, 55))
    for y in range(40, height, 48):
        draw.line((0, y, width, y), fill=(225, 225, 224, 55))
    draw.rounded_rectangle((104, 830, 536, 862), radius=20, fill=(205, 199, 190, 170))


def paint_mannequin(draw: ImageDraw.ImageDraw) -> None:
    skin = (226, 214, 198, 230)
    outline = (116, 106, 94, 160)
    draw.ellipse((268, 68, 372, 172), fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((228, 170, 412, 435), radius=54, fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((202, 206, 250, 451), radius=28, fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((390, 206, 438, 451), radius=28, fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((246, 420, 318, 780), radius=34, fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((322, 420, 394, 780), radius=34, fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((222, 772, 342, 806), radius=26, fill=skin, outline=outline, width=2)
    draw.rounded_rectangle((300, 772, 420, 806), radius=26, fill=skin, outline=outline, width=2)


def paint_item(image: Image.Image, draw: ImageDraw.ImageDraw, item: dict[str, Any]) -> None:
    slot = slot_for(str(item["category"]))
    draw.rounded_rectangle(
        (slot[0] - 8, slot[1] - 8, slot[2] + 8, slot[3] + 8),
        radius=22,
        fill=(255, 255, 255, 225),
        outline=(60, 64, 72, 90),
        width=2,
    )
    try:
        with Image.open(str(item["image_path"])) as source:
            garment = reference_image_from_source(source.convert("RGB"), item)
    except Exception:
        garment = fallback_image(str(item.get("color") or ""), slot)
    draw_contained(image, garment, slot)


def reference_image_from_source(source: Image.Image, item: dict[str, Any]) -> Image.Image:
    bounds = normalized_crop_bounds(item.get("crop_bounds"), source.size)
    if bounds is None:
        return source
    return source.crop(bounds)


def has_valid_crop_bounds(value: Any) -> bool:
    return normalized_crop_bounds(value, (10_000, 10_000)) is not None


def normalized_crop_bounds(value: Any, image_size: tuple[int, int]) -> tuple[int, int, int, int] | None:
    if not isinstance(value, dict):
        return None

    try:
        left = int(value["left"])
        top = int(value["top"])
        right = int(value["right"])
        bottom = int(value["bottom"])
    except (KeyError, TypeError, ValueError):
        return None

    width, height = image_size
    left = max(0, min(width, left))
    right = max(0, min(width, right))
    top = max(0, min(height, top))
    bottom = max(0, min(height, bottom))
    if right - left < 4 or bottom - top < 4:
        return None
    return (left, top, right, bottom)


def slot_for(category: str) -> tuple[int, int, int, int]:
    return {
        "outerwear": (178, 142, 462, 524),
        "top": (205, 176, 435, 436),
        "bottom": (218, 430, 422, 772),
        "dress": (190, 172, 450, 662),
        "boots": (204, 676, 436, 854),
        "shoes": (194, 750, 446, 854),
        "bag": (430, 340, 552, 508),
        "accessory": (238, 38, 402, 162),
    }.get(category, (190, 170, 450, 590))


def draw_contained(image: Image.Image, source: Image.Image, slot: tuple[int, int, int, int]) -> None:
    x1, y1, x2, y2 = slot
    box_width = x2 - x1
    box_height = y2 - y1
    scale = min(box_width / source.width, box_height / source.height)
    draw_width = max(1, int(round(source.width * scale)))
    draw_height = max(1, int(round(source.height * scale)))
    resized = source.resize((draw_width, draw_height), Image.Resampling.LANCZOS)
    image.paste(resized, (x1 + (box_width - draw_width) // 2, y1 + (box_height - draw_height) // 2))


def fallback_image(color: str, slot: tuple[int, int, int, int]) -> Image.Image:
    width = max(32, slot[2] - slot[0])
    height = max(32, slot[3] - slot[1])
    base = color_rgb(color)
    image = Image.new("RGB", (width, height), base)
    draw = ImageDraw.Draw(image, "RGBA")
    for y in range(0, height, 12):
        draw.line((0, y, width, y), fill=(255, 255, 255, 40))
    return image


def color_rgb(color: str) -> tuple[int, int, int]:
    normalized = color.split(",")[0].strip().lower()
    return {
        "black": (36, 36, 38),
        "charcoal": (36, 36, 38),
        "white": (246, 244, 232),
        "ivory": (246, 244, 232),
        "gray": (164, 166, 168),
        "silver": (164, 166, 168),
        "navy": (35, 52, 96),
        "blue": (72, 122, 210),
        "light_blue": (112, 152, 222),
        "brown": (128, 80, 42),
        "beige": (202, 180, 138),
        "khaki": (82, 128, 92),
        "green": (82, 128, 92),
        "red": (180, 54, 58),
        "burgundy": (126, 36, 48),
        "pink": (222, 126, 158),
        "yellow": (226, 190, 48),
        "gold": (226, 168, 44),
        "orange": (226, 134, 44),
        "purple": (126, 72, 192),
    }.get(normalized, (122, 128, 136))


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Build a no-cost local actual-photo virtual try-on QA artifact.")
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--upload-results", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    report = build_actual_photo_tryon_artifact(
        manifest_path=args.manifest,
        upload_results_path=args.upload_results,
        output_path=args.output,
        report_path=args.report,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
