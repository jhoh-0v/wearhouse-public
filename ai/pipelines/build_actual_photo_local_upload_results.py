from __future__ import annotations

import argparse
import json
import uuid
from pathlib import Path
from typing import Any, Callable

from PIL import Image

from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline


AnalysisFn = Callable[[Path], dict[str, Any]]


def build_local_upload_results(
    manifest: dict[str, Any],
    analyze: AnalysisFn,
) -> dict[str, Any]:
    rows = []
    for index, item in enumerate(manifest.get("items", []), start=1):
        if not isinstance(item, dict):
            continue
        rows.append(analyze_manifest_item(index, item, analyze))

    success_count = sum(1 for row in rows if row.get("success"))
    return {
        "mode": "local_precision_pipeline",
        "analyzer_input_scope": "image_pixels_only",
        "category_hints_used": False,
        "metadata_fields_kept_for_validation_only": [
            "expected_category",
            "filename",
            "product_display_name",
            "article_type",
            "base_colour",
            "usage",
            "source",
            "source_url",
        ],
        "total": len(rows),
        "success_count": success_count,
        "results": rows,
    }


def analyze_manifest_item(index: int, item: dict[str, Any], analyze: AnalysisFn) -> dict[str, Any]:
    path = Path(str(item.get("file") or ""))
    filename = str(item.get("filename") or path.name)
    base = {
        "index": int(item.get("index") or index),
        "filename": filename,
        "expected_category": item.get("expected_category"),
        "expected_category_used_for_analysis": False,
        "id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"wearhouse-local-actual-photo/{filename}")),
        "title": str(item.get("product_display_name") or item.get("original_title") or filename),
        "source": item.get("source"),
        "source_url": item.get("source_url"),
        "product_display_name": item.get("product_display_name"),
        "article_type": item.get("article_type"),
        "base_colour": item.get("base_colour"),
        "usage": item.get("usage"),
    }
    if not path.exists():
        return {
            **base,
            "status": 404,
            "success": False,
            "error": "manifest_file_missing",
        }

    try:
        analysis = analyze(path)
    except Exception as exception:
        return {
            **base,
            "status": 500,
            "success": False,
            "error": f"{exception.__class__.__name__}: {exception}",
        }

    return {
        **base,
        "status": 200,
        "success": True,
        "category": analysis.get("category"),
        "color": analysis.get("color"),
        "season": analysis.get("season"),
        "style_tags": analysis.get("style_tags") or [],
        "subtype": analysis.get("subtype"),
        "tryon_slot_hint": analysis.get("tryon_slot_hint"),
        "crop_bounds": analysis.get("crop_bounds"),
        "source_classes": analysis.get("source_classes") or [],
        "quality_flags": analysis.get("quality_flags") or [],
    }


def precision_pipeline_analyzer(extraction_mode: str) -> AnalysisFn:
    pipeline = PrecisionClothingAnalysisPipeline()

    def analyze(path: Path) -> dict[str, Any]:
        image = Image.open(path).convert("RGB")
        output = pipeline.analyze(image, extraction_mode=extraction_mode)
        return {
            "category": output.category,
            "color": output.color,
            "season": output.season,
            "style_tags": output.style_tags,
            "subtype": output.subtype,
            "tryon_slot_hint": output.tryon_slot_hint,
            "crop_bounds": {
                "left": output.crop_bounds.left,
                "top": output.crop_bounds.top,
                "right": output.crop_bounds.right,
                "bottom": output.crop_bounds.bottom,
            },
            "source_classes": output.extraction.source_classes,
            "quality_flags": output.quality.flags,
        }

    return analyze


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Build actual-photo upload-results JSON from the local precision pipeline.")
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--extraction-mode", default="fast")
    args = parser.parse_args()

    report = build_local_upload_results(
        load_json(args.manifest),
        precision_pipeline_analyzer(args.extraction_mode),
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["success_count"] == report["total"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
