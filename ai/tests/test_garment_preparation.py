from __future__ import annotations

import unittest

import numpy as np
from PIL import Image

from ai.inference.representative_cropper import CropBounds
from ai.pipelines.garment_preparation import VirtualTryOnGarmentPreparer
from ai.pipelines.garment_preparation import GarmentReconstructionResult
from ai.pipelines.virtual_tryon_garment_extraction import GarmentExtractionResult


class StubExtractor:
    def __init__(self, result: GarmentExtractionResult) -> None:
        self._result = result

    def extract(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        mode: str = "fast",
    ) -> GarmentExtractionResult:
        return self._result


class StubCompletedReconstructor:
    def __init__(self, image: Image.Image) -> None:
        self._image = image

    def reconstruct(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
    ) -> GarmentReconstructionResult:
        return GarmentReconstructionResult(
            image=self._image,
            status="completed",
            notes=["stub_completed"],
        )


class VirtualTryOnGarmentPreparerTest(unittest.TestCase):
    def test_prepare_marks_partial_upper_garment_and_builds_tryon_image(self) -> None:
        evidence_image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        for x in range(132, 172):
            for y in range(50, 190):
                evidence_image.putpixel((x, y), (55, 89, 112, 255))

        evidence = GarmentExtractionResult(
            image=evidence_image,
            mode="fast",
            category="outerwear",
            source_classes=["jacket"],
            bounds=CropBounds(left=30, top=20, right=70, bottom=170),
            canvas_size=(256, 256),
            visible_ratio=self._visible_ratio(evidence_image),
            confidence=0.92,
            warnings=[],
        )
        preparer = VirtualTryOnGarmentPreparer(extractor=StubExtractor(evidence))

        result = preparer.prepare(Image.new("RGB", (80, 180)), category_hint="outerwear")

        self.assertIn("garment_may_be_partial", result.quality_flags)
        self.assertIn("reconstruction_required", result.quality_flags)
        self.assertEqual("completed", result.reconstruction_status)
        self.assertEqual("reconstructed", result.tryon_source)
        self.assertFalse(result.tryon_ready)
        self.assertIn("deterministic_reconstruction_not_tryon_ready", result.quality_flags)
        self.assertGreater(self._visible_ratio(result.tryon_image), self._visible_ratio(evidence_image))
        self.assertIn("deterministic_reconstruction_not_release_quality", result.blocking_reasons)
        self.assertIn("use_generative_garment_completion_before_provider_tryon", result.recommended_actions)

    def test_prepare_can_preserve_evidence_when_reconstruction_is_disabled(self) -> None:
        evidence_image = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        for x in range(62, 82):
            for y in range(20, 112):
                evidence_image.putpixel((x, y), (120, 40, 30, 255))

        evidence = GarmentExtractionResult(
            image=evidence_image,
            mode="fast",
            category="top",
            source_classes=["shirt"],
            bounds=CropBounds(left=40, top=20, right=60, bottom=112),
            canvas_size=(128, 128),
            visible_ratio=self._visible_ratio(evidence_image),
            confidence=0.88,
            warnings=[],
        )
        preparer = VirtualTryOnGarmentPreparer(extractor=StubExtractor(evidence))

        result = preparer.prepare(Image.new("RGB", (80, 120)), reconstruct=False)

        self.assertEqual("required_skipped", result.reconstruction_status)
        self.assertEqual("evidence", result.tryon_source)
        self.assertFalse(result.tryon_ready)
        self.assertEqual(evidence_image.tobytes(), result.tryon_image.tobytes())
        self.assertIn("reconstruction_required_but_disabled", result.blocking_reasons)
        self.assertIn("enable_reconstruction_or_upload_product_photo", result.recommended_actions)

    def test_prepare_uses_generative_reconstructor_when_deterministic_candidate_is_rejected(self) -> None:
        evidence_image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        for x in range(28, 228):
            for y in range(38, 88):
                evidence_image.putpixel((x, y), (70, 110, 120, 255))
        for x in range(88, 168):
            for y in range(74, 190):
                evidence_image.putpixel((x, y), (70, 110, 120, 255))

        generated_image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        for x in range(86, 170):
            for y in range(42, 196):
                generated_image.putpixel((x, y), (70, 110, 120, 255))

        evidence = GarmentExtractionResult(
            image=evidence_image,
            mode="fast",
            category="outerwear",
            source_classes=["jacket"],
            bounds=CropBounds(left=20, top=20, right=236, bottom=200),
            canvas_size=(256, 256),
            visible_ratio=self._visible_ratio(evidence_image),
            confidence=0.91,
            warnings=["strong_left_right_asymmetry"],
        )
        preparer = VirtualTryOnGarmentPreparer(
            extractor=StubExtractor(evidence),
            reconstructor=StubCompletedReconstructor(evidence_image),
            generative_reconstructor=StubCompletedReconstructor(generated_image),
        )

        result = preparer.prepare(Image.new("RGB", (256, 256)), category_hint="outerwear")

        self.assertEqual("completed", result.reconstruction_status)
        self.assertEqual("reconstructed", result.tryon_source)
        self.assertTrue(result.tryon_ready)
        self.assertEqual(generated_image.tobytes(), result.tryon_image.tobytes())
        self.assertEqual([], result.blocking_reasons)
        self.assertEqual(["send_to_provider"], result.recommended_actions)

    def test_prepare_blocks_boot_reference_with_insufficient_shaft_detail(self) -> None:
        evidence_image = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        for x in range(80, 176):
            for y in range(164, 206):
                evidence_image.putpixel((x, y), (45, 45, 45, 255))

        evidence = GarmentExtractionResult(
            image=evidence_image,
            mode="fast",
            category="boots",
            source_classes=["tall boot"],
            bounds=CropBounds(left=40, top=170, right=120, bottom=204),
            canvas_size=(256, 256),
            visible_ratio=self._visible_ratio(evidence_image),
            confidence=0.9,
            warnings=["boot_reference_too_small_for_shaft_preservation"],
        )
        preparer = VirtualTryOnGarmentPreparer(extractor=StubExtractor(evidence))

        result = preparer.prepare(Image.new("RGB", (160, 220)), category_hint="boots")

        self.assertFalse(result.tryon_ready)
        self.assertIn("boot_reference_too_small_for_shaft_preservation", result.quality_flags)
        self.assertIn("requires_product_or_generative_reference", result.quality_flags)
        self.assertIn("footwear_shaft_detail_insufficient", result.blocking_reasons)
        self.assertIn("ask_user_for_full_footwear_reference_preserving_shaft_height", result.recommended_actions)

    def _visible_ratio(self, image: Image.Image) -> float:
        alpha = np.asarray(image.getchannel("A"))
        return float((alpha > 8).sum() / alpha.size)


if __name__ == "__main__":
    unittest.main()
