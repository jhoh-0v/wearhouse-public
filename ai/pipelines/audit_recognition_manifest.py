from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path
from typing import Any

from ai.inference.clothing_category_classifier import CANONICAL_CATEGORIES


DEFAULT_MIN_SAMPLES_PER_CATEGORY = 50
DEFAULT_MIN_CROP_SHORT_SIDE = 48
DEFAULT_MIN_MASK_AREA_RATIO = 0.18


def load_manifest_items(path: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)], {}
    if not isinstance(payload, dict):
        return [], {}
    raw_items = payload.get("items", [])
    items = [item for item in raw_items if isinstance(item, dict)] if isinstance(raw_items, list) else []
    return items, payload


def audit_manifest(
    manifest_path: Path,
    min_samples_per_category: int = DEFAULT_MIN_SAMPLES_PER_CATEGORY,
    required_categories: tuple[str, ...] = CANONICAL_CATEGORIES,
    allow_missing_categories: tuple[str, ...] = (),
    check_files: bool = True,
    require_source_license: bool = True,
    min_crop_short_side: int = DEFAULT_MIN_CROP_SHORT_SIDE,
    min_mask_area_ratio: float = DEFAULT_MIN_MASK_AREA_RATIO,
) -> dict[str, Any]:
    items, payload = load_manifest_items(manifest_path)
    findings: list[dict[str, Any]] = []
    canonical_set = set(CANONICAL_CATEGORIES)
    required_set = set(required_categories)
    allowed_missing_set = set(allow_missing_categories)

    invalid_required = sorted(required_set - canonical_set)
    invalid_allowed_missing = sorted(allowed_missing_set - canonical_set)
    for category in invalid_required:
        findings.append({
            "severity": "error",
            "code": "invalid_required_category",
            "category": category,
            "message": f"{category} is not a canonical Recognition Core v1 category.",
        })
    for category in invalid_allowed_missing:
        findings.append({
            "severity": "error",
            "code": "invalid_allowed_missing_category",
            "category": category,
            "message": f"{category} is not a canonical Recognition Core v1 category.",
        })

    if not items:
        findings.append({
            "severity": "error",
            "code": "empty_manifest",
            "message": "Manifest has no auditable recognition items.",
        })

    counts: Counter[str] = Counter()
    source_counts: Counter[str] = Counter()
    license_counts: Counter[str] = Counter()
    missing_file_rows: list[dict[str, Any]] = []
    missing_file_path_count = 0
    invalid_category_rows: list[dict[str, Any]] = []
    missing_license_count = 0
    small_crop_rows: list[dict[str, Any]] = []
    low_mask_coverage_rows: list[dict[str, Any]] = []
    crop_quality_flag_counts: Counter[str] = Counter()
    subtype_expected_count = 0
    tryon_slot_expected_count = 0
    item_keys: Counter[str] = Counter()
    file_paths: Counter[str] = Counter()

    top_level_source = as_text(payload.get("source"))
    top_level_license = as_text(payload.get("source_license"))

    for index, item in enumerate(items):
        expected_category = as_text(item.get("expected_category") or item.get("category"))
        file_value = as_text(item.get("file") or item.get("image_path") or item.get("path"))
        source = as_text(item.get("source")) or top_level_source or "unspecified"
        source_license = as_text(item.get("source_license")) or top_level_license

        source_counts[source] += 1
        if source_license:
            license_counts[source_license] += 1
        elif require_source_license:
            missing_license_count += 1

        if expected_category in canonical_set:
            counts[expected_category] += 1
        else:
            invalid_category_rows.append({
                "index": index,
                "file": file_value,
                "expected_category": expected_category,
            })

        if not file_value:
            missing_file_path_count += 1
        else:
            resolved_path = resolve_manifest_file(file_value, manifest_path)
            file_paths[str(resolved_path)] += 1
            if check_files and not resolved_path.exists():
                missing_file_rows.append({
                    "index": index,
                    "file": file_value,
                    "resolved_file": str(resolved_path),
                })
            if check_files and resolved_path.exists():
                width, height = read_image_size(resolved_path)
                short_side = min(width, height)
                if min_crop_short_side > 0 and short_side < min_crop_short_side:
                    small_crop_rows.append({
                        "index": index,
                        "file": file_value,
                        "width": width,
                        "height": height,
                        "short_side": short_side,
                    })

        if as_text(item.get("expected_subtype")):
            subtype_expected_count += 1
        if as_text(item.get("expected_tryon_slot") or item.get("expected_tryon_slot_hint")):
            tryon_slot_expected_count += 1

        for flag in item.get("crop_quality_flags", []):
            if isinstance(flag, str) and flag:
                crop_quality_flag_counts[flag] += 1
        mask_area_ratio = as_float(item.get("mask_area_ratio"))
        if mask_area_ratio is not None and mask_area_ratio < min_mask_area_ratio:
            low_mask_coverage_rows.append({
                "index": index,
                "file": file_value,
                "expected_category": expected_category,
                "mask_area_ratio": mask_area_ratio,
            })

        item_keys[manifest_item_key(index, item, file_value, expected_category)] += 1

    if invalid_category_rows:
        findings.append({
            "severity": "error",
            "code": "invalid_expected_category",
            "count": len(invalid_category_rows),
            "examples": invalid_category_rows[:10],
            "message": f"{len(invalid_category_rows)} items use categories outside Recognition Core v1.",
        })

    if missing_file_path_count:
        findings.append({
            "severity": "error",
            "code": "missing_file_path",
            "count": missing_file_path_count,
            "message": f"{missing_file_path_count} items do not declare a local image file path.",
        })

    if missing_file_rows:
        findings.append({
            "severity": "error",
            "code": "missing_image_file",
            "count": len(missing_file_rows),
            "examples": missing_file_rows[:10],
            "message": f"{len(missing_file_rows)} manifest image files do not exist locally.",
        })

    if missing_license_count:
        findings.append({
            "severity": "error",
            "code": "missing_source_license",
            "count": missing_license_count,
            "message": f"{missing_license_count} items do not include source license context.",
        })

    if small_crop_rows:
        findings.append({
            "severity": "error",
            "code": "crop_too_small_for_quality_gate",
            "count": len(small_crop_rows),
            "examples": small_crop_rows[:10],
            "message": f"{len(small_crop_rows)} crops have a short side below {min_crop_short_side}px.",
        })

    if low_mask_coverage_rows:
        findings.append({
            "severity": "warning",
            "code": "low_mask_coverage",
            "count": len(low_mask_coverage_rows),
            "examples": low_mask_coverage_rows[:10],
            "message": f"{len(low_mask_coverage_rows)} crops have mask coverage below {min_mask_area_ratio:.2f}.",
        })

    duplicate_item_keys = duplicate_counts(item_keys)
    if duplicate_item_keys:
        findings.append({
            "severity": "error",
            "code": "duplicate_manifest_item",
            "count": sum(duplicate_item_keys.values()),
            "examples": dict(list(duplicate_item_keys.items())[:10]),
            "message": "Manifest contains duplicate item identities.",
        })

    duplicate_files = duplicate_counts(file_paths)
    if duplicate_files:
        findings.append({
            "severity": "warning",
            "code": "duplicate_image_path",
            "count": sum(duplicate_files.values()),
            "examples": dict(list(duplicate_files.items())[:10]),
            "message": "Multiple manifest rows point to the same image path. This is valid only when each row has a distinct item crop or bbox.",
        })

    for category in sorted(required_set & canonical_set):
        count = counts.get(category, 0)
        if count == 0 and category in allowed_missing_set:
            findings.append({
                "severity": "warning",
                "code": "allowed_missing_category",
                "category": category,
                "message": f"{category} has no samples and was explicitly allowed to be missing.",
            })
            continue
        if count < min_samples_per_category:
            findings.append({
                "severity": "error",
                "code": "insufficient_category_samples",
                "category": category,
                "message": f"{category} has {count} samples; requires at least {min_samples_per_category}.",
            })

    valid_total = sum(counts.values())
    if valid_total > 0 and subtype_expected_count == 0:
        findings.append({
            "severity": "warning",
            "code": "missing_subtype_expectations",
            "message": "No items include expected_subtype, so fine-grained recognition quality cannot be audited.",
        })
    if valid_total > 0 and tryon_slot_expected_count == 0:
        findings.append({
            "severity": "warning",
            "code": "missing_tryon_slot_expectations",
            "message": "No items include expected_tryon_slot, so virtual try-on readiness cannot be audited.",
        })

    has_error = any(finding.get("severity") == "error" for finding in findings)
    return {
        "passed": not has_error,
        "manifest": str(manifest_path),
        "total_items": len(items),
        "valid_items": valid_total,
        "thresholds": {
            "min_samples_per_category": min_samples_per_category,
            "required_categories": sorted(required_set),
            "allow_missing_categories": sorted(allowed_missing_set),
            "check_files": check_files,
            "require_source_license": require_source_license,
            "min_crop_short_side": min_crop_short_side,
            "min_mask_area_ratio": min_mask_area_ratio,
        },
        "counts": {category: counts.get(category, 0) for category in CANONICAL_CATEGORIES},
        "source_counts": dict(sorted(source_counts.items())),
        "license_counts": dict(sorted(license_counts.items())),
        "subtype": {
            "expected_items": subtype_expected_count,
            "coverage": round(subtype_expected_count / valid_total, 4) if valid_total else 0.0,
        },
        "tryon_slot": {
            "expected_items": tryon_slot_expected_count,
            "coverage": round(tryon_slot_expected_count / valid_total, 4) if valid_total else 0.0,
        },
        "duplicates": {
            "item_keys": dict(list(duplicate_item_keys.items())[:25]),
            "image_paths": dict(list(duplicate_files.items())[:25]),
        },
        "crop_quality_flag_counts": dict(sorted(crop_quality_flag_counts.items())),
        "findings": findings,
    }


def as_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def as_float(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def read_image_size(path: Path) -> tuple[int, int]:
    from PIL import Image

    with Image.open(path) as image:
        return image.size


def resolve_manifest_file(value: str, manifest_path: Path) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    if path.exists():
        return path
    return manifest_path.parent / path


def manifest_item_key(index: int, item: dict[str, Any], file_value: str, expected_category: str) -> str:
    source = as_text(item.get("source"))
    annotation_id = as_text(item.get("source_annotation_id"))
    if source and annotation_id:
        return f"source_annotation:{source}:{annotation_id}"
    bbox = item.get("bbox")
    if file_value and expected_category and bbox is not None:
        return f"file_bbox:{expected_category}:{file_value}:{json.dumps(bbox, sort_keys=True)}"
    if file_value and expected_category:
        return f"file_category:{expected_category}:{file_value}"
    return f"row:{index}"


def duplicate_counts(counter: Counter[str]) -> dict[str, int]:
    return {key: count for key, count in sorted(counter.items()) if count > 1}


def parse_csv_values(values: list[str]) -> tuple[str, ...]:
    parsed: list[str] = []
    for value in values:
        parsed.extend(part.strip() for part in value.split(",") if part.strip())
    return tuple(dict.fromkeys(parsed))


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit a WearHouse recognition evaluation manifest without model inference.")
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--min-samples-per-category", type=int, default=DEFAULT_MIN_SAMPLES_PER_CATEGORY)
    parser.add_argument(
        "--required-category",
        action="append",
        default=[],
        help="Canonical category that must be covered. Defaults to all canonical categories when omitted.",
    )
    parser.add_argument(
        "--allow-missing-category",
        action="append",
        default=[],
        help="Canonical category that may be absent from this manifest.",
    )
    parser.add_argument("--skip-file-check", action="store_true")
    parser.add_argument("--allow-missing-license", action="store_true")
    parser.add_argument("--min-crop-short-side", type=int, default=DEFAULT_MIN_CROP_SHORT_SIDE)
    parser.add_argument("--min-mask-area-ratio", type=float, default=DEFAULT_MIN_MASK_AREA_RATIO)
    args = parser.parse_args()

    required_categories = (
        parse_csv_values(args.required_category)
        if args.required_category
        else CANONICAL_CATEGORIES
    )
    report = audit_manifest(
        manifest_path=args.manifest,
        min_samples_per_category=args.min_samples_per_category,
        required_categories=required_categories,
        allow_missing_categories=parse_csv_values(args.allow_missing_category),
        check_files=not args.skip_file_check,
        require_source_license=not args.allow_missing_license,
        min_crop_short_side=args.min_crop_short_side,
        min_mask_area_ratio=args.min_mask_area_ratio,
    )
    encoded = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
