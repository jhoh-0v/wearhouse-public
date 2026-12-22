from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image

from ai.inference.representative_cropper import CropBounds
from ai.pipelines.garment_preparation import (
    GarmentReconstructionResult,
    VirtualTryOnGarmentPreparer,
)
from ai.pipelines.virtual_tryon_garment_extraction import GarmentExtractionResult


@dataclass(frozen=True)
class PreparationCase:
    name: str
    evidence: GarmentExtractionResult
    expected_tryon_ready: bool
    expected_flags: tuple[str, ...] = ()
    reconstructor: object | None = None


class StaticExtractor:
    def __init__(self, evidence: GarmentExtractionResult) -> None:
        self._evidence = evidence

    def extract(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        mode: str = "fast",
    ) -> GarmentExtractionResult:
        return self._evidence


class StaticReconstructor:
    def __init__(self, result: GarmentReconstructionResult) -> None:
        self._result = result

    def reconstruct(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
    ) -> GarmentReconstructionResult:
        return self._result


def evaluate_cases(cases: Iterable[PreparationCase] | None = None) -> dict:
    results = [evaluate_case(case) for case in (tuple(cases) if cases is not None else default_cases())]
    passed = all(result["passed"] for result in results)
    return {
        "passed": passed,
        "summary": {
            "cases": len(results),
            "ready_cases": sum(1 for result in results if result["tryon_ready"]),
            "blocked_cases": sum(1 for result in results if not result["tryon_ready"]),
        },
        "results": results,
    }


def evaluate_case(case: PreparationCase) -> dict:
    preparer = VirtualTryOnGarmentPreparer(
        extractor=StaticExtractor(case.evidence),
        reconstructor=case.reconstructor,
    )
    result = preparer.prepare(Image.new("RGB", (256, 256)), category_hint=case.evidence.category)
    missing_flags = sorted(set(case.expected_flags) - set(result.quality_flags))
    passed = result.tryon_ready == case.expected_tryon_ready and not missing_flags
    return {
        "case_name": case.name,
        "passed": passed,
        "expected_tryon_ready": case.expected_tryon_ready,
        "tryon_ready": result.tryon_ready,
        "tryon_source": result.tryon_source,
        "reconstruction_status": result.reconstruction_status,
        "quality_score": result.quality_score,
        "quality_flags": result.quality_flags,
        "blocking_reasons": result.blocking_reasons,
        "recommended_actions": result.recommended_actions,
        "missing_expected_flags": missing_flags,
        "reconstruction_notes": result.reconstruction_notes,
    }


def default_cases() -> tuple[PreparationCase, ...]:
    clean_top = evidence(
        category="top",
        source_classes=("shirt",),
        color=(60, 90, 120, 255),
        bounds=CropBounds(left=74, top=42, right=182, bottom=220),
    )
    shallow_boot = evidence(
        category="boots",
        source_classes=("tall boot",),
        color=(40, 40, 42, 255),
        bounds=CropBounds(left=80, top=164, right=176, bottom=204),
        warnings=("boot_reference_too_small_for_shaft_preservation",),
    )
    truncated_top = evidence(
        category="top",
        source_classes=("shirt",),
        color=(150, 170, 190, 255),
        bounds=CropBounds(left=0, top=56, right=92, bottom=198),
        warnings=("source_crop_may_be_truncated",),
    )
    partial_outerwear = evidence(
        category="outerwear",
        source_classes=("jacket",),
        color=(70, 110, 120, 255),
        bounds=CropBounds(left=128, top=54, right=178, bottom=210),
        warnings=("strong_left_right_asymmetry",),
    )
    completed_outerwear = GarmentReconstructionResult(
        image=partial_outerwear.image,
        status="completed",
        notes=["fast_symmetry_completion_applied"],
    )
    return (
        PreparationCase(
            name="clean top product-like reference",
            evidence=clean_top,
            expected_tryon_ready=True,
        ),
        PreparationCase(
            name="shallow boot crop blocked",
            evidence=shallow_boot,
            expected_tryon_ready=False,
            expected_flags=(
                "boot_reference_too_small_for_shaft_preservation",
                "requires_product_or_generative_reference",
            ),
        ),
        PreparationCase(
            name="source edge truncated top blocked",
            evidence=truncated_top,
            expected_tryon_ready=False,
            expected_flags=("source_crop_may_be_truncated",),
        ),
        PreparationCase(
            name="deterministic outerwear reconstruction blocked",
            evidence=partial_outerwear,
            expected_tryon_ready=False,
            expected_flags=(
                "deterministic_reconstruction_not_tryon_ready",
                "requires_product_or_generative_reference",
            ),
            reconstructor=StaticReconstructor(completed_outerwear),
        ),
    )


def evidence(
    category: str,
    source_classes: tuple[str, ...],
    color: tuple[int, int, int, int],
    bounds: CropBounds,
    warnings: tuple[str, ...] = (),
) -> GarmentExtractionResult:
    image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    for x in range(bounds.left, bounds.right):
        for y in range(bounds.top, bounds.bottom):
            image.putpixel((x, y), color)

    alpha = np.asarray(image.getchannel("A"))
    return GarmentExtractionResult(
        image=image,
        mode="fast",
        category=category,
        source_classes=list(source_classes),
        bounds=bounds,
        canvas_size=(256, 256),
        visible_ratio=float((alpha > 8).sum() / alpha.size),
        confidence=0.9,
        warnings=list(warnings),
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate local virtual try-on garment preparation readiness.")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    report = evaluate_cases()
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
