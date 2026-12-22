from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path
from typing import Any


DISPATCH_BUCKETS = ("send_to_provider", "manual_review_required", "blocked")


def build_provider_dispatch_manifest(
    actual_photo_smoke_report: dict[str, Any],
    source_manifest: dict[str, Any] | None = None,
) -> dict[str, Any]:
    crop_readiness = actual_photo_smoke_report.get("crop_readiness") or {}
    rows = [
        normalize_row(row, source_manifest)
        for row in crop_readiness.get("rows") or []
        if isinstance(row, dict)
    ]
    buckets = {bucket: [row for row in rows if row["provider_dispatch"] == bucket] for bucket in DISPATCH_BUCKETS}
    unknown = [row for row in rows if row["provider_dispatch"] not in DISPATCH_BUCKETS]
    if unknown:
        buckets["manual_review_required"].extend(
            {**row, "provider_dispatch": "manual_review_required"}
            for row in unknown
        )

    findings: list[dict[str, str]] = []
    if not rows:
        findings.append(error("actual_photo_provider_dispatch_rows_missing", "No crop-readiness rows were available."))
    if buckets["blocked"]:
        findings.append(error(
            "actual_photo_provider_dispatch_blocked_rows",
            f"{len(buckets['blocked'])} actual-photo rows are blocked before provider calls.",
        ))

    return {
        "passed": bool(rows) and not buckets["blocked"],
        "summary": {
            "rows": len(rows),
            "send_to_provider": len(buckets["send_to_provider"]),
            "manual_review_required": len(buckets["manual_review_required"]),
            "blocked": len(buckets["blocked"]),
        },
        "by_category": by_category(rows),
        "provider_ready": buckets["send_to_provider"],
        "manual_review_required": buckets["manual_review_required"],
        "blocked": buckets["blocked"],
        "findings": findings,
        "next_actions": next_actions(buckets),
    }


def normalize_row(row: dict[str, Any], source_manifest: dict[str, Any] | None) -> dict[str, Any]:
    filename = str(row.get("filename") or "")
    manifest_item = manifest_item_by_filename(source_manifest).get(filename)
    return {
        "filename": filename,
        "source_file": str((manifest_item or {}).get("file") or ""),
        "category": str(row.get("category") or row.get("expected_category") or ""),
        "expected_category": row.get("expected_category"),
        "provider_dispatch": str(row.get("provider_dispatch") or "manual_review_required"),
        "readiness": str(row.get("readiness") or "review"),
        "blocking_reasons": [str(value) for value in row.get("blocking_reasons") or []],
        "review_flags": [str(value) for value in row.get("review_flags") or []],
        "recommended_actions": [str(value) for value in row.get("recommended_actions") or []],
        "crop_area_ratio": row.get("crop_area_ratio"),
        "crop_height_ratio": row.get("crop_height_ratio"),
        "edge_touch_count": row.get("edge_touch_count"),
    }


def manifest_item_by_filename(source_manifest: dict[str, Any] | None) -> dict[str, dict[str, Any]]:
    if not isinstance(source_manifest, dict):
        return {}
    return {
        str(item.get("filename") or Path(str(item.get("file") or "")).name): item
        for item in source_manifest.get("items") or []
        if isinstance(item, dict)
    }


def by_category(rows: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    categories = sorted({str(row.get("category") or "") for row in rows if row.get("category")})
    result: dict[str, dict[str, int]] = {}
    for category in categories:
        category_rows = [row for row in rows if row.get("category") == category]
        counts = Counter(row["provider_dispatch"] for row in category_rows)
        result[category] = {
            "rows": len(category_rows),
            "send_to_provider": int(counts.get("send_to_provider", 0)),
            "manual_review_required": int(counts.get("manual_review_required", 0)),
            "blocked": int(counts.get("blocked", 0)),
        }
    return result


def next_actions(buckets: dict[str, list[dict[str, Any]]]) -> list[str]:
    actions: list[str] = []
    if buckets["blocked"]:
        actions.append("fix_blocked_actual_photo_crops_before_provider_calls")
    if buckets["manual_review_required"]:
        actions.append("review_manual_actual_photo_crops_before_expanding_provider_smoke")
    if buckets["send_to_provider"]:
        actions.append("use_provider_ready_manifest_for_fresh_provider_smoke")
    return actions or ["actual_photo_provider_dispatch_manifest_has_no_rows"]


def error(code: str, message: str) -> dict[str, str]:
    return {"severity": "error", "code": code, "message": message}


def load_json(path: Path | None) -> dict[str, Any] | None:
    if path is None:
        return None
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Build actual-photo provider dispatch manifest.")
    parser.add_argument("--actual-photo-smoke-report", required=True, type=Path)
    parser.add_argument("--source-manifest", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = build_provider_dispatch_manifest(
        actual_photo_smoke_report=load_json(args.actual_photo_smoke_report) or {},
        source_manifest=load_json(args.source_manifest),
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] or args.allow_fail else 1


if __name__ == "__main__":
    raise SystemExit(main())
