from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any

from PIL import Image


CANONICAL_CATEGORIES = ("top", "bottom", "outerwear", "dress", "shoes", "boots", "bag", "accessory")
BLOCKING_QUALITY_FLAGS = {
    "boot_reference_too_small_for_shaft_preservation": (
        "footwear_shaft_detail_insufficient",
        "ask_user_for_full_footwear_reference_preserving_shaft_height",
    ),
    "source_crop_may_be_truncated": (
        "source_crop_truncated",
        "ask_user_for_full_item_photo_or_manual_recrop",
    ),
    "garment_may_be_partial": (
        "garment_may_be_partial",
        "use_product_photo_or_generative_garment_completion",
    ),
    "very_low_visible_area": (
        "visible_garment_area_too_low",
        "ask_user_for_cleaner_product_photo",
    ),
}
PROVIDER_SAFE_REVIEW_FLAGS = {
    "crop_covers_most_of_image",
    "crop_touches_source_edge",
    "detector_no_detections",
    "low_segmentation_confidence",
    "resolved_category_recrop",
}
MIN_GENERAL_CROP_SIDE = 16
MIN_FOOTWEAR_CROP_HEIGHT = 28
MIN_FOOTWEAR_HEIGHT_RATIO = 0.22
MIN_CROP_AREA_RATIO = 0.015


def assess_actual_photo_crop_readiness(
    manifest: dict[str, Any],
    upload_results: dict[str, Any],
    findings: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    findings = findings if findings is not None else []
    manifest_by_filename = {
        str(item.get("filename") or Path(str(item.get("file") or "")).name): item
        for item in manifest.get("items", [])
        if isinstance(item, dict)
    }
    rows = [
        assess_row(row, manifest_by_filename.get(str(row.get("filename") or "")))
        for row in upload_results.get("results", [])
        if isinstance(row, dict)
    ]
    blocked = [row for row in rows if row["readiness"] == "blocked"]
    ready = [row for row in rows if row["readiness"] == "ready"]
    review = [row for row in rows if row["readiness"] == "review"]
    dispatch_counts = Counter(row["provider_dispatch"] for row in rows)
    by_category = by_category_summary(rows)

    if not rows:
        findings.append(error("actual_photo_crop_readiness_missing_rows", "actual-photo crop readiness has no rows."))
    if blocked:
        filenames = [str(row.get("filename")) for row in blocked[:10]]
        findings.append(error(
            "actual_photo_crop_readiness_blocked",
            f"{len(blocked)} crop rows are not try-on ready: {filenames}",
        ))

    return {
        "passed": bool(rows) and not blocked,
        "summary": {
            "rows": len(rows),
            "ready": len(ready),
            "review": len(review),
            "blocked": len(blocked),
            "provider_dispatch": {
                "send_to_provider": int(dispatch_counts.get("send_to_provider", 0)),
                "manual_review_required": int(dispatch_counts.get("manual_review_required", 0)),
                "blocked": int(dispatch_counts.get("blocked", 0)),
            },
        },
        "by_category": by_category,
        "rows": rows,
    }


def assess_row(row: dict[str, Any], manifest_row: dict[str, Any] | None) -> dict[str, Any]:
    category = str(row.get("category") or row.get("expected_category") or "")
    image_size = image_size_for(manifest_row)
    crop_bounds = normalized_crop_bounds(row.get("crop_bounds"), image_size)
    quality_flags = sorted({str(flag) for flag in row.get("quality_flags") or []})
    blocking_reasons: list[str] = []
    recommended_actions: list[str] = []
    review_flags: list[str] = []
    crop_metrics = empty_crop_metrics()

    if not row.get("success"):
        add_block(blocking_reasons, recommended_actions, "analysis_failed", "rerun_or_manual_review")
    if category not in CANONICAL_CATEGORIES:
        add_block(blocking_reasons, recommended_actions, "invalid_category", "manual_category_review")
    if manifest_row is None:
        review_flags.append("manifest_row_missing")

    if crop_bounds is None:
        add_block(blocking_reasons, recommended_actions, "crop_bounds_missing_or_invalid", "manual_recrop_required")
    else:
        crop_metrics = crop_metrics_for(crop_bounds, image_size)
        if crop_metrics["crop_width"] < MIN_GENERAL_CROP_SIDE or crop_metrics["crop_height"] < MIN_GENERAL_CROP_SIDE:
            add_block(blocking_reasons, recommended_actions, "crop_too_small", "ask_user_for_cleaner_product_photo")
        if crop_metrics["crop_area_ratio"] < MIN_CROP_AREA_RATIO:
            add_block(blocking_reasons, recommended_actions, "crop_area_too_low", "manual_recrop_required")
        if category in {"shoes", "boots"} and (
            crop_metrics["crop_height"] < MIN_FOOTWEAR_CROP_HEIGHT
            or crop_metrics["crop_height_ratio"] < MIN_FOOTWEAR_HEIGHT_RATIO
        ):
            add_block(
                blocking_reasons,
                recommended_actions,
                "footwear_crop_too_shallow",
                "ask_user_for_full_footwear_reference_preserving_shaft_height",
            )
        if crop_metrics["edge_touch_count"] >= 3 and crop_metrics["crop_area_ratio"] < 0.72:
            add_block(blocking_reasons, recommended_actions, "crop_touches_multiple_source_edges", "manual_recrop_required")
        elif crop_metrics["edge_touch_count"] > 0:
            review_flags.append("crop_touches_source_edge")

    for flag in quality_flags:
        mapped = BLOCKING_QUALITY_FLAGS.get(flag)
        if mapped is None:
            if flag in PROVIDER_SAFE_REVIEW_FLAGS:
                review_flags.append(flag)
            else:
                review_flags.append(f"unknown_quality_flag:{flag}")
            continue
        add_block(blocking_reasons, recommended_actions, mapped[0], mapped[1])

    readiness = "blocked" if blocking_reasons else "review" if review_flags else "ready"
    provider_dispatch = provider_dispatch_for(readiness, review_flags)
    return {
        "filename": row.get("filename"),
        "category": category,
        "expected_category": row.get("expected_category"),
        "readiness": readiness,
        "provider_dispatch": provider_dispatch,
        "blocking_reasons": blocking_reasons,
        "recommended_actions": recommended_actions if recommended_actions else ["send_to_provider"],
        "review_flags": sorted(set(review_flags)),
        "quality_flags": quality_flags,
        **crop_metrics,
    }


def by_category_summary(rows: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    by_category: dict[str, dict[str, int]] = {}
    for category in CANONICAL_CATEGORIES:
        category_rows = [row for row in rows if row.get("category") == category]
        counts = Counter(row["readiness"] for row in category_rows)
        dispatch_counts = Counter(row["provider_dispatch"] for row in category_rows)
        by_category[category] = {
            "rows": len(category_rows),
            "ready": int(counts.get("ready", 0)),
            "review": int(counts.get("review", 0)),
            "blocked": int(counts.get("blocked", 0)),
            "provider_send_to_provider": int(dispatch_counts.get("send_to_provider", 0)),
            "provider_manual_review_required": int(dispatch_counts.get("manual_review_required", 0)),
            "provider_blocked": int(dispatch_counts.get("blocked", 0)),
        }
    return by_category


def provider_dispatch_for(readiness: str, review_flags: list[str]) -> str:
    if readiness == "blocked":
        return "blocked"
    unsafe_review_flags = set(review_flags) - PROVIDER_SAFE_REVIEW_FLAGS
    if unsafe_review_flags:
        return "manual_review_required"
    return "send_to_provider"


def image_size_for(manifest_row: dict[str, Any] | None) -> tuple[int, int] | None:
    if not isinstance(manifest_row, dict):
        return None
    try:
        width = int(manifest_row.get("image_width") or 0)
        height = int(manifest_row.get("image_height") or 0)
    except (TypeError, ValueError):
        width = 0
        height = 0
    if width > 0 and height > 0:
        return (width, height)

    path = Path(str(manifest_row.get("file") or ""))
    if not path.exists():
        return None
    try:
        with Image.open(path) as image:
            return image.size
    except Exception:
        return None


def normalized_crop_bounds(value: Any, image_size: tuple[int, int] | None) -> tuple[int, int, int, int] | None:
    if not isinstance(value, dict):
        return None
    try:
        left = int(value["left"])
        top = int(value["top"])
        right = int(value["right"])
        bottom = int(value["bottom"])
    except (KeyError, TypeError, ValueError):
        return None

    if image_size is not None:
        width, height = image_size
        left = max(0, min(width, left))
        right = max(0, min(width, right))
        top = max(0, min(height, top))
        bottom = max(0, min(height, bottom))
    if right <= left or bottom <= top:
        return None
    return (left, top, right, bottom)


def crop_metrics_for(bounds: tuple[int, int, int, int], image_size: tuple[int, int] | None) -> dict[str, Any]:
    left, top, right, bottom = bounds
    crop_width = right - left
    crop_height = bottom - top
    metrics = {
        "crop_left": left,
        "crop_top": top,
        "crop_right": right,
        "crop_bottom": bottom,
        "crop_width": crop_width,
        "crop_height": crop_height,
        "crop_area_ratio": 0.0,
        "crop_height_ratio": 0.0,
        "edge_touch_count": 0,
    }
    if image_size is None:
        return metrics

    image_width, image_height = image_size
    image_area = max(1, image_width * image_height)
    edge_touch_count = int(left <= 0) + int(top <= 0) + int(right >= image_width) + int(bottom >= image_height)
    metrics.update({
        "crop_area_ratio": round((crop_width * crop_height) / float(image_area), 4),
        "crop_height_ratio": round(crop_height / float(max(1, image_height)), 4),
        "edge_touch_count": edge_touch_count,
    })
    return metrics


def empty_crop_metrics() -> dict[str, Any]:
    return {
        "crop_left": None,
        "crop_top": None,
        "crop_right": None,
        "crop_bottom": None,
        "crop_width": 0,
        "crop_height": 0,
        "crop_area_ratio": 0.0,
        "crop_height_ratio": 0.0,
        "edge_touch_count": 0,
    }


def add_block(reasons: list[str], actions: list[str], reason: str, action: str) -> None:
    if reason not in reasons:
        reasons.append(reason)
    if action not in actions:
        actions.append(action)


def error(code: str, message: str) -> dict[str, str]:
    return {"severity": "error", "code": code, "message": message}
