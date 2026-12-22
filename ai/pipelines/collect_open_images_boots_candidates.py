from __future__ import annotations

import argparse
import csv
import io
import json
from collections import Counter, defaultdict
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator
from urllib.request import urlopen

from ai.pipelines.build_open_images_boots_manifest import (
    BOOT_DISPLAY_NAMES,
    PERSON_CONTEXT_DISPLAY_NAMES,
    SOURCE_LICENSE_NOTE,
    SOURCE_NAME,
    NormalizedBox,
    best_person_context,
    label_names_for_display_names,
    load_class_descriptions,
    normalized_box_from_row,
)


DEFAULT_TEST_BBOX_URL = "https://storage.googleapis.com/openimages/v5/test-annotations-bbox.csv"


def collect_candidates(
    class_descriptions_csv: Path,
    output_bbox_csv: Path,
    output_image_list: Path,
    output_report: Path,
    split: str,
    bbox_csv: Path | None = None,
    bbox_url: str | None = None,
    max_candidates: int = 20,
    max_source_rows: int | None = None,
) -> dict[str, Any]:
    if (bbox_csv is None) == (bbox_url is None):
        raise ValueError("Exactly one of bbox_csv or bbox_url must be provided.")
    if max_candidates <= 0:
        raise ValueError("max_candidates must be positive.")

    class_names = load_class_descriptions(class_descriptions_csv)
    target_label_names = label_names_for_display_names(class_names, BOOT_DISPLAY_NAMES)
    person_label_names = label_names_for_display_names(class_names, PERSON_CONTEXT_DISPLAY_NAMES)
    if not target_label_names:
        raise ValueError("No Open Images Boot class label found in class descriptions.")

    fieldnames = read_fieldnames(bbox_csv=bbox_csv, bbox_url=bbox_url)
    target_boxes_by_image, pass1_counts = collect_target_boxes(
        bbox_csv=bbox_csv,
        bbox_url=bbox_url,
        class_names=class_names,
        target_label_names=target_label_names,
        max_source_rows=max_source_rows,
    )
    relevant_rows_by_image, target_boxes_by_image, person_boxes_by_image, pass2_counts = collect_relevant_rows(
        bbox_csv=bbox_csv,
        bbox_url=bbox_url,
        class_names=class_names,
        target_image_ids=set(target_boxes_by_image),
        target_label_names=target_label_names,
        person_label_names=person_label_names,
        max_source_rows=max_source_rows,
    )

    selected_image_ids: list[str] = []
    selected_boots: list[dict[str, Any]] = []
    selected_boot_count = 0
    skipped: Counter[str] = Counter()
    for image_id in sorted(target_boxes_by_image):
        image_boots = target_boxes_by_image[image_id]
        people = person_boxes_by_image.get(image_id, [])
        compatible = []
        for boot in image_boots:
            person_context = best_person_context(boot, people)
            if person_context is None:
                skipped["no_person_context"] += 1
                continue
            compatible.append((boot, person_context))

        if not compatible:
            continue

        selected_image_ids.append(image_id)
        for boot, person_context in compatible:
            selected_boot_count += 1
            selected_boots.append(
                {
                    "image_id": image_id,
                    "boot_label": boot.label_name,
                    "boot_display_name": boot.display_name,
                    "person_label": person_context.label_name,
                    "person_display_name": person_context.display_name,
                    "source_annotation_id": (
                        f"{image_id}:{boot.label_name}:{boot.xmin:.6f}:"
                        f"{boot.ymin:.6f}:{boot.xmax:.6f}:{boot.ymax:.6f}"
                    ),
                }
            )
            if selected_boot_count >= max_candidates:
                break
        if selected_boot_count >= max_candidates:
            break

    write_filtered_bbox_csv(
        output_bbox_csv=output_bbox_csv,
        fieldnames=fieldnames,
        rows_by_image=relevant_rows_by_image,
        selected_image_ids=selected_image_ids,
    )
    write_image_list(output_image_list=output_image_list, split=split, image_ids=selected_image_ids)

    report = {
        "source": SOURCE_NAME,
        "source_license": SOURCE_LICENSE_NOTE,
        "class_descriptions_csv": str(class_descriptions_csv),
        "bbox_source": str(bbox_csv) if bbox_csv is not None else bbox_url,
        "split": split,
        "output_bbox_csv": str(output_bbox_csv),
        "output_image_list": str(output_image_list),
        "selected_images": selected_image_ids,
        "selected_boots": selected_boots,
        "counts": {
            "boots": selected_boot_count,
            "images": len(selected_image_ids),
        },
        "skipped": dict(sorted(skipped.items())),
        "pass1": pass1_counts,
        "pass2": pass2_counts,
        "target_labels": sorted(target_label_names),
        "person_context_labels": sorted(person_label_names),
        "max_source_rows": max_source_rows,
    }
    output_report.parent.mkdir(parents=True, exist_ok=True)
    output_report.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


def collect_target_boxes(
    bbox_csv: Path | None,
    bbox_url: str | None,
    class_names: dict[str, str],
    target_label_names: set[str],
    max_source_rows: int | None,
) -> tuple[dict[str, list[NormalizedBox]], dict[str, int]]:
    boxes_by_image: dict[str, list[NormalizedBox]] = defaultdict(list)
    counts: Counter[str] = Counter()
    for row in iter_rows(bbox_csv=bbox_csv, bbox_url=bbox_url, max_source_rows=max_source_rows):
        counts["source_rows"] += 1
        label_name = str(row.get("LabelName", "")).strip()
        if label_name not in target_label_names:
            continue
        box = normalized_box_from_row(row, class_names.get(label_name, label_name))
        if box is None:
            counts["invalid_target_rows"] += 1
            continue
        boxes_by_image[box.image_id].append(box)
        counts["target_rows"] += 1
    counts["target_images"] = len(boxes_by_image)
    return dict(boxes_by_image), dict(sorted(counts.items()))


def collect_relevant_rows(
    bbox_csv: Path | None,
    bbox_url: str | None,
    class_names: dict[str, str],
    target_image_ids: set[str],
    target_label_names: set[str],
    person_label_names: set[str],
    max_source_rows: int | None,
) -> tuple[
    dict[str, list[dict[str, str]]],
    dict[str, list[NormalizedBox]],
    dict[str, list[NormalizedBox]],
    dict[str, int],
]:
    rows_by_image: dict[str, list[dict[str, str]]] = defaultdict(list)
    target_boxes_by_image: dict[str, list[NormalizedBox]] = defaultdict(list)
    person_boxes_by_image: dict[str, list[NormalizedBox]] = defaultdict(list)
    counts: Counter[str] = Counter()
    for row in iter_rows(bbox_csv=bbox_csv, bbox_url=bbox_url, max_source_rows=max_source_rows):
        counts["source_rows"] += 1
        image_id = str(row.get("ImageID", "")).strip()
        if image_id not in target_image_ids:
            continue
        label_name = str(row.get("LabelName", "")).strip()
        if label_name not in target_label_names and label_name not in person_label_names:
            continue

        rows_by_image[image_id].append(dict(row))
        box = normalized_box_from_row(row, class_names.get(label_name, label_name))
        if box is None:
            counts["invalid_relevant_rows"] += 1
            continue
        if label_name in target_label_names:
            target_boxes_by_image[image_id].append(box)
            counts["target_rows"] += 1
        else:
            person_boxes_by_image[image_id].append(box)
            counts["person_rows"] += 1

    counts["target_images_with_relevant_rows"] = len(rows_by_image)
    return dict(rows_by_image), dict(target_boxes_by_image), dict(person_boxes_by_image), dict(sorted(counts.items()))


def write_filtered_bbox_csv(
    output_bbox_csv: Path,
    fieldnames: list[str],
    rows_by_image: dict[str, list[dict[str, str]]],
    selected_image_ids: list[str],
) -> None:
    output_bbox_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_bbox_csv.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for image_id in selected_image_ids:
            for row in rows_by_image.get(image_id, []):
                writer.writerow(row)


def write_image_list(output_image_list: Path, split: str, image_ids: list[str]) -> None:
    output_image_list.parent.mkdir(parents=True, exist_ok=True)
    output_image_list.write_text("".join(f"{split}/{image_id}\n" for image_id in image_ids), encoding="utf-8")


def read_fieldnames(bbox_csv: Path | None, bbox_url: str | None) -> list[str]:
    with open_csv_source(bbox_csv=bbox_csv, bbox_url=bbox_url) as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise ValueError("bbox source has no header.")
        return [str(field) for field in reader.fieldnames]


def iter_rows(
    bbox_csv: Path | None,
    bbox_url: str | None,
    max_source_rows: int | None = None,
) -> Iterator[dict[str, str]]:
    with open_csv_source(bbox_csv=bbox_csv, bbox_url=bbox_url) as handle:
        reader = csv.DictReader(handle)
        for index, row in enumerate(reader, start=1):
            if max_source_rows is not None and index > max_source_rows:
                break
            yield {str(key): str(value) for key, value in row.items()}


@contextmanager
def open_csv_source(bbox_csv: Path | None, bbox_url: str | None) -> Iterator[io.TextIOBase]:
    if bbox_csv is not None:
        with bbox_csv.open("r", encoding="utf-8", newline="") as handle:
            yield handle
        return

    if bbox_url is None:
        raise ValueError("bbox_url is required when bbox_csv is not provided.")

    response = urlopen(bbox_url, timeout=60)
    try:
        with io.TextIOWrapper(response, encoding="utf-8", newline="") as handle:
            yield handle
    finally:
        response.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect person-worn Open Images Boot bbox candidates.")
    parser.add_argument("--class-descriptions-csv", required=True, type=Path)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--bbox-csv", type=Path)
    source.add_argument("--bbox-url")
    parser.add_argument("--split", required=True, choices=["train", "test", "validation"])
    parser.add_argument("--output-bbox-csv", required=True, type=Path)
    parser.add_argument("--output-image-list", required=True, type=Path)
    parser.add_argument("--output-report", required=True, type=Path)
    parser.add_argument("--max-candidates", type=int, default=20)
    parser.add_argument("--max-source-rows", type=int)
    args = parser.parse_args()

    report = collect_candidates(
        class_descriptions_csv=args.class_descriptions_csv,
        bbox_csv=args.bbox_csv,
        bbox_url=args.bbox_url,
        output_bbox_csv=args.output_bbox_csv,
        output_image_list=args.output_image_list,
        output_report=args.output_report,
        split=args.split,
        max_candidates=args.max_candidates,
        max_source_rows=args.max_source_rows,
    )
    print(json.dumps({"counts": report["counts"], "skipped": report["skipped"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
