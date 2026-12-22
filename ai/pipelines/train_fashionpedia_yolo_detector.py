from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from typing import Any

from ai.inference.representative_cropper import YoloFashionpediaDetector


def selected_device(requested: str | None) -> str:
    value = (requested or os.getenv("WEARHOUSE_AI_DEVICE") or "cpu").strip().lower()
    if value in {"cuda", "gpu"}:
        return "0"
    if value in {"0", "cpu"}:
        return value
    return "cpu"


def resolve_base_model(base_model: str | None) -> str:
    if base_model:
        return base_model

    try:
        from huggingface_hub import hf_hub_download
    except ImportError as exception:
        raise RuntimeError(
            "Default Fashionpedia YOLO fine-tuning requires huggingface-hub. "
            "Install ai/requirements.txt or pass --base-model."
        ) from exception

    return hf_hub_download(
        repo_id=YoloFashionpediaDetector.repo_id,
        filename=YoloFashionpediaDetector.weights_filename,
    )


def training_kwargs(args: argparse.Namespace) -> dict[str, Any]:
    return {
        "data": str(args.dataset_yaml),
        "epochs": args.epochs,
        "imgsz": args.image_size,
        "batch": args.batch,
        "workers": args.workers,
        "device": selected_device(args.device),
        "project": str(Path(args.output_root).resolve()),
        "name": args.run_name,
        "exist_ok": args.exist_ok,
        "cache": False,
        "amp": args.amp,
        "plots": False,
        "seed": args.seed,
        "patience": args.patience,
    }


def train(args: argparse.Namespace) -> dict[str, Any]:
    try:
        from ultralytics import YOLO
    except ImportError as exception:
        raise RuntimeError("YOLO fine-tuning requires ultralytics. Install ai/requirements.txt.") from exception

    base_model = resolve_base_model(args.base_model)
    kwargs = training_kwargs(args)
    model = YOLO(base_model)
    result = model.train(**kwargs)

    run_dir = actual_save_dir(result, model, kwargs)
    report = {
        "base_model": base_model,
        "dataset_yaml": str(args.dataset_yaml),
        "run_dir": str(run_dir),
        "best_weights": str(run_dir / "weights" / "best.pt"),
        "last_weights": str(run_dir / "weights" / "last.pt"),
        "training_kwargs": kwargs,
        "result_type": type(result).__name__,
    }
    report_path = run_dir / "wearhouse_training_report.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


def actual_save_dir(result: Any, model: Any, kwargs: dict[str, Any]) -> Path:
    result_save_dir = getattr(result, "save_dir", None)
    if result_save_dir:
        return Path(result_save_dir)

    trainer = getattr(model, "trainer", None)
    trainer_save_dir = getattr(trainer, "save_dir", None)
    if trainer_save_dir:
        return Path(trainer_save_dir)

    return Path(str(kwargs["project"])) / str(kwargs["name"])


def main() -> None:
    parser = argparse.ArgumentParser(description="Low-load local YOLO fine-tuning for WearHouse Fashionpedia detectors.")
    parser.add_argument("--dataset-yaml", required=True, type=Path)
    parser.add_argument("--output-root", default=Path("ai/.local_data/fashionpedia/yolo_runs"), type=Path)
    parser.add_argument("--run-name", default="wearhouse_yolo_low_load_smoke")
    parser.add_argument("--base-model", help="Optional local .pt path or Ultralytics model name. Defaults to Fashionpedia YOLO weights.")
    parser.add_argument("--device", help="cpu, cuda/gpu, or 0. Defaults to WEARHOUSE_AI_DEVICE or cpu.")
    parser.add_argument("--epochs", default=1, type=int)
    parser.add_argument("--image-size", default=320, type=int)
    parser.add_argument("--batch", default=1, type=int)
    parser.add_argument("--workers", default=0, type=int)
    parser.add_argument("--seed", default=42, type=int)
    parser.add_argument("--patience", default=0, type=int)
    parser.add_argument("--amp", action="store_true")
    parser.add_argument("--exist-ok", action="store_true")
    args = parser.parse_args()

    report = train(args)
    print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
