import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from ai.pipelines.split_recognition_manifest import split_manifest


class RecognitionManifestSplitTest(unittest.TestCase):
    def test_split_manifest_splits_each_category_deterministically(self) -> None:
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            input_path = root / "manifest.json"
            items = []
            for category in ("top", "bottom"):
                for index in range(5):
                    items.append({
                        "file": f"{category}-{index}.jpg",
                        "expected_category": category,
                        "source_license": "local_test_fixture",
                    })
            input_path.write_text(json.dumps({
                "source": "test",
                "source_license": "local_test_fixture",
                "items": items,
            }), encoding="utf-8")

            train_output = root / "train.json"
            validation_output = root / "validation.json"
            report = split_manifest(
                input_path,
                train_output,
                validation_output,
                validation_per_category=2,
                seed=12,
            )

            self.assertEqual({"bottom": 3, "top": 3}, report["train_counts"])
            self.assertEqual({"bottom": 2, "top": 2}, report["validation_counts"])
            train = json.loads(train_output.read_text(encoding="utf-8"))
            validation = json.loads(validation_output.read_text(encoding="utf-8"))
            self.assertEqual("train", train["split"])
            self.assertEqual("validation", validation["split"])
            self.assertEqual(6, len(train["items"]))
            self.assertEqual(4, len(validation["items"]))


if __name__ == "__main__":
    unittest.main()
