from __future__ import annotations

import argparse
import json
import random
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


def split_manifest(
    input_path: Path,
    train_output: Path,
    validation_output: Path,
    validation_per_category: int = 6,
    seed: int = 20260605,
) -> dict[str, Any]:
    payload = json.loads(input_path.read_text(encoding="utf-8"))
    items = payload.get("items", payload if isinstance(payload, list) else [])
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    skipped = Counter()

    for item in items:
        if not isinstance(item, dict):
            skipped["invalid_row"] += 1
            continue
        category = str(item.get("expected_category") or "")
        if not category:
            skipped["missing_category"] += 1
            continue
        grouped[category].append(item)

    rng = random.Random(seed)
    train_items: list[dict[str, Any]] = []
    validation_items: list[dict[str, Any]] = []
    for category in sorted(grouped):
        category_items = list(grouped[category])
        rng.shuffle(category_items)
        validation_count = min(max(0, validation_per_category), len(category_items))
        validation_items.extend(category_items[:validation_count])
        train_items.extend(category_items[validation_count:])

    train_report = build_split_payload(payload, input_path, "train", seed, train_items)
    validation_report = build_split_payload(payload, input_path, "validation", seed, validation_items)
    write_json(train_output, train_report)
    write_json(validation_output, validation_report)

    return {
        "input": str(input_path),
        "seed": seed,
        "validation_per_category": validation_per_category,
        "train_output": str(train_output),
        "validation_output": str(validation_output),
        "train_counts": count_categories(train_items),
        "validation_counts": count_categories(validation_items),
        "skipped": dict(sorted(skipped.items())),
    }


def build_split_payload(
    source_payload: dict[str, Any],
    input_path: Path,
    split: str,
    seed: int,
    items: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "source": source_payload.get("source"),
        "source_license": source_payload.get("source_license"),
        "source_manifest": str(input_path),
        "split": split,
        "split_seed": seed,
        "items": items,
        "counts": count_categories(items),
    }


def count_categories(items: list[dict[str, Any]]) -> dict[str, int]:
    counts = Counter(str(item.get("expected_category") or "") for item in items)
    counts.pop("", None)
    return dict(sorted(counts.items()))


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Split a recognition manifest into train and validation manifests.")
    parser.add_argument("input", type=Path)
    parser.add_argument("--train-output", type=Path, required=True)
    parser.add_argument("--validation-output", type=Path, required=True)
    parser.add_argument("--validation-per-category", type=int, default=6)
    parser.add_argument("--seed", type=int, default=20260605)
    args = parser.parse_args()

    report = split_manifest(
        input_path=args.input,
        train_output=args.train_output,
        validation_output=args.validation_output,
        validation_per_category=args.validation_per_category,
        seed=args.seed,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
