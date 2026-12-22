from __future__ import annotations

import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

from ai.inference.dominant_color_extractor import DominantColorExtractor
from ai.inference.fashion_siglip_tagger import PromptedLabel, ScoredLabel
from ai.inference.clothing_subtype_classifier import ClothingSubtypeResult
from ai.inference.representative_cropper import CropBounds, DetectedRegion
from ai.pipelines.precision_clothing_analysis import (
    CATEGORY_PROMPTS,
    DETAIL_PROMPTS,
    FOOTWEAR_BOUNDARY_PROMPTS,
    MATERIAL_PROMPTS,
    PATTERN_PROMPTS,
    SEASON_PROMPTS,
    STYLE_PROMPTS,
    TOP_OUTERWEAR_BOUNDARY_PROMPTS,
    OpenCvGarmentInpainter,
    PrecisionClothingAnalysisPipeline,
    RectangularGarmentCropper,
    build_precision_region_detector_from_env,
)
from ai.pipelines.virtual_tryon_garment_extraction import GarmentExtractionResult


class StubExtractor:
    def extract(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        mode: str = "fast",
    ) -> GarmentExtractionResult:
        extracted = Image.new("RGB", (128, 128), (210, 30, 42))

        return GarmentExtractionResult(
            image=extracted,
            mode=mode,
            category=category_hint or "top",
            source_classes=["shirt"],
            bounds=CropBounds(left=20, top=10, right=90, bottom=120),
            canvas_size=extracted.size,
            visible_ratio=0.32,
            confidence=0.91,
            warnings=[],
        )


class StubSiglipTagger:
    def __init__(
        self,
        category_scores: list[ScoredLabel] | None = None,
        footwear_boundary_scores: list[ScoredLabel] | None = None,
        top_outerwear_boundary_scores: list[ScoredLabel] | None = None,
        detail_scores: list[ScoredLabel] | None = None,
    ) -> None:
        self.image_embedding_calls = 0
        self.top1_calls: list[tuple[tuple[str, ...], float]] = []
        self.topk_calls: list[tuple[tuple[str, ...], float, int]] = []
        self.ranked_calls: list[tuple[tuple[str, ...], int]] = []
        self.category_scores = category_scores
        self.footwear_boundary_scores = footwear_boundary_scores
        self.top_outerwear_boundary_scores = top_outerwear_boundary_scores
        self.detail_scores = detail_scores

    def image_embedding(self, image: Image.Image) -> np.ndarray:
        self.image_embedding_calls += 1
        self.last_image_mode = image.mode
        return np.asarray([1.0, 0.0, 0.0], dtype=np.float32)

    def top1(
        self,
        embedding: np.ndarray,
        labels: list[PromptedLabel],
        threshold: float,
    ) -> str | None:
        self.top1_calls.append((tuple(label.value for label in labels), threshold))
        values = [label.value for label in labels]
        if values == [label.value for label in CATEGORY_PROMPTS]:
            return "top"
        if values == [label.value for label in SEASON_PROMPTS]:
            return "summer"
        if values == [label.value for label in MATERIAL_PROMPTS]:
            return "cotton"
        if values == [label.value for label in PATTERN_PROMPTS]:
            return "graphic"
        return None

    def topk(
        self,
        embedding: np.ndarray,
        labels: list[PromptedLabel],
        threshold: float,
        limit: int,
    ) -> list[str]:
        self.topk_calls.append((tuple(label.value for label in labels), threshold, limit))
        values = [label.value for label in labels]
        if values == [label.value for label in STYLE_PROMPTS]:
            return ["casual", "street"]
        if values == [label.value for label in DETAIL_PROMPTS]:
            return ["short_sleeve", "logo"]
        return []

    def ranked(
        self,
        embedding: np.ndarray,
        labels: list[PromptedLabel],
        limit: int,
    ) -> list[ScoredLabel]:
        self.ranked_calls.append((tuple(label.value for label in labels), limit))
        if [label.value for label in labels] == [label.value for label in CATEGORY_PROMPTS] and self.category_scores:
            return self.category_scores[:limit]
        if (
            [label.value for label in labels] == [label.value for label in FOOTWEAR_BOUNDARY_PROMPTS]
            and self.footwear_boundary_scores
        ):
            return self.footwear_boundary_scores[:limit]
        if (
            [label.value for label in labels] == [label.value for label in TOP_OUTERWEAR_BOUNDARY_PROMPTS]
            and self.top_outerwear_boundary_scores
        ):
            return self.top_outerwear_boundary_scores[:limit]
        if [label.value for label in labels] == [label.value for label in DETAIL_PROMPTS]:
            if self.detail_scores:
                return self.detail_scores[:limit]
            return [
                ScoredLabel("short_sleeve", 0.91),
                ScoredLabel("logo", 0.88),
            ][:limit]
        return [ScoredLabel(labels[0].value, 0.91)]


class StubDetector:
    def __init__(self, detections: list[DetectedRegion]) -> None:
        self._detections = detections

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        return self._detections


class StubCategoryClassifier:
    embedding_dimension = 3

    def __init__(self, scores: list[ScoredLabel]) -> None:
        self._scores = scores

    def ranked(self, embedding: np.ndarray, limit: int | None = None) -> list[ScoredLabel]:
        return self._scores if limit is None else self._scores[:limit]


class StubSubtypeClassifier:
    def __init__(self, result: ClothingSubtypeResult) -> None:
        self._result = result

    def classify(self, category: str | None, embedding: np.ndarray, tagger: StubSiglipTagger) -> ClothingSubtypeResult:
        return self._result


class PrecisionClothingAnalysisPipelineTest(unittest.TestCase):
    def test_style_prompts_match_v1_controlled_vocabulary(self) -> None:
        self.assertEqual(
            [
                "casual",
                "minimal",
                "formal",
                "business",
                "classic",
                "street",
                "sporty",
                "outdoor",
                "vintage",
                "date",
            ],
            [prompt.value for prompt in STYLE_PROMPTS],
        )

    def test_default_region_detector_does_not_enable_auxiliary_model_without_env_path(self) -> None:
        class FakeYoloDetector:
            def __init__(self, *args, model_path: str | None = None, **kwargs) -> None:
                self._model_path = model_path

            def detect(self, image: Image.Image) -> list[DetectedRegion]:
                if self._model_path:
                    return [DetectedRegion(CropBounds(40, 40, 52, 52), 0.90, "hat")]
                return [DetectedRegion(CropBounds(8, 8, 40, 40), 0.88, "shirt")]

        with patch.dict("os.environ", {"WEARHOUSE_AUXILIARY_YOLO_MODEL_PATH": ""}, clear=False):
            with patch("ai.pipelines.precision_clothing_analysis.YoloFashionpediaDetector", FakeYoloDetector):
                detector = build_precision_region_detector_from_env()

        detections = detector.detect(Image.new("RGB", (100, 100), "white"))

        self.assertEqual(["shirt"], [detection.class_name for detection in detections])

    def test_env_region_detector_adds_auxiliary_allowed_category_without_replacing_primary(self) -> None:
        class FakeYoloDetector:
            def __init__(self, *args, model_path: str | None = None, **kwargs) -> None:
                self._model_path = model_path

            def detect(self, image: Image.Image) -> list[DetectedRegion]:
                if self._model_path:
                    return [
                        DetectedRegion(CropBounds(42, 42, 54, 54), 0.90, "hat"),
                        DetectedRegion(CropBounds(60, 60, 82, 82), 0.90, "bag"),
                    ]
                return [DetectedRegion(CropBounds(8, 8, 40, 40), 0.88, "shirt")]

        with patch.dict(
            "os.environ",
            {
                "WEARHOUSE_AUXILIARY_YOLO_MODEL_PATH": "local-accessory.pt",
                "WEARHOUSE_AUXILIARY_YOLO_CATEGORIES": "accessory",
                "WEARHOUSE_AUXILIARY_YOLO_TILE_SIZE": "0",
            },
            clear=False,
        ):
            with patch("ai.pipelines.precision_clothing_analysis.YoloFashionpediaDetector", FakeYoloDetector):
                detector = build_precision_region_detector_from_env()

        detections = detector.detect(Image.new("RGB", (100, 100), "white"))

        self.assertEqual(["shirt", "hat"], [detection.class_name for detection in detections])

    def test_env_region_detector_uses_tuned_person_worn_defaults(self) -> None:
        with patch.dict(
            "os.environ",
            {"WEARHOUSE_AUXILIARY_YOLO_MODEL_PATH": "local-accessory.pt"},
            clear=True,
        ):
            detector = build_precision_region_detector_from_env()

        self.assertEqual(0.01, detector._primary._confidence_threshold)
        self.assertEqual(0.01, detector._auxiliary._detector._confidence_threshold)
        self.assertEqual(384, detector._auxiliary._tile_size)
        self.assertEqual(0.0, detector._auxiliary._overlap)
        self.assertEqual(0.8, detector._auxiliary._padding_ratio)

    def test_rectangular_cropper_uses_matching_accessory_detection_when_hint_is_present(self) -> None:
        detector = StubDetector(
            [
                DetectedRegion(CropBounds(10, 10, 90, 90), 0.92, "shirt"),
                DetectedRegion(CropBounds(42, 20, 58, 34), 0.82, "hat"),
            ]
        )

        result = RectangularGarmentCropper(detector=detector).extract(
            Image.new("RGB", (100, 100), "white"),
            category_hint="accessory",
        )

        self.assertEqual("accessory", result.category)
        self.assertEqual(["hat"], result.source_classes)
        self.assertEqual(CropBounds(34, 12, 66, 42), result.bounds)

    def test_analyze_uses_rectangular_crop_and_returns_canonical_metadata_plus_debug_scores(self) -> None:
        tagger = StubSiglipTagger()
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual(1, tagger.image_embedding_calls)
        self.assertEqual("RGB", tagger.last_image_mode)
        self.assertEqual("top", output.category)
        self.assertEqual("red", output.color)
        self.assertEqual(["red"], output.color_labels)
        self.assertEqual([("red", 1.0)], output.color_candidates)
        self.assertEqual("cotton", output.material)
        self.assertEqual("graphic", output.pattern)
        self.assertEqual("summer", output.season)
        self.assertEqual(["casual", "street"], output.style_tags)
        self.assertEqual(["short_sleeve", "logo"], output.detail_tags)
        self.assertEqual("t_shirt", output.subtype)
        self.assertEqual("upper_body", output.tryon_slot_hint)
        self.assertEqual(3, output.embedding_dimension)
        self.assertEqual(CropBounds(left=20, top=10, right=90, bottom=120), output.crop_bounds)
        self.assertEqual("RGB", output.crop_image.mode)
        self.assertEqual("RGB", output.masked_image.mode)
        self.assertFalse(output.inpaint.applied)
        self.assertIn("category", output.tag_scores)
        self.assertIn("subtype", output.tag_scores)
        self.assertIn(output.quality.status, {"usable", "needs_review", "needs_generative_inpainting", "retake_recommended"})
        self.assertGreaterEqual(output.quality.score, 0.0)

    def test_dominant_color_ignores_background_shadow_and_highlight(self) -> None:
        image = Image.new("RGB", (140, 140), (244, 240, 232))
        for x in range(32, 108):
            for y in range(24, 118):
                image.putpixel((x, y), (205, 34, 44))
        for x in range(42, 54):
            for y in range(30, 112):
                image.putpixel((x, y), (70, 18, 20))
        for x in range(82, 94):
            for y in range(34, 102):
                image.putpixel((x, y), (250, 225, 220))

        self.assertEqual("red", DominantColorExtractor().extract(image))

    def test_dominant_color_distinguishes_navy_from_black(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(22, 98):
            for y in range(18, 106):
                image.putpixel((x, y), (18, 30, 84))

        self.assertEqual("navy", DominantColorExtractor().extract(image))

    def test_dominant_color_maps_low_saturation_mint_to_mint(self) -> None:
        image = Image.new("RGB", (120, 120), (238, 238, 238))
        for x in range(18, 102):
            for y in range(18, 102):
                image.putpixel((x, y), (168, 187, 182))

        result = DominantColorExtractor().extract_with_labels(image)

        self.assertEqual("mint", result.color)
        self.assertEqual(["mint"], result.labels)

    def test_dominant_color_maps_dark_warm_leather_to_brown_not_black(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(20, 100):
            for y in range(22, 102):
                image.putpixel((x, y), (58, 39, 30))

        self.assertEqual("brown", DominantColorExtractor().extract(image))

    def test_dominant_color_maps_tan_boot_leather_to_brown_not_coral(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(24, 96):
            for y in range(14, 108):
                image.putpixel((x, y), (188, 116, 68))

        result = DominantColorExtractor().extract_with_labels(image)

        self.assertEqual("brown", result.color)
        self.assertEqual(["brown"], result.labels)

    def test_dominant_color_keeps_solid_coral_garment_when_skin_filter_is_active(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(20, 100):
            for y in range(18, 106):
                image.putpixel((x, y), (244, 105, 93))

        self.assertEqual("coral", DominantColorExtractor().extract(image))

    def test_dominant_color_maps_muted_purple_to_mauve_not_charcoal(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(20, 100):
            for y in range(18, 106):
                image.putpixel((x, y), (90, 65, 105))

        self.assertEqual("mauve", DominantColorExtractor().extract(image))

    def test_dominant_color_maps_dark_blue_cast_neutral_to_charcoal_not_navy(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(18, 102):
            for y in range(18, 102):
                image.putpixel((x, y), (46, 49, 64))

        self.assertIn(DominantColorExtractor().extract(image), {"black", "charcoal"})

    def test_dominant_color_maps_low_saturation_blue_gray_to_light_blue_not_mauve(self) -> None:
        image = Image.new("RGB", (120, 120), (242, 242, 242))
        for x in range(18, 102):
            for y in range(18, 102):
                image.putpixel((x, y), (148, 156, 163))

        result = DominantColorExtractor().extract_with_labels(image)

        self.assertEqual("light_blue", result.color)
        self.assertEqual(["light_blue"], result.labels)

    def test_dominant_color_is_stable_across_repeated_tiny_person_worn_crops(self) -> None:
        image = Image.new("RGB", (41, 43), (246, 246, 246))
        for x in range(13, 29):
            for y in range(4, 15):
                image.putpixel((x, y), (178, 122, 82))
        for x in range(8, 33):
            for y in range(14, 40):
                image.putpixel((x, y), (45, 72, 114))
        for x in range(11, 31, 4):
            for y in range(14, 40):
                image.putpixel((x, y), (238, 238, 232))

        extractor = DominantColorExtractor()
        colors = [extractor.extract_with_labels(image).color for _ in range(6)]

        self.assertEqual(1, len(set(colors)))

    def test_analyze_uses_outerwear_core_color_region_to_avoid_skin_noise(self) -> None:
        class OuterwearColorExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (80, 120), (242, 242, 242))
                for x in range(0, 80):
                    for y in range(0, 120):
                        if 0 <= x < 16 or 64 <= x < 80 or 0 <= y < 22:
                            extracted.putpixel((x, y), (174, 112, 78))
                        elif 22 <= x < 58 and 24 <= y < 104:
                            extracted.putpixel((x, y), (24, 24, 26))
                        else:
                            extracted.putpixel((x, y), (232, 232, 226))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=category_hint or "outerwear",
                    source_classes=["jacket"],
                    bounds=CropBounds(left=0, top=0, right=80, bottom=120),
                    canvas_size=extracted.size,
                    visible_ratio=0.5,
                    confidence=0.91,
                    warnings=[],
                )

        output = PrecisionClothingAnalysisPipeline(
            extractor=OuterwearColorExtractor(),
            tagger=StubSiglipTagger(),
            category_classifier=StubCategoryClassifier([ScoredLabel("outerwear", 1.0)]),
        ).analyze(Image.new("RGB", (120, 160), "white"), category_hint="outerwear")

        self.assertIn(output.color, {"black", "charcoal"})

    def test_analyze_uses_shoe_core_color_region_to_avoid_foot_and_background_noise(self) -> None:
        class ShoeColorExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (120, 80), (245, 245, 245))
                for x in range(0, 120):
                    for y in range(0, 80):
                        if x < 24 or x >= 96 or y < 14:
                            extracted.putpixel((x, y), (166, 104, 66))
                        elif 30 <= x < 92 and 22 <= y < 62:
                            extracted.putpixel((x, y), (12, 12, 14))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=category_hint or "shoes",
                    source_classes=["shoe"],
                    bounds=CropBounds(left=0, top=0, right=120, bottom=80),
                    canvas_size=extracted.size,
                    visible_ratio=0.35,
                    confidence=0.91,
                    warnings=[],
                )

        output = PrecisionClothingAnalysisPipeline(
            extractor=ShoeColorExtractor(),
            tagger=StubSiglipTagger(),
            category_classifier=StubCategoryClassifier([ScoredLabel("shoes", 1.0)]),
        ).analyze(Image.new("RGB", (140, 100), "white"), category_hint="shoes")

        self.assertIn(output.color, {"black", "charcoal"})

    def test_analyze_uses_skin_suppressed_top_color_when_arms_dominate_crop(self) -> None:
        class TopSkinNoiseExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (82, 86), (246, 246, 246))
                for x in range(14, 68):
                    for y in range(20, 82):
                        extracted.putpixel((x, y), (172, 108, 72))
                for x in range(26, 56):
                    for y in range(28, 78):
                        extracted.putpixel((x, y), (48, 86, 164))
                for x in range(32, 54, 7):
                    for y in range(28, 78):
                        extracted.putpixel((x, y), (230, 230, 226))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=category_hint or "top",
                    source_classes=["shirt"],
                    bounds=CropBounds(left=0, top=0, right=82, bottom=86),
                    canvas_size=extracted.size,
                    visible_ratio=0.32,
                    confidence=0.72,
                    warnings=[],
                )

        output = PrecisionClothingAnalysisPipeline(
            extractor=TopSkinNoiseExtractor(),
            tagger=StubSiglipTagger(),
            category_classifier=StubCategoryClassifier([ScoredLabel("top", 1.0)]),
        ).analyze(Image.new("RGB", (120, 120), "white"), category_hint="top")

        self.assertIn(output.color, {"navy", "blue", "light_blue"})

    def test_analyze_normalizes_skin_suppressed_blue_gray_top_to_gray(self) -> None:
        class TopBlueGraySkinNoiseExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (82, 86), (246, 246, 246))
                for x in range(14, 68):
                    for y in range(20, 82):
                        extracted.putpixel((x, y), (174, 112, 78))
                for x in range(26, 56):
                    for y in range(28, 78):
                        extracted.putpixel((x, y), (145, 162, 168))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=category_hint or "top",
                    source_classes=["shirt"],
                    bounds=CropBounds(left=0, top=0, right=82, bottom=86),
                    canvas_size=extracted.size,
                    visible_ratio=0.32,
                    confidence=0.72,
                    warnings=[],
                )

        output = PrecisionClothingAnalysisPipeline(
            extractor=TopBlueGraySkinNoiseExtractor(),
            tagger=StubSiglipTagger(),
            category_classifier=StubCategoryClassifier([ScoredLabel("top", 1.0)]),
        ).analyze(Image.new("RGB", (120, 120), "white"), category_hint="top")

        self.assertEqual("gray", output.color)
        self.assertEqual("gray", output.color_labels[0])

    def test_analyze_uses_skin_suppressed_dress_color_when_skin_dominates_center(self) -> None:
        class DressSkinNoiseExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (88, 130), (246, 246, 246))
                for x in range(18, 70):
                    for y in range(10, 118):
                        extracted.putpixel((x, y), (174, 110, 75))
                for x in range(26, 62):
                    for y in range(48, 122):
                        extracted.putpixel((x, y), (28, 28, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=category_hint or "dress",
                    source_classes=["dress"],
                    bounds=CropBounds(left=0, top=0, right=88, bottom=130),
                    canvas_size=extracted.size,
                    visible_ratio=0.36,
                    confidence=0.82,
                    warnings=[],
                )

        output = PrecisionClothingAnalysisPipeline(
            extractor=DressSkinNoiseExtractor(),
            tagger=StubSiglipTagger(),
            category_classifier=StubCategoryClassifier([ScoredLabel("dress", 1.0)]),
        ).analyze(Image.new("RGB", (120, 160), "white"), category_hint="dress")

        self.assertIn(output.color, {"black", "charcoal"})

    def test_analyze_uses_outerwear_side_panel_color_when_small_shrug_panel_is_visible(self) -> None:
        class OuterwearSidePanelExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (90, 130), (246, 246, 246))
                for x in range(20, 70):
                    for y in range(16, 112):
                        extracted.putpixel((x, y), (172, 108, 72))
                for x in range(26, 58):
                    for y in range(48, 116):
                        extracted.putpixel((x, y), (160, 160, 160))
                for x in range(60, 82):
                    for y in range(22, 72):
                        extracted.putpixel((x, y), (176, 118, 140))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=category_hint or "outerwear",
                    source_classes=["cardigan"],
                    bounds=CropBounds(left=0, top=0, right=90, bottom=130),
                    canvas_size=extracted.size,
                    visible_ratio=0.34,
                    confidence=0.76,
                    warnings=[],
                )

        output = PrecisionClothingAnalysisPipeline(
            extractor=OuterwearSidePanelExtractor(),
            tagger=StubSiglipTagger(),
            category_classifier=StubCategoryClassifier([ScoredLabel("outerwear", 1.0)]),
        ).analyze(Image.new("RGB", (120, 160), "white"), category_hint="outerwear")

        self.assertIn(output.color, {"mauve", "pink", "rose"})

    def test_dominant_color_maps_commercial_palette_colors(self) -> None:
        cases = [
            ((250, 247, 224), "ivory"),
            ((74, 74, 74), "charcoal"),
            ((202, 222, 248), "light_blue"),
            ((150, 30, 42), "burgundy"),
            ((226, 188, 83), "gold"),
        ]

        extractor = DominantColorExtractor()

        for rgb, expected in cases:
            with self.subTest(expected=expected):
                image = Image.new("RGB", (120, 120), (245, 245, 245))
                for x in range(18, 102):
                    for y in range(18, 102):
                        image.putpixel((x, y), rgb)

                self.assertEqual(expected, extractor.extract(image))

    def test_dominant_color_marks_balanced_two_color_garment_as_multicolor(self) -> None:
        image = Image.new("RGB", (140, 120), (245, 245, 245))
        for x in range(24, 70):
            for y in range(16, 104):
                image.putpixel((x, y), (205, 34, 44))
        for x in range(70, 116):
            for y in range(16, 104):
                image.putpixel((x, y), (45, 105, 200))

        result = DominantColorExtractor().extract_with_labels(image)
        self.assertEqual("red", result.color)
        self.assertEqual(["red", "blue"], result.labels)

    def test_dominant_color_prefers_strong_impression_color_over_larger_neutral_area(self) -> None:
        image = Image.new("RGB", (140, 120), (245, 245, 245))
        for x in range(22, 118):
            for y in range(16, 104):
                image.putpixel((x, y), (125, 125, 125))
        for x in range(22, 58):
            for y in range(16, 104):
                image.putpixel((x, y), (210, 34, 44))

        self.assertEqual("red", DominantColorExtractor().extract(image))

    def test_dominant_color_uses_main_color_when_one_color_clearly_dominates(self) -> None:
        image = Image.new("RGB", (140, 120), (245, 245, 245))
        for x in range(22, 118):
            for y in range(16, 104):
                image.putpixel((x, y), (122, 122, 122))
        for x in range(22, 44):
            for y in range(16, 104):
                image.putpixel((x, y), (210, 34, 44))

        self.assertEqual("gray", DominantColorExtractor().extract(image))

    def test_analyze_respects_category_and_season_hints(self) -> None:
        tagger = StubSiglipTagger()
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(
            Image.new("RGB", (160, 160), "white"),
            category_hint="outerwear",
            season_hint="winter",
        )

        self.assertEqual("outerwear", output.category)
        self.assertEqual("winter", output.season)
        called_groups = [call[0] for call in tagger.top1_calls]
        self.assertNotIn(tuple(label.value for label in CATEGORY_PROMPTS), called_groups)
        self.assertNotIn(tuple(label.value for label in SEASON_PROMPTS), called_groups)

    def test_analyze_uses_clear_low_confidence_category_score(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("bottom", 0.31),
            ScoredLabel("dress", 0.13),
            ScoredLabel("top", 0.03),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bottom", output.category)

    def test_analyze_prefers_boots_when_footwear_scores_are_nearly_tied(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("shoes", 0.988),
            ScoredLabel("boots", 0.982),
            ScoredLabel("bottom", 0.20),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("boots", output.category)

    def test_analyze_uses_classifier_only_for_confident_outerwear_boundary(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.98),
            ScoredLabel("outerwear", 0.44),
            ScoredLabel("dress", 0.18),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("outerwear", 0.62),
            ScoredLabel("top", 0.36),
            ScoredLabel("dress", 0.02),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("outerwear", output.category)
        self.assertIn("category_classifier", output.tag_scores)

    def test_analyze_recovers_sleeveless_waistcoat_as_outerwear(self) -> None:
        class TallTorsoExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (327, 577), (205, 214, 204))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="top",
                    source_classes=["top, t-shirt, sweatshirt"],
                    bounds=CropBounds(left=106, top=138, right=433, bottom=715),
                    canvas_size=extracted.size,
                    visible_ratio=0.36,
                    confidence=0.91,
                    warnings=[],
                )

        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("top", 0.9944),
                ScoredLabel("dress", 0.8564),
                ScoredLabel("bottom", 0.7789),
                ScoredLabel("bag", 0.6513),
                ScoredLabel("outerwear", 0.4514),
            ],
            top_outerwear_boundary_scores=[
                ScoredLabel("top_tank", 0.9974),
                ScoredLabel("top_blouse", 0.9963),
                ScoredLabel("outerwear_cardigan", 0.9962),
                ScoredLabel("outerwear_vest", 0.9936),
            ],
            detail_scores=[
                ScoredLabel("sleeveless", 0.9876),
                ScoredLabel("cropped", 0.9570),
                ScoredLabel("buttoned", 0.7239),
                ScoredLabel("pocket", 0.7068),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.9659),
            ScoredLabel("bottom", 0.0084),
            ScoredLabel("outerwear", 0.0011),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallTorsoExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("outerwear", output.category)
        self.assertIn("top_outerwear_boundary", output.tag_scores)

    def test_analyze_recovers_sleeveless_jacket_over_strong_top_classifier(self) -> None:
        class SleevelessJacketExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (106, 160), (205, 214, 204))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["classical_foreground"],
                    bounds=CropBounds(left=4, top=0, right=110, bottom=160),
                    canvas_size=extracted.size,
                    visible_ratio=0.88,
                    confidence=0.0,
                    warnings=["detector_no_detections"],
                )

        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("top", 0.993),
                ScoredLabel("outerwear", 0.947),
                ScoredLabel("bottom", 0.895),
                ScoredLabel("dress", 0.872),
            ],
            top_outerwear_boundary_scores=[
                ScoredLabel("top_tank", 0.999),
                ScoredLabel("top_blouse", 0.998),
                ScoredLabel("outerwear_vest", 0.997),
                ScoredLabel("outerwear_cardigan", 0.993),
            ],
            detail_scores=[
                ScoredLabel("sleeveless", 0.989),
                ScoredLabel("cropped", 0.980),
                ScoredLabel("pocket", 0.901),
                ScoredLabel("buttoned", 0.757),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.985),
            ScoredLabel("dress", 0.007),
            ScoredLabel("outerwear", 0.0002),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=SleevelessJacketExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 200), "white"))

        self.assertEqual("outerwear", output.category)

    def test_analyze_recovers_buttoned_collared_shirt_from_low_confidence_outerwear(self) -> None:
        class ShirtExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (260, 390), (112, 126, 120))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["classical_foreground"],
                    bounds=CropBounds(left=90, top=38, right=350, bottom=428),
                    canvas_size=extracted.size,
                    visible_ratio=0.28,
                    confidence=0.0,
                    warnings=["detector_no_detections"],
                )

        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("outerwear", 0.6161),
                ScoredLabel("bottom", 0.3724),
                ScoredLabel("top", 0.1749),
                ScoredLabel("dress", 0.1200),
            ],
            detail_scores=[
                ScoredLabel("collared", 0.9928),
                ScoredLabel("short_sleeve", 0.9912),
                ScoredLabel("buttoned", 0.9758),
                ScoredLabel("pocket", 0.9188),
                ScoredLabel("long_sleeve", 0.8951),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.3925),
            ScoredLabel("accessory", 0.2767),
            ScoredLabel("bottom", 0.1596),
            ScoredLabel("outerwear", 0.0420),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=ShirtExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (480, 640), "white"))

        self.assertEqual("top", output.category)

    def test_analyze_keeps_collared_buttoned_shirt_over_moderate_outerwear_noise(self) -> None:
        class ShirtExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (90, 124), (112, 126, 120))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["classical_foreground"],
                    bounds=CropBounds(left=14, top=6, right=104, bottom=130),
                    canvas_size=extracted.size,
                    visible_ratio=0.25,
                    confidence=0.0,
                    warnings=["detector_no_detections"],
                )

        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("outerwear", 0.699),
                ScoredLabel("dress", 0.519),
                ScoredLabel("top", 0.388),
                ScoredLabel("bottom", 0.255),
            ],
            detail_scores=[
                ScoredLabel("collared", 0.997),
                ScoredLabel("long_sleeve", 0.996),
                ScoredLabel("buttoned", 0.991),
                ScoredLabel("pocket", 0.979),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("accessory", 0.346),
            ScoredLabel("shoes", 0.243),
            ScoredLabel("top", 0.137),
            ScoredLabel("outerwear", 0.134),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=ShirtExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 200), "white"))

        self.assertEqual("top", output.category)

    def test_analyze_recovers_wide_shallow_shorts_crop_from_classifier_tie(self) -> None:
        class ShallowBottomExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (252, 118), (35, 35, 35))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="top",
                    source_classes=["top, t-shirt, sweatshirt"],
                    bounds=CropBounds(left=174, top=0, right=426, bottom=118),
                    canvas_size=extracted.size,
                    visible_ratio=0.062,
                    confidence=0.72,
                    warnings=["low_segmentation_confidence"],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.9940),
            ScoredLabel("outerwear", 0.9734),
            ScoredLabel("dress", 0.9557),
            ScoredLabel("bottom", 0.7852),
            ScoredLabel("bag", 0.2840),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("bottom", 0.3262),
            ScoredLabel("top", 0.3236),
            ScoredLabel("shoes", 0.1904),
            ScoredLabel("outerwear", 0.0132),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=ShallowBottomExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (600, 800), "white"))

        self.assertEqual("bottom", output.category)

    def test_analyze_extracts_bottom_color_from_upper_garment_region(self) -> None:
        class BottomWithLegsExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (120, 240), (235, 178, 150))
                for x in range(0, 120):
                    for y in range(0, 135):
                        extracted.putpixel((x, y), (18, 20, 22))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="bottom",
                    source_classes=["classical_resolved_category_focus"],
                    bounds=CropBounds(left=120, top=320, right=240, bottom=560),
                    canvas_size=extracted.size,
                    visible_ratio=0.18,
                    confidence=0.0,
                    warnings=["resolved_category_recrop"],
                )

        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=BottomWithLegsExtractor(),
            tagger=StubSiglipTagger(),
        )

        output = pipeline.analyze(Image.new("RGB", (600, 800), "white"), category_hint="bottom")

        self.assertEqual("bottom", output.category)
        self.assertEqual("black", output.color)

    def test_analyze_extracts_top_color_from_torso_region_to_avoid_skin(self) -> None:
        class WornTopExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (120, 220), (248, 248, 248))
                for x in range(38, 82):
                    for y in range(0, 48):
                        extracted.putpixel((x, y), (225, 166, 136))
                for x in list(range(0, 26)) + list(range(94, 120)):
                    for y in range(58, 170):
                        extracted.putpixel((x, y), (225, 166, 136))
                for x in range(22, 98):
                    for y in range(50, 192):
                        extracted.putpixel((x, y), (126, 126, 126))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="top",
                    source_classes=["shirt"],
                    bounds=CropBounds(left=120, top=60, right=240, bottom=280),
                    canvas_size=extracted.size,
                    visible_ratio=0.24,
                    confidence=0.86,
                    warnings=[],
                )

        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=WornTopExtractor(),
            tagger=StubSiglipTagger(),
        )

        output = pipeline.analyze(Image.new("RGB", (360, 420), "white"), category_hint="top")

        self.assertEqual("top", output.category)
        self.assertIn(output.color, {"gray", "charcoal"})

    def test_analyze_extracts_outerwear_color_from_side_panels_over_inner_layer_and_skin(self) -> None:
        class WornOuterwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (120, 220), (248, 248, 248))
                for x in range(38, 82):
                    for y in range(0, 46):
                        extracted.putpixel((x, y), (225, 166, 136))
                for x in range(44, 76):
                    for y in range(56, 180):
                        extracted.putpixel((x, y), (242, 238, 216))
                for x in list(range(16, 48)) + list(range(72, 104)):
                    for y in range(48, 188):
                        extracted.putpixel((x, y), (32, 32, 34))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="outerwear",
                    source_classes=["jacket"],
                    bounds=CropBounds(left=100, top=40, right=220, bottom=260),
                    canvas_size=extracted.size,
                    visible_ratio=0.24,
                    confidence=0.88,
                    warnings=[],
                )

        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=WornOuterwearExtractor(),
            tagger=StubSiglipTagger(),
        )

        output = pipeline.analyze(Image.new("RGB", (360, 420), "white"), category_hint="outerwear")

        self.assertEqual("outerwear", output.category)
        self.assertIn(output.color, {"black", "charcoal"})

    def test_analyze_keeps_zero_shot_boots_over_classifier_shoes(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("shoes", 0.988),
            ScoredLabel("boots", 0.982),
            ScoredLabel("accessory", 0.20),
            ScoredLabel("top", 0.12),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.64),
            ScoredLabel("boots", 0.30),
            ScoredLabel("top", 0.06),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("boots", output.category)
        self.assertEqual("ankle_boot", output.subtype)
        self.assertEqual("footwear_high_shaft", output.tryon_slot_hint)
        self.assertNotIn("boots", output.style_tags)

    def test_analyze_keeps_worn_boots_when_classifier_strongly_prefers_shoes(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("boots", 0.9979),
            ScoredLabel("shoes", 0.9841),
            ScoredLabel("bottom", 0.7873),
            ScoredLabel("bag", 0.1306),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.9646),
            ScoredLabel("bottom", 0.0130),
            ScoredLabel("bag", 0.0125),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("boots", output.category)
        self.assertEqual("footwear_high_shaft", output.tryon_slot_hint)

    def test_analyze_recovers_low_ankle_bootie_when_boundary_prompt_is_decisive(self) -> None:
        class WideFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (844, 580), (28, 28, 32))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["bag, wallet"],
                    bounds=CropBounds(left=160, top=115, right=1004, bottom=695),
                    canvas_size=extracted.size,
                    visible_ratio=0.38,
                    confidence=0.70,
                    warnings=[],
                )

        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("shoes", 0.9992),
                ScoredLabel("boots", 0.9983),
                ScoredLabel("dress", 0.6701),
                ScoredLabel("bottom", 0.5052),
                ScoredLabel("bag", 0.3530),
            ],
            footwear_boundary_scores=[
                ScoredLabel("boots", 0.9998),
                ScoredLabel("shoes", 0.9992),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.9875),
            ScoredLabel("dress", 0.0095),
            ScoredLabel("boots", 0.0001),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=WideFootwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("boots", output.category)
        self.assertEqual("footwear_high_shaft", output.tryon_slot_hint)

    def test_analyze_uses_boundary_prompt_for_tall_worn_footwear_boots(self) -> None:
        class TallFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (247, 508), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["shoe"],
                    bounds=CropBounds(left=617, top=516, right=864, bottom=1024),
                    canvas_size=extracted.size,
                    visible_ratio=0.13,
                    confidence=0.86,
                    warnings=[],
                )

        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("shoes", 0.8461),
                ScoredLabel("bottom", 0.6357),
                ScoredLabel("boots", 0.6223),
                ScoredLabel("bag", 0.2032),
            ],
            footwear_boundary_scores=[
                ScoredLabel("boots", 0.9965),
                ScoredLabel("shoes", 0.8461),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.7274),
            ScoredLabel("dress", 0.1151),
            ScoredLabel("bottom", 0.0699),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallFootwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("boots", output.category)
        self.assertEqual("footwear_high_shaft", output.tryon_slot_hint)

    def test_analyze_keeps_low_footwear_as_shoes_when_classifier_is_decisive(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("boots", 0.996),
            ScoredLabel("shoes", 0.995),
            ScoredLabel("accessory", 0.30),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.996),
            ScoredLabel("boots", 0.001),
            ScoredLabel("bag", 0.001),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)
        self.assertEqual("footwear_low", output.tryon_slot_hint)

    def test_analyze_keeps_shoes_when_boots_tie_is_from_noisy_heel_crop(self) -> None:
        class UnhintedExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                result = super().extract(image, category_hint=None, mode=mode)
                return GarmentExtractionResult(
                    image=result.image,
                    mode=result.mode,
                    category=None,
                    source_classes=result.source_classes,
                    bounds=result.bounds,
                    canvas_size=result.canvas_size,
                    visible_ratio=result.visible_ratio,
                    confidence=result.confidence,
                    warnings=result.warnings,
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("shoes", 0.999),
            ScoredLabel("accessory", 0.997),
            ScoredLabel("boots", 0.994),
            ScoredLabel("top", 0.988),
            ScoredLabel("bottom", 0.986),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=UnhintedExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)

    def test_analyze_recovers_bag_from_overbroad_accessory_score_when_classifier_agrees(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.999),
            ScoredLabel("bag", 0.986),
            ScoredLabel("bottom", 0.88),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("bag", 0.58),
            ScoredLabel("accessory", 0.06),
            ScoredLabel("boots", 0.04),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bag", output.category)
        self.assertEqual("carried_item", output.tryon_slot_hint)

    def test_analyze_recovers_shoes_from_overbroad_accessory_score_when_footwear_signal_is_strong(self) -> None:
        class TallFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (64, 118), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["shoe"],
                    bounds=CropBounds(left=20, top=10, right=84, bottom=128),
                    canvas_size=extracted.size,
                    visible_ratio=0.22,
                    confidence=0.91,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.881),
            ScoredLabel("shoes", 0.748),
            ScoredLabel("boots", 0.260),
            ScoredLabel("bag", 0.230),
            ScoredLabel("top", 0.205),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallFootwearExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)

    def test_analyze_uses_confident_classifier_shoes_to_correct_accessory_noise(self) -> None:
        class TallFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (58, 109), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["shoe"],
                    bounds=CropBounds(left=10, top=12, right=68, bottom=121),
                    canvas_size=extracted.size,
                    visible_ratio=0.16,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("bag", 0.999),
            ScoredLabel("accessory", 0.983),
            ScoredLabel("shoes", 0.981),
            ScoredLabel("boots", 0.972),
            ScoredLabel("dress", 0.905),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.59),
            ScoredLabel("bag", 0.37),
            ScoredLabel("accessory", 0.02),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallFootwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)

    def test_analyze_uses_very_confident_classifier_shoes_when_zero_shot_footwear_is_weaker(self) -> None:
        class TallFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (57, 136), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["shoe"],
                    bounds=CropBounds(left=10, top=12, right=67, bottom=148),
                    canvas_size=extracted.size,
                    visible_ratio=0.16,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.994),
            ScoredLabel("bag", 0.911),
            ScoredLabel("boots", 0.811),
            ScoredLabel("shoes", 0.770),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.98),
            ScoredLabel("bag", 0.01),
            ScoredLabel("accessory", 0.004),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallFootwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)

    def test_analyze_recovers_shoes_when_bag_score_overwhelms_footwear_crop(self) -> None:
        class TallFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (50, 77), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["shoe"],
                    bounds=CropBounds(left=10, top=12, right=60, bottom=89),
                    canvas_size=extracted.size,
                    visible_ratio=0.16,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("bag", 0.990),
            ScoredLabel("top", 0.937),
            ScoredLabel("dress", 0.825),
            ScoredLabel("shoes", 0.792),
            ScoredLabel("boots", 0.760),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.846),
            ScoredLabel("top", 0.115),
            ScoredLabel("accessory", 0.016),
            ScoredLabel("bag", 0.015),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallFootwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)

    def test_analyze_recovers_shoes_when_accessory_score_overwhelms_tall_footwear_crop(self) -> None:
        class TallFootwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (57, 136), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["shoe"],
                    bounds=CropBounds(left=10, top=12, right=67, bottom=148),
                    canvas_size=extracted.size,
                    visible_ratio=0.16,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.994),
            ScoredLabel("bag", 0.911),
            ScoredLabel("boots", 0.811),
            ScoredLabel("shoes", 0.769),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.533),
            ScoredLabel("bag", 0.304),
            ScoredLabel("accessory", 0.139),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallFootwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("shoes", output.category)

    def test_analyze_uses_confident_classifier_dress_for_tall_full_body_crop(self) -> None:
        class TallDressExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (263, 466), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["dress"],
                    bounds=CropBounds(left=10, top=12, right=273, bottom=478),
                    canvas_size=extracted.size,
                    visible_ratio=0.42,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.998),
            ScoredLabel("outerwear", 0.990),
            ScoredLabel("dress", 0.987),
            ScoredLabel("bottom", 0.882),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("dress", 0.986),
            ScoredLabel("bottom", 0.006),
            ScoredLabel("top", 0.004),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallDressExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("dress", output.category)

    def test_analyze_recovers_tall_dress_when_outerwear_score_is_overbroad(self) -> None:
        class TallDressExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (256, 503), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["dress"],
                    bounds=CropBounds(left=10, top=12, right=266, bottom=515),
                    canvas_size=extracted.size,
                    visible_ratio=0.42,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("outerwear", 0.999),
            ScoredLabel("top", 0.996),
            ScoredLabel("dress", 0.986),
            ScoredLabel("bottom", 0.807),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("outerwear", 0.426),
            ScoredLabel("dress", 0.193),
            ScoredLabel("top", 0.014),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallDressExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("dress", output.category)
        self.assertEqual("full_body_dress", output.tryon_slot_hint)

    def test_analyze_recovers_jumpsuit_when_top_score_barely_leads_dress(self) -> None:
        class JumpsuitExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (258, 345), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["jumpsuit"],
                    bounds=CropBounds(left=10, top=12, right=268, bottom=357),
                    canvas_size=extracted.size,
                    visible_ratio=0.42,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.999),
            ScoredLabel("dress", 0.997),
            ScoredLabel("outerwear", 0.990),
            ScoredLabel("bottom", 0.894),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("dress", 0.889),
            ScoredLabel("top", 0.057),
            ScoredLabel("outerwear", 0.053),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=JumpsuitExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("dress", output.category)

    def test_analyze_does_not_turn_strong_classifier_top_into_dress(self) -> None:
        class TallTopExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (118, 315), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["top"],
                    bounds=CropBounds(left=10, top=12, right=128, bottom=327),
                    canvas_size=extracted.size,
                    visible_ratio=0.30,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.999),
            ScoredLabel("dress", 0.987),
            ScoredLabel("bottom", 0.959),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.966),
            ScoredLabel("dress", 0.032),
            ScoredLabel("bag", 0.001),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallTopExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("top", output.category)

    def test_analyze_does_not_turn_strong_classifier_outerwear_into_dress(self) -> None:
        class TallOuterwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (281, 433), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["coat"],
                    bounds=CropBounds(left=10, top=12, right=291, bottom=445),
                    canvas_size=extracted.size,
                    visible_ratio=0.38,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.995),
            ScoredLabel("outerwear", 0.985),
            ScoredLabel("dress", 0.979),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("outerwear", 0.879),
            ScoredLabel("dress", 0.082),
            ScoredLabel("top", 0.034),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallOuterwearExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("outerwear", output.category)

    def test_analyze_uses_confident_classifier_bottom_over_dress_noise(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("dress", 0.940),
            ScoredLabel("bottom", 0.761),
            ScoredLabel("top", 0.643),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("bottom", 0.970),
            ScoredLabel("dress", 0.017),
            ScoredLabel("top", 0.007),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bottom", output.category)

    def test_analyze_uses_high_classifier_bottom_over_dress_noise(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("dress", 0.940),
            ScoredLabel("bottom", 0.761),
            ScoredLabel("top", 0.643),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("bottom", 0.879),
            ScoredLabel("dress", 0.069),
            ScoredLabel("top", 0.049),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bottom", output.category)

    def test_analyze_recovers_top_when_bottom_score_barely_leads_but_classifier_is_decisive(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("bottom", 0.990),
            ScoredLabel("top", 0.931),
            ScoredLabel("dress", 0.905),
            ScoredLabel("outerwear", 0.685),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.868),
            ScoredLabel("bottom", 0.087),
            ScoredLabel("dress", 0.041),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("top", output.category)

    def test_analyze_uses_confident_classifier_bag_over_boots_noise(self) -> None:
        class TallBagExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (71, 158), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["bag"],
                    bounds=CropBounds(left=10, top=12, right=81, bottom=170),
                    canvas_size=extracted.size,
                    visible_ratio=0.16,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("boots", 0.998),
            ScoredLabel("shoes", 0.994),
            ScoredLabel("bottom", 0.894),
            ScoredLabel("bag", 0.862),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("bag", 0.982),
            ScoredLabel("shoes", 0.011),
            ScoredLabel("top", 0.004),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallBagExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bag", output.category)

    def test_analyze_recovers_bag_when_accessory_score_is_only_slightly_higher(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.999),
            ScoredLabel("bottom", 0.990),
            ScoredLabel("bag", 0.988),
            ScoredLabel("boots", 0.956),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("accessory", 0.300),
            ScoredLabel("bag", 0.291),
            ScoredLabel("bottom", 0.261),
            ScoredLabel("shoes", 0.046),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bag", output.category)

    def test_analyze_recovers_bag_when_classifier_supports_bag_over_top_noise(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.983),
            ScoredLabel("bag", 0.897),
            ScoredLabel("accessory", 0.640),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("bag", 0.61),
            ScoredLabel("top", 0.06),
            ScoredLabel("accessory", 0.03),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bag", output.category)

    def test_analyze_recovers_bag_when_detector_source_is_wrong_dress(self) -> None:
        class WrongDressExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (96, 140), (120, 80, 50))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="dress",
                    source_classes=["dress"],
                    bounds=CropBounds(left=8, top=4, right=104, bottom=144),
                    canvas_size=extracted.size,
                    visible_ratio=0.38,
                    confidence=0.61,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("bag", 0.999),
            ScoredLabel("accessory", 0.414),
            ScoredLabel("bottom", 0.381),
            ScoredLabel("dress", 0.331),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("shoes", 0.487),
            ScoredLabel("bag", 0.442),
            ScoredLabel("accessory", 0.064),
            ScoredLabel("dress", 0.001),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=WrongDressExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bag", output.category)

    def test_analyze_recovers_accessory_from_footwear_noise_when_classifier_supports_accessory(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("shoes", 0.958),
            ScoredLabel("accessory", 0.880),
            ScoredLabel("bag", 0.400),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("accessory", 0.64),
            ScoredLabel("shoes", 0.35),
            ScoredLabel("bag", 0.02),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("accessory", output.category)

    def test_analyze_recovers_watch_accessory_from_boots_prompt_noise_when_classifier_supports_accessory(self) -> None:
        tagger = StubSiglipTagger(
            category_scores=[
                ScoredLabel("boots", 0.6036),
                ScoredLabel("bag", 0.5567),
                ScoredLabel("outerwear", 0.3979),
                ScoredLabel("accessory", 0.2455),
                ScoredLabel("shoes", 0.0865),
            ],
            footwear_boundary_scores=[
                ScoredLabel("boots", 0.6393),
                ScoredLabel("shoes", 0.0865),
            ],
        )
        classifier = StubCategoryClassifier([
            ScoredLabel("accessory", 0.4310),
            ScoredLabel("shoes", 0.3195),
            ScoredLabel("bag", 0.1713),
            ScoredLabel("boots", 0.0012),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("accessory", output.category)

    def test_analyze_recovers_dress_when_classifier_supports_tall_dress_over_top_noise(self) -> None:
        class TallDressExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (250, 460), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["dress"],
                    bounds=CropBounds(left=10, top=12, right=260, bottom=472),
                    canvas_size=extracted.size,
                    visible_ratio=0.42,
                    confidence=0.88,
                    warnings=[],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.998),
            ScoredLabel("dress", 0.986),
            ScoredLabel("outerwear", 0.650),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.23),
            ScoredLabel("dress", 0.71),
            ScoredLabel("outerwear", 0.04),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallDressExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("dress", output.category)

    def test_analyze_keeps_clear_tall_dress_over_accessory_classifier_noise(self) -> None:
        class TallDressExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (120, 170), (24, 26, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category=None,
                    source_classes=["classical_foreground"],
                    bounds=CropBounds(left=16, top=10, right=136, bottom=180),
                    canvas_size=extracted.size,
                    visible_ratio=0.33,
                    confidence=0.0,
                    warnings=["detector_no_detections"],
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("dress", 0.984),
            ScoredLabel("accessory", 0.548),
            ScoredLabel("bottom", 0.379),
            ScoredLabel("top", 0.099),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("accessory", 0.697),
            ScoredLabel("dress", 0.221),
            ScoredLabel("shoes", 0.046),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallDressExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 200), "white"))

        self.assertEqual("dress", output.category)

    def test_analyze_re_resolves_category_after_recrop_when_new_crop_scores_are_clear(self) -> None:
        class RecropSensitiveTagger(StubSiglipTagger):
            def __init__(self) -> None:
                super().__init__()
                self.category_rank_calls = 0

            def ranked(
                self,
                embedding: np.ndarray,
                labels: list[PromptedLabel],
                limit: int,
            ) -> list[ScoredLabel]:
                if [label.value for label in labels] == [label.value for label in CATEGORY_PROMPTS]:
                    self.category_rank_calls += 1
                    if self.category_rank_calls == 1:
                        return [
                            ScoredLabel("accessory", 0.91),
                            ScoredLabel("dress", 0.34),
                            ScoredLabel("top", 0.20),
                        ][:limit]
                    return [
                        ScoredLabel("dress", 0.98),
                        ScoredLabel("accessory", 0.54),
                        ScoredLabel("bottom", 0.30),
                    ][:limit]
                return super().ranked(embedding, labels, limit)

        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=RecropSensitiveTagger(),
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("dress", output.category)

    def test_analyze_keeps_accessory_when_footwear_score_is_shape_noise_on_scarf_like_crop(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.999),
            ScoredLabel("top", 0.938),
            ScoredLabel("bottom", 0.902),
            ScoredLabel("shoes", 0.829),
            ScoredLabel("boots", 0.715),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("accessory", output.category)

    def test_analyze_recovers_top_from_near_tied_accessory_score_when_classifier_does_not_support_accessory(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.994),
            ScoredLabel("top", 0.990),
            ScoredLabel("bottom", 0.965),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.78),
            ScoredLabel("outerwear", 0.16),
            ScoredLabel("accessory", 0.01),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("top", output.category)

    def test_analyze_recovers_top_from_overbroad_accessory_when_classifier_strongly_supports_top(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.995),
            ScoredLabel("top", 0.918),
            ScoredLabel("bottom", 0.902),
            ScoredLabel("shoes", 0.811),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.82),
            ScoredLabel("outerwear", 0.10),
            ScoredLabel("accessory", 0.05),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("top", output.category)

    def test_analyze_recovers_bag_when_top_score_is_overbroad_for_carried_item(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("top", 0.997),
            ScoredLabel("bottom", 0.987),
            ScoredLabel("outerwear", 0.932),
            ScoredLabel("bag", 0.931),
            ScoredLabel("accessory", 0.898),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.63),
            ScoredLabel("bag", 0.27),
            ScoredLabel("accessory", 0.04),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("bag", output.category)

    def test_analyze_keeps_accessory_when_classifier_top_signal_is_not_confident(self) -> None:
        class UnhintedExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                result = super().extract(image, category_hint=None, mode=mode)
                return GarmentExtractionResult(
                    image=result.image,
                    mode=result.mode,
                    category=None,
                    source_classes=result.source_classes,
                    bounds=result.bounds,
                    canvas_size=result.canvas_size,
                    visible_ratio=result.visible_ratio,
                    confidence=result.confidence,
                    warnings=result.warnings,
                )

        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.999),
            ScoredLabel("top", 0.995),
            ScoredLabel("bottom", 0.990),
        ])
        classifier = StubCategoryClassifier([
            ScoredLabel("top", 0.69),
            ScoredLabel("bottom", 0.16),
            ScoredLabel("accessory", 0.08),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=UnhintedExtractor(),
            tagger=tagger,
            category_classifier=classifier,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("accessory", output.category)

    def test_analyze_keeps_clear_accessory_when_no_garment_signal_is_close(self) -> None:
        tagger = StubSiglipTagger(category_scores=[
            ScoredLabel("accessory", 0.92),
            ScoredLabel("top", 0.62),
            ScoredLabel("shoes", 0.41),
            ScoredLabel("bag", 0.30),
        ])
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=StubExtractor(),
            tagger=tagger,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"))

        self.assertEqual("accessory", output.category)

    def test_rectangular_cropper_falls_back_when_hint_has_no_matching_detection(self) -> None:
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=30, top=55, right=130, bottom=150),
                    confidence=0.92,
                    class_name="top",
                )
            ]
        )
        cropper = RectangularGarmentCropper(detector=detector)

        result = cropper.extract(Image.new("RGB", (160, 180), "white"), category_hint="accessory")

        self.assertEqual("rectangular_fallback_crop", result.mode)
        self.assertEqual("accessory", result.category)
        self.assertEqual(["classical_foreground"], result.source_classes)
        self.assertIn("detector_no_matching_category", result.warnings)

    def test_analyze_refines_near_tied_tall_outerwear_from_jacket_to_coat_slot(self) -> None:
        class TallOuterwearExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (120, 170), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="outerwear",
                    source_classes=["coat"],
                    bounds=CropBounds(left=20, top=10, right=140, bottom=180),
                    canvas_size=extracted.size,
                    visible_ratio=0.42,
                    confidence=0.91,
                    warnings=[],
                )

        subtype = StubSubtypeClassifier(ClothingSubtypeResult(
            subtype="jacket",
            tryon_slot_hint="outer_layer",
            scores=[
                ScoredLabel("jacket", 0.999),
                ScoredLabel("coat", 0.994),
            ],
        ))
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallOuterwearExtractor(),
            tagger=StubSiglipTagger(),
            subtype_classifier=subtype,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 160), "white"), category_hint="outerwear")

        self.assertEqual("coat", output.subtype)
        self.assertEqual("outer_layer_long", output.tryon_slot_hint)

    def test_analyze_refines_very_tall_near_tied_dress_to_jumpsuit_slot(self) -> None:
        class TallExtractor(StubExtractor):
            def extract(
                self,
                image: Image.Image,
                category_hint: str | None = None,
                mode: str = "fast",
            ) -> GarmentExtractionResult:
                extracted = Image.new("RGB", (100, 420), (30, 30, 30))
                return GarmentExtractionResult(
                    image=extracted,
                    mode=mode,
                    category="dress",
                    source_classes=["jumpsuit"],
                    bounds=CropBounds(left=20, top=10, right=120, bottom=430),
                    canvas_size=extracted.size,
                    visible_ratio=0.42,
                    confidence=0.91,
                    warnings=[],
                )

        subtype = StubSubtypeClassifier(ClothingSubtypeResult(
            subtype="dress",
            tryon_slot_hint="full_body_dress",
            scores=[
                ScoredLabel("dress", 0.999),
                ScoredLabel("jumpsuit", 0.994),
            ],
        ))
        pipeline = PrecisionClothingAnalysisPipeline(
            extractor=TallExtractor(),
            tagger=StubSiglipTagger(),
            subtype_classifier=subtype,
        )

        output = pipeline.analyze(Image.new("RGB", (160, 460), "white"), category_hint="dress")

        self.assertEqual("jumpsuit", output.subtype)
        self.assertEqual("full_body_pants", output.tryon_slot_hint)

    def test_rectangular_cropper_returns_plain_rgb_box_crop(self) -> None:
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=30, top=20, right=90, bottom=80),
                    confidence=0.93,
                    class_name="jacket",
                    mask=None,
                )
            ]
        )
        cropper = RectangularGarmentCropper(detector=detector)
        image = Image.new("RGB", (140, 120), "white")

        result = cropper.extract(image, category_hint="outerwear")

        self.assertEqual("outerwear", result.category)
        self.assertEqual("rectangular_crop", result.mode)
        self.assertEqual("RGB", result.image.mode)
        self.assertEqual(["jacket"], result.source_classes)
        self.assertLess(result.bounds.left, 30)
        self.assertGreater(result.bounds.right, 90)

    def test_rectangular_cropper_falls_back_to_classical_crop_when_detector_finds_nothing(self) -> None:
        cropper = RectangularGarmentCropper(detector=StubDetector([]))
        image = Image.new("RGB", (140, 120), "white")
        for x in range(42, 98):
            for y in range(22, 104):
                image.putpixel((x, y), (210, 34, 44))

        result = cropper.extract(image)

        self.assertEqual("rectangular_fallback_crop", result.mode)
        self.assertIsNone(result.category)
        self.assertEqual(["classical_foreground"], result.source_classes)
        self.assertIn("detector_no_detections", result.warnings)
        self.assertLess(result.bounds.left, 42)
        self.assertGreater(result.bounds.right, 98)

    def test_rectangular_cropper_expands_open_jacket_to_matching_left_panel(self) -> None:
        detector = StubDetector(
            [
                DetectedRegion(
                    bounds=CropBounds(left=66, top=20, right=96, bottom=82),
                    confidence=0.94,
                    class_name="jacket",
                    mask=None,
                )
            ]
        )
        cropper = RectangularGarmentCropper(detector=detector)
        image = Image.new("RGB", (130, 110), (245, 245, 245))
        for x in range(22, 48):
            for y in range(24, 84):
                image.putpixel((x, y), (38, 54, 78))
        for x in range(66, 97):
            for y in range(20, 83):
                image.putpixel((x, y), (38, 54, 78))

        result = cropper.extract(image, category_hint="outerwear")

        self.assertLessEqual(result.bounds.left, 16)
        self.assertGreaterEqual(result.bounds.right, 102)
        self.assertEqual("RGB", result.image.mode)
        self.assertEqual(["jacket"], result.source_classes)

    def test_opencv_inpainter_fills_small_internal_hole(self) -> None:
        image = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
        for x in range(20, 76):
            for y in range(18, 78):
                image.putpixel((x, y), (110, 140, 180, 255))
        for x in range(42, 53):
            for y in range(40, 51):
                image.putpixel((x, y), (0, 0, 0, 0))

        result = OpenCvGarmentInpainter().refine(image, category="top")

        self.assertTrue(result.applied)
        self.assertEqual("opencv_telea", result.method)
        self.assertIn("small_holes_inpainted", result.notes)
        self.assertGreater(result.image.getpixel((47, 45))[3], 16)

    def test_opencv_inpainter_does_not_fill_normal_bottom_silhouette_gaps(self) -> None:
        image = Image.new("RGBA", (96, 128), (0, 0, 0, 0))
        for x in range(24, 72):
            for y in range(14, 48):
                image.putpixel((x, y), (80, 120, 190, 255))
        for x in range(24, 44):
            for y in range(48, 116):
                image.putpixel((x, y), (80, 120, 190, 255))
        for x in range(52, 72):
            for y in range(48, 116):
                image.putpixel((x, y), (80, 120, 190, 255))

        result = OpenCvGarmentInpainter().refine(image, category="bottom")

        self.assertFalse(result.applied)
        self.assertEqual("none", result.method)
        self.assertEqual([], result.notes)
        self.assertEqual(0.0, result.fill_ratio)
        self.assertIsNone(result.mask.getbbox())

    def test_opencv_inpainter_does_not_mark_outerwear_open_front_as_missing_pixels(self) -> None:
        image = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        for x in range(24, 58):
            for y in range(18, 112):
                image.putpixel((x, y), (30, 35, 42, 255))
        for x in range(70, 104):
            for y in range(18, 112):
                image.putpixel((x, y), (30, 35, 42, 255))

        result = OpenCvGarmentInpainter().refine(image, category="outerwear")

        self.assertFalse(result.applied)
        self.assertEqual("none", result.method)
        self.assertEqual([], result.notes)
        self.assertEqual(0.0, result.fill_ratio)
        self.assertIsNone(result.mask.getbbox())


if __name__ == "__main__":
    unittest.main()
