from __future__ import annotations

import argparse
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from ai.pipelines.train_fashionpedia_yolo_detector import actual_save_dir, selected_device, training_kwargs


class FashionpediaYoloDetectorTrainingTest(unittest.TestCase):
    def test_selected_device_defaults_to_cpu_and_accepts_gpu_alias(self) -> None:
        with patch.dict("os.environ", {}, clear=True):
            self.assertEqual("cpu", selected_device(None))

        self.assertEqual("0", selected_device("cuda"))
        self.assertEqual("0", selected_device("gpu"))
        self.assertEqual("0", selected_device("0"))
        self.assertEqual("cpu", selected_device("unknown"))

    def test_training_kwargs_are_low_load_by_default(self) -> None:
        args = argparse.Namespace(
            dataset_yaml=Path("ai/.local_data/fashionpedia/yolo/dataset.yaml"),
            epochs=1,
            image_size=320,
            batch=1,
            workers=0,
            device="cpu",
            output_root=Path("ai/.local_data/fashionpedia/yolo_runs"),
            run_name="smoke",
            exist_ok=True,
            amp=False,
            seed=42,
            patience=0,
        )

        kwargs = training_kwargs(args)

        self.assertEqual("cpu", kwargs["device"])
        self.assertEqual(str(args.output_root.resolve()), kwargs["project"])
        self.assertEqual(1, kwargs["batch"])
        self.assertEqual(0, kwargs["workers"])
        self.assertFalse(kwargs["amp"])
        self.assertFalse(kwargs["cache"])
        self.assertFalse(kwargs["plots"])

    def test_actual_save_dir_prefers_ultralytics_result_path(self) -> None:
        result = SimpleNamespace(save_dir=Path("runs/segment/example"))
        model = SimpleNamespace(trainer=SimpleNamespace(save_dir=Path("runs/segment/other")))

        self.assertEqual(Path("runs/segment/example"), actual_save_dir(result, model, {"project": "p", "name": "n"}))

    def test_actual_save_dir_falls_back_to_trainer_then_project(self) -> None:
        model = SimpleNamespace(trainer=SimpleNamespace(save_dir=Path("runs/segment/trainer")))

        self.assertEqual(Path("runs/segment/trainer"), actual_save_dir(SimpleNamespace(), model, {"project": "p", "name": "n"}))
        self.assertEqual(Path("p") / "n", actual_save_dir(SimpleNamespace(), SimpleNamespace(), {"project": "p", "name": "n"}))


if __name__ == "__main__":
    unittest.main()
