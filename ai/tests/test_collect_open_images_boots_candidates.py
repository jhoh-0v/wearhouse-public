from __future__ import annotations

import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from ai.pipelines.collect_open_images_boots_candidates import collect_candidates


class OpenImagesBootsCandidateCollectorTest(unittest.TestCase):
    def test_collect_candidates_writes_only_boot_images_with_person_context(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            classes = root / "class-descriptions.csv"
            classes.write_text("/m/boot,Boot\n/m/person,Person\n/m/top,Shirt\n", encoding="utf-8")
            boxes = root / "boxes.csv"
            self._write_boxes(
                boxes,
                [
                    self._row("worn-a", "/m/person", 0.20, 0.80, 0.05, 0.98),
                    self._row("worn-a", "/m/boot", 0.34, 0.48, 0.68, 0.94),
                    self._row("worn-a", "/m/top", 0.25, 0.70, 0.20, 0.55),
                    self._row("product", "/m/boot", 0.20, 0.72, 0.20, 0.85),
                    self._row("worn-b", "/m/person", 0.10, 0.90, 0.02, 0.99),
                    self._row("worn-b", "/m/boot", 0.55, 0.70, 0.70, 0.96),
                ],
            )

            report = collect_candidates(
                class_descriptions_csv=classes,
                bbox_csv=boxes,
                split="test",
                output_bbox_csv=root / "filtered.csv",
                output_image_list=root / "images.txt",
                output_report=root / "report.json",
                max_candidates=1,
            )

            self.assertEqual({"boots": 1, "images": 1}, report["counts"])
            self.assertEqual(["worn-a"], report["selected_images"])
            self.assertEqual("test/worn-a\n", (root / "images.txt").read_text(encoding="utf-8"))
            rows = list(csv.DictReader((root / "filtered.csv").read_text(encoding="utf-8").splitlines()))
            self.assertEqual(2, len(rows))
            self.assertEqual({"worn-a"}, {row["ImageID"] for row in rows})
            self.assertEqual({"/m/boot", "/m/person"}, {row["LabelName"] for row in rows})

    def _write_boxes(self, path: Path, rows: list[dict[str, str]]) -> None:
        with path.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(
                handle,
                fieldnames=[
                    "ImageID",
                    "Source",
                    "LabelName",
                    "Confidence",
                    "XMin",
                    "XMax",
                    "YMin",
                    "YMax",
                    "IsOccluded",
                    "IsTruncated",
                    "IsGroupOf",
                    "IsDepiction",
                    "IsInside",
                ],
            )
            writer.writeheader()
            writer.writerows(rows)

    def _row(self, image_id: str, label: str, xmin: float, xmax: float, ymin: float, ymax: float) -> dict[str, str]:
        return {
            "ImageID": image_id,
            "Source": "xclick",
            "LabelName": label,
            "Confidence": "1",
            "XMin": str(xmin),
            "XMax": str(xmax),
            "YMin": str(ymin),
            "YMax": str(ymax),
            "IsOccluded": "0",
            "IsTruncated": "0",
            "IsGroupOf": "0",
            "IsDepiction": "0",
            "IsInside": "0",
        }


if __name__ == "__main__":
    unittest.main()
