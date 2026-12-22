from __future__ import annotations

import os
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image

from ai.inference.clothing_category_classifier import ClothingCategoryClassifier
from ai.inference.clothing_subtype_classifier import (
    ClothingSubtypeClassifier,
    ClothingSubtypeResult,
)
from ai.inference.dominant_color_extractor import DominantColorExtractor, DominantColorResult
from ai.inference.fashion_siglip_tagger import FashionSiglipTagger, PromptedLabel, ScoredLabel
from ai.inference.representative_cropper import (
    ClassicalRepresentativeCropper,
    CropBounds,
    DetectedRegion,
    RegionDetector,
    YoloFashionpediaDetector,
)
from ai.inference.region_detector_composition import (
    AuxiliaryCategoryRegionDetector,
    TiledRegionDetector,
    category_for_class,
)
from ai.pipelines.virtual_tryon_garment_extraction import GARMENT_GROUPS, GarmentExtractionResult


CATEGORY_PROMPTS = [
    PromptedLabel("top", "a product photo of a top, shirt, blouse, t-shirt, sweater, hoodie, tank top, or camisole"),
    PromptedLabel("bottom", "a product photo of pants, trousers, jeans, shorts, skirt, or leggings"),
    PromptedLabel("outerwear", "a product photo of outerwear, jacket, coat, blazer, cardigan, waistcoat, vest, or windbreaker"),
    PromptedLabel("dress", "a product photo of a dress, jumpsuit, or romper"),
    PromptedLabel("shoes", "a product photo of shoes, sneakers, sandals, or heels"),
    PromptedLabel("boots", "a product photo of boots, ankle boots, booties, or rain boots"),
    PromptedLabel("bag", "a product photo of a bag, backpack, purse, handbag, tote, or wallet"),
    PromptedLabel("accessory", "a product photo of a fashion accessory, hat, belt, scarf, tie, glove, glasses, or jewelry"),
]

FOOTWEAR_BOUNDARY_PROMPTS = [
    PromptedLabel("shoes", "a product photo of shoes, sneakers, sandals, or heels"),
    PromptedLabel("boots", "a photo of ankle boots, tall boots, booties, or high-shaft footwear"),
]

TOP_OUTERWEAR_BOUNDARY_PROMPTS = [
    PromptedLabel("top_tank", "a sleeveless tank top or camisole worn directly as a top"),
    PromptedLabel("top_blouse", "a blouse or sleeveless top"),
    PromptedLabel("outerwear_vest", "a sleeveless waistcoat or vest worn over an inner shirt as an outer layer"),
    PromptedLabel("outerwear_cardigan", "a cropped cardigan or sleeveless cardigan vest"),
]

PATTERN_PROMPTS = [
    PromptedLabel("solid", "a plain solid color garment with no visible pattern"),
    PromptedLabel("striped", "a striped garment"),
    PromptedLabel("plaid", "a plaid or checked garment"),
    PromptedLabel("floral", "a floral print garment"),
    PromptedLabel("graphic", "a garment with graphic print, logo, lettering, or illustration"),
]

MATERIAL_PROMPTS = [
    PromptedLabel("cotton", "a cotton fabric garment"),
    PromptedLabel("denim", "a denim fabric garment"),
    PromptedLabel("leather", "a leather garment"),
    PromptedLabel("wool", "a wool fabric garment"),
    PromptedLabel("linen", "a linen fabric garment"),
    PromptedLabel("polyester", "a synthetic polyester fabric garment"),
    PromptedLabel("knit", "a knitted fabric garment"),
]

STYLE_PROMPTS = [
    PromptedLabel("casual", "casual everyday fashion"),
    PromptedLabel("minimal", "minimal clean fashion"),
    PromptedLabel("formal", "formal ceremony or polished dress fashion"),
    PromptedLabel("business", "business office workwear fashion"),
    PromptedLabel("classic", "classic elegant timeless fashion"),
    PromptedLabel("street", "streetwear fashion"),
    PromptedLabel("sporty", "sporty athletic fashion"),
    PromptedLabel("outdoor", "outdoor hiking travel or rain-ready fashion"),
    PromptedLabel("vintage", "vintage retro fashion"),
    PromptedLabel("date", "date night romantic dinner fashion"),
]

SEASON_PROMPTS = [
    PromptedLabel("spring", "a lightweight spring clothing item"),
    PromptedLabel("summer", "a breathable summer clothing item"),
    PromptedLabel("fall", "a fall autumn clothing item"),
    PromptedLabel("winter", "a warm winter clothing item"),
    PromptedLabel("all_season", "an all season clothing item"),
]

DETAIL_PROMPTS = [
    PromptedLabel("short_sleeve", "short sleeve clothing"),
    PromptedLabel("long_sleeve", "long sleeve clothing"),
    PromptedLabel("sleeveless", "sleeveless clothing"),
    PromptedLabel("oversized", "oversized loose fit clothing"),
    PromptedLabel("slim_fit", "slim fit clothing"),
    PromptedLabel("cropped", "cropped length clothing"),
    PromptedLabel("hooded", "hooded clothing"),
    PromptedLabel("zip_up", "zip up closure clothing"),
    PromptedLabel("buttoned", "buttoned closure clothing"),
    PromptedLabel("collared", "collared clothing"),
    PromptedLabel("logo", "clothing with a visible logo"),
    PromptedLabel("pocket", "clothing with visible pockets"),
]


@dataclass(frozen=True)
class GarmentInpaintResult:
    image: Image.Image
    mask: Image.Image
    method: str
    applied: bool
    notes: list[str]
    fill_ratio: float


@dataclass(frozen=True)
class GarmentQualityAssessment:
    status: str
    score: float
    flags: list[str]
    recommendation: str


@dataclass(frozen=True)
class PrecisionClothingAnalysisOutput:
    category: str | None
    color: str | None
    color_labels: list[str]
    color_candidates: list[tuple[str, float]]
    material: str | None
    pattern: str | None
    season: str | None
    style_tags: list[str]
    brand: str | None
    crop_bounds: CropBounds
    crop_image: Image.Image
    masked_image: Image.Image
    extraction: GarmentExtractionResult
    tag_scores: dict[str, list[ScoredLabel]]
    detail_tags: list[str]
    embedding_dimension: int
    quality: GarmentQualityAssessment
    inpaint: GarmentInpaintResult
    subtype: str | None
    tryon_slot_hint: str | None
    subtype_result: ClothingSubtypeResult


class PrecisionClothingAnalysisPipeline:
    """Clothing analysis using a rectangular garment crop and FashionSigLIP tags."""

    def __init__(
        self,
        extractor: RectangularGarmentCropper | None = None,
        tagger: FashionSiglipTagger | None = None,
        inpainter: OpenCvGarmentInpainter | None = None,
        color_extractor: DominantColorExtractor | None = None,
        category_classifier: ClothingCategoryClassifier | None = None,
        subtype_classifier: ClothingSubtypeClassifier | None = None,
    ) -> None:
        self._extractor = extractor or RectangularGarmentCropper()
        self._tagger = tagger or FashionSiglipTagger()
        self._inpainter = inpainter or OpenCvGarmentInpainter()
        self._color_extractor = color_extractor or DominantColorExtractor()
        self._category_classifier = (
            category_classifier if category_classifier is not None else ClothingCategoryClassifier.from_default()
        )
        self._subtype_classifier = subtype_classifier or ClothingSubtypeClassifier()
        self._resolved_category_cropper = ClassicalRepresentativeCropper()

    def analyze(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        season_hint: str | None = None,
        extraction_mode: str = "fast",
    ) -> PrecisionClothingAnalysisOutput:
        extraction = self._extractor.extract(
            image,
            category_hint=category_hint,
            mode=extraction_mode,
        )
        analysis_image = extraction.image.convert("RGB")
        inpaint = GarmentInpaintResult(
            image=analysis_image,
            mask=Image.new("L", analysis_image.size, 0),
            method="none",
            applied=False,
            notes=[],
            fill_ratio=0.0,
        )
        masked = analysis_image
        embedding = self._tagger.image_embedding(masked)

        category_scores = [] if category_hint else self._tagger.ranked(embedding, CATEGORY_PROMPTS, limit=len(CATEGORY_PROMPTS))
        classifier_scores = self._category_classifier_scores(embedding)
        footwear_boundary_scores = self._tagger.ranked(embedding, FOOTWEAR_BOUNDARY_PROMPTS, limit=len(FOOTWEAR_BOUNDARY_PROMPTS))
        top_outerwear_boundary_scores = self._tagger.ranked(
            embedding,
            TOP_OUTERWEAR_BOUNDARY_PROMPTS,
            limit=len(TOP_OUTERWEAR_BOUNDARY_PROMPTS),
        )
        detail_scores = self._tagger.ranked(embedding, DETAIL_PROMPTS, limit=len(DETAIL_PROMPTS))

        category = category_hint or self._resolve_category(
            category_scores=category_scores,
            classifier_scores=classifier_scores,
            footwear_boundary_scores=footwear_boundary_scores,
            top_outerwear_boundary_scores=top_outerwear_boundary_scores,
            detail_scores=detail_scores,
            extraction=extraction,
        )
        recropped_extraction = self._maybe_recrop_for_resolved_category(image, extraction, category)
        if recropped_extraction is not extraction:
            extraction = recropped_extraction
            analysis_image = extraction.image.convert("RGB")
            inpaint = GarmentInpaintResult(
                image=analysis_image,
                mask=Image.new("L", analysis_image.size, 0),
                method="none",
                applied=False,
                notes=[],
                fill_ratio=0.0,
            )
            masked = analysis_image
            embedding = self._tagger.image_embedding(masked)
            category_scores = (
                [] if category_hint else self._tagger.ranked(embedding, CATEGORY_PROMPTS, limit=len(CATEGORY_PROMPTS))
            )
            classifier_scores = self._category_classifier_scores(embedding)
            footwear_boundary_scores = self._tagger.ranked(embedding, FOOTWEAR_BOUNDARY_PROMPTS, limit=len(FOOTWEAR_BOUNDARY_PROMPTS))
            top_outerwear_boundary_scores = self._tagger.ranked(
                embedding,
                TOP_OUTERWEAR_BOUNDARY_PROMPTS,
                limit=len(TOP_OUTERWEAR_BOUNDARY_PROMPTS),
            )
            detail_scores = self._tagger.ranked(embedding, DETAIL_PROMPTS, limit=len(DETAIL_PROMPTS))
            updated_category = category_hint or self._resolve_category(
                category_scores=category_scores,
                classifier_scores=classifier_scores,
                footwear_boundary_scores=footwear_boundary_scores,
                top_outerwear_boundary_scores=top_outerwear_boundary_scores,
                detail_scores=detail_scores,
                extraction=extraction,
            )
            if self._should_accept_recrop_category_update(category, updated_category, category_scores):
                category = updated_category
        season = season_hint or self._tagger.top1(embedding, SEASON_PROMPTS, threshold=0.50)
        material = self._tagger.top1(embedding, MATERIAL_PROMPTS, threshold=0.52)
        pattern = self._tagger.top1(embedding, PATTERN_PROMPTS, threshold=0.52)
        style_tags = self._tagger.topk(embedding, STYLE_PROMPTS, threshold=0.50, limit=3)
        detail_tags = [score.value for score in detail_scores if score.score >= 0.54][:8]
        subtype_result = self._refined_subtype_result(
            self._subtype_classifier.classify(category or extraction.category, embedding, self._tagger),
            category or extraction.category,
            extraction,
        )

        color_result = self._extract_color_for_category(extraction.image, category or extraction.category)

        return PrecisionClothingAnalysisOutput(
            category=category or extraction.category,
            color=color_result.color,
            color_labels=color_result.labels,
            color_candidates=color_result.candidates,
            material=material,
            pattern=pattern,
            season=season,
            style_tags=style_tags,
            brand=None,
            crop_bounds=extraction.bounds,
            crop_image=analysis_image,
            masked_image=masked,
            extraction=extraction,
            tag_scores={
                "category": category_scores,
                "category_classifier": classifier_scores,
                "footwear_boundary": footwear_boundary_scores,
                "top_outerwear_boundary": top_outerwear_boundary_scores,
                "material": self._tagger.ranked(embedding, MATERIAL_PROMPTS, limit=7),
                "pattern": self._tagger.ranked(embedding, PATTERN_PROMPTS, limit=5),
                "style": self._tagger.ranked(embedding, STYLE_PROMPTS, limit=10),
                "season": self._tagger.ranked(embedding, SEASON_PROMPTS, limit=5),
                "detail": detail_scores,
                "subtype": subtype_result.scores,
            },
            detail_tags=detail_tags,
            embedding_dimension=int(np.asarray(embedding).shape[-1]),
            quality=self._assess_quality(extraction),
            inpaint=inpaint,
            subtype=subtype_result.subtype,
            tryon_slot_hint=subtype_result.tryon_slot_hint,
            subtype_result=subtype_result,
        )

    def _category_classifier_scores(self, embedding: np.ndarray) -> list[ScoredLabel]:
        if self._category_classifier is None:
            return []
        try:
            return self._category_classifier.ranked(embedding, limit=len(CATEGORY_PROMPTS))
        except ValueError:
            return []

    def _resolve_category(
        self,
        category_scores: list[ScoredLabel],
        classifier_scores: list[ScoredLabel],
        footwear_boundary_scores: list[ScoredLabel],
        top_outerwear_boundary_scores: list[ScoredLabel],
        detail_scores: list[ScoredLabel],
        extraction: GarmentExtractionResult,
    ) -> str | None:
        if not category_scores:
            return extraction.category

        best = category_scores[0].value
        source_category = self._source_category(extraction)
        score = lambda value: self._score_for(category_scores, value)
        classifier = lambda value: self._score_for(classifier_scores, value)
        boundary = lambda value: self._score_for(footwear_boundary_scores, value)
        top_boundary = lambda value: self._score_for(top_outerwear_boundary_scores, value)
        detail = lambda value: self._score_for(detail_scores, value)
        aspect = extraction.image.height / float(max(1, extraction.image.width))
        wide = extraction.image.width / float(max(1, extraction.image.height)) >= 1.55

        if classifier_scores:
            classifier_best = classifier_scores[0]
            if (
                classifier_best.value == "accessory"
                and classifier("accessory") >= 0.38
                and classifier("accessory") >= classifier("boots") + 0.25
                and classifier("accessory") >= classifier("shoes") + 0.08
                and max(score("top"), score("outerwear"), score("dress"), score("bottom")) < 0.80
                and source_category not in {"shoes", "boots"}
            ):
                return "accessory"

        if source_category in {"shoes", "boots"}:
            if boundary("boots") >= 0.996 and boundary("boots") >= boundary("shoes") - 0.01:
                return "boots"
            if classifier("shoes") >= 0.50 or score("shoes") >= 0.70:
                return "shoes"
            if aspect >= 1.75 and score("boots") >= 0.60:
                return "boots"

        if best in {"shoes", "boots"} or score("shoes") >= 0.70 or score("boots") >= 0.70:
            if classifier("bag") >= 0.90 and source_category == "bag":
                return "bag"
            if classifier("shoes") >= 0.995 and classifier("shoes") >= classifier("boots") + 0.50:
                return "shoes"
            if boundary("boots") >= 0.996 and boundary("boots") >= boundary("shoes") - 0.01:
                return "boots"
            if score("boots") >= 0.982 and score("boots") >= score("shoes") - 0.015 and max(score("accessory"), score("top")) < 0.95:
                return "boots"
            if best == "boots" and score("boots") >= score("shoes") - 0.02 and classifier("shoes") < 0.995:
                return "boots"
            if best == "shoes" and score("boots") >= score("shoes") - 0.015 and max(score("accessory"), score("top")) < 0.95:
                return "boots"

        if source_category == "dress" and aspect >= 1.25:
            if score("bag") >= 0.90 and score("bag") >= score("dress") + 0.30:
                return "bag"
            if classifier("top") >= 0.92 or classifier("outerwear") >= 0.85:
                return classifier_scores[0].value if classifier_scores else source_category
            if classifier("dress") >= 0.18 or score("dress") >= max(score("top"), score("outerwear")) - 0.02:
                return "dress"

        if source_category == "bag" and classifier("bag") >= 0.50:
            return "bag"

        if detail("collared") >= 0.90 and detail("buttoned") >= 0.70 and classifier("top") >= 0.35:
            return "top"
        if (
            detail("collared") >= 0.95
            and detail("buttoned") >= 0.90
            and score("top") >= 0.30
            and score("outerwear") < 0.80
            and classifier("outerwear") < 0.50
        ):
            return "top"

        if (
            detail("sleeveless") >= 0.80
            and top_boundary("outerwear_cardigan") >= top_boundary("top_blouse") - 0.005
            and top_boundary("outerwear_vest") >= 0.99
            and detail("cropped") >= 0.80
        ):
            return "outerwear"
        if (
            detail("sleeveless") >= 0.80
            and detail("buttoned") >= 0.70
            and detail("pocket") >= 0.80
            and score("outerwear") >= 0.90
            and top_boundary("outerwear_vest") >= 0.99
            and top_boundary("outerwear_cardigan") >= 0.98
        ):
            return "outerwear"

        if (
            best == "dress"
            and aspect >= 1.20
            and score("dress") >= 0.95
            and score("dress") >= score("accessory") + 0.25
        ):
            return "dress"

        if classifier_scores:
            classifier_best = classifier_scores[0]
            if classifier_best.value == "outerwear" and classifier_best.score >= 0.60:
                return "outerwear"
            if classifier_best.value == "dress" and classifier_best.score >= 0.70:
                return "dress"
            if classifier_best.value == "bottom" and (
                classifier_best.score >= 0.85 or (wide and classifier_best.score >= 0.30)
            ):
                return "bottom"
            if classifier_best.value == "top" and classifier_best.score >= 0.78:
                return "top"
            if classifier_best.value == "bag" and classifier_best.score >= 0.58:
                return "bag"
            if classifier_best.value == "accessory" and classifier_best.score >= 0.62:
                return "accessory"
            if classifier_best.value == "shoes" and classifier_best.score >= 0.53 and source_category in {"shoes", "boots"}:
                return "shoes"

        if score("bag") >= 0.90 and (
            classifier("bag") >= 0.25
            or score("bag") >= score("accessory") - 0.015
            or (best == "top" and classifier("bag") >= 0.25)
        ):
            return "bag"

        if best == "accessory" and classifier("top") >= 0.78 and score("top") >= 0.90:
            return "top"

        return best

    def _source_category(self, extraction: GarmentExtractionResult) -> str | None:
        if extraction.category in GARMENT_GROUPS:
            return extraction.category
        for class_name in extraction.source_classes:
            category = category_for_class(class_name)
            if category is not None:
                return category
        return None

    def _score_for(self, scores: list[ScoredLabel], value: str) -> float:
        for score in scores:
            if score.value == value:
                return float(score.score)
        return 0.0

    def _should_accept_recrop_category_update(
        self,
        previous_category: str | None,
        updated_category: str | None,
        category_scores: list[ScoredLabel],
    ) -> bool:
        if updated_category is None or updated_category == previous_category:
            return True
        if previous_category is None:
            return True

        previous_score = self._score_for(category_scores, previous_category)
        updated_score = self._score_for(category_scores, updated_category)
        return updated_score >= 0.90 and updated_score >= previous_score + 0.25

    def _color_source_for_category(self, image: Image.Image, category: str | None) -> Image.Image:
        width, height = image.size
        if height <= 0 or width <= 0:
            return image
        if category == "top":
            return self._relative_crop(image, 0.22, 0.24, 0.78, 0.84)
        if category == "outerwear":
            return self._relative_crop(image, 0.06, 0.18, 0.94, 0.78)
        if category == "dress":
            return self._relative_crop(image, 0.22, 0.12, 0.78, 0.86)
        if category == "bottom":
            return self._relative_crop(image, 0.00, 0.00, 1.00, 0.55)
        if category == "shoes":
            return self._relative_crop(image, 0.18, 0.22, 0.82, 0.82)
        if category in {"boots", "bag", "accessory"}:
            return self._relative_crop(image, 0.04, 0.04, 0.96, 0.96)
        return image

    def _extract_color_for_category(self, image: Image.Image, category: str | None) -> DominantColorResult:
        if category == "outerwear":
            wide_result = self._color_extractor.extract_with_labels(
                self._relative_crop(image, 0.06, 0.18, 0.94, 0.78)
            )
            core_result = self._color_extractor.extract_with_labels(
                self._relative_crop(image, 0.18, 0.22, 0.82, 0.82)
            )
            side_result = self._outerwear_side_panel_color(image)
            if side_result is not None and self._should_use_outerwear_side_color(wide_result.color, core_result.color, side_result):
                return side_result
            if self._should_use_outerwear_core_color(wide_result.color, core_result.color):
                return core_result
            return wide_result

        source = self._color_source_for_category(image, category)
        result = self._color_extractor.extract_with_labels(source)
        if category == "top" and self._should_normalize_skin_suppressed_blue_gray(source, result):
            return self._with_primary_color(result, "gray")
        if category in {"top", "dress"}:
            skin_suppressed = self._skin_suppressed_color_source(source)
            suppressed_result = self._color_extractor.extract_with_labels(skin_suppressed)
            if self._should_use_skin_suppressed_color(result.color, suppressed_result.color):
                if category == "top" and self._should_normalize_skin_suppressed_blue_gray(
                    skin_suppressed,
                    suppressed_result,
                ):
                    return self._with_primary_color(suppressed_result, "gray")
                return suppressed_result
        return result

    def _should_normalize_skin_suppressed_blue_gray(
        self,
        image: Image.Image,
        result: DominantColorResult,
    ) -> bool:
        if result.color != "light_blue":
            return False

        pixels = self._color_analysis_pixels(image)
        if len(pixels) < 48:
            return False

        hsv = cv2.cvtColor(pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
        hue = float(np.median(hsv[:, 0]))
        saturation = float(np.median(hsv[:, 1]))
        saturation_p75 = float(np.percentile(hsv[:, 1], 75))
        value = float(np.median(hsv[:, 2]))
        rgb = pixels.astype(np.int16)
        blue_minus_red = float(np.median(rgb[:, 2] - rgb[:, 0]))
        blue_minus_green = float(np.median(rgb[:, 2] - rgb[:, 1]))
        return (
            86.0 <= hue <= 112.0
            and saturation <= 48.0
            and saturation_p75 <= 58.0
            and 78.0 <= value <= 198.0
            and 8.0 <= blue_minus_red <= 34.0
            and -2.0 <= blue_minus_green <= 12.0
        )

    def _color_analysis_pixels(self, image: Image.Image) -> np.ndarray:
        try:
            rgb, alpha = self._color_extractor._prepare_image(image)
            foreground = self._color_extractor._foreground_mask(rgb, alpha)
            pixels = self._color_extractor._clean_pixels(rgb, foreground)
            if len(pixels) >= 48:
                return pixels
        except AttributeError:
            pass

        rgba = np.asarray(image.convert("RGBA"), dtype=np.uint8)
        if rgba.size == 0:
            return np.empty((0, 3), dtype=np.uint8)
        return rgba[:, :, :3][rgba[:, :, 3] > 16]

    def _with_primary_color(self, result: DominantColorResult, color: str) -> DominantColorResult:
        shares: dict[str, float] = {}
        for name, share in result.candidates:
            normalized = color if name == result.color else name
            shares[normalized] = shares.get(normalized, 0.0) + float(share)

        candidates = sorted(
            [(name, round(share, 3)) for name, share in shares.items()],
            key=lambda item: item[1],
            reverse=True,
        )
        labels = [color, *[label for label in result.labels if label not in {result.color, color}]]
        return DominantColorResult(color=color, labels=labels, candidates=candidates)

    def _skin_suppressed_color_source(self, image: Image.Image) -> Image.Image:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        if rgb.size == 0:
            return image.convert("RGBA")

        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
        hue = hsv[:, :, 0]
        saturation = hsv[:, :, 1]
        value = hsv[:, :, 2]
        red = rgb[:, :, 0].astype(np.int16)
        green = rgb[:, :, 1].astype(np.int16)
        blue = rgb[:, :, 2].astype(np.int16)
        max_channel = np.maximum.reduce([red, green, blue])
        min_channel = np.minimum.reduce([red, green, blue])

        rgb_skin = (
            (red > 95)
            & (green > 40)
            & (blue > 20)
            & ((max_channel - min_channel) > 15)
            & (red > green + 10)
            & (red > blue + 14)
        )
        hsv_skin = (
            ((hue <= 24.0) | (hue >= 168.0))
            & (saturation >= 18.0)
            & (saturation <= 190.0)
            & (value >= 70.0)
            & (red > blue + 10)
            & (red >= green - 2)
        )
        skin_mask = rgb_skin | hsv_skin
        remaining = int(skin_mask.size - skin_mask.sum())
        if remaining < max(48, int(skin_mask.size * 0.08)):
            return image.convert("RGBA")

        alpha = np.where(skin_mask, 0, 255).astype(np.uint8)
        rgba = np.dstack([rgb, alpha])
        return Image.fromarray(rgba, "RGBA")

    def _should_use_skin_suppressed_color(self, default_color: str, suppressed_color: str) -> bool:
        likely_skin_noise = {"brown", "beige", "peach", "ivory", "light_pink"}
        stable_garment_colors = {
            "black",
            "charcoal",
            "gray",
            "navy",
            "blue",
            "light_blue",
            "mauve",
            "purple",
            "pink",
            "rose",
            "red",
            "burgundy",
            "khaki",
            "green",
        }
        return default_color in likely_skin_noise and suppressed_color in stable_garment_colors

    def _outerwear_side_panel_color(self, image: Image.Image) -> DominantColorResult | None:
        candidates = [
            self._color_extractor.extract_with_labels(self._relative_crop(image, 0.04, 0.18, 0.42, 0.76)),
            self._color_extractor.extract_with_labels(self._relative_crop(image, 0.58, 0.18, 0.96, 0.76)),
            self._color_extractor.extract_with_labels(self._relative_crop(image, 0.04, 0.12, 0.44, 0.54)),
            self._color_extractor.extract_with_labels(self._relative_crop(image, 0.56, 0.12, 0.96, 0.54)),
        ]
        side_panel_colors = {
            "mauve",
            "pink",
            "rose",
            "burgundy",
            "red",
            "purple",
            "blue",
            "light_blue",
            "navy",
            "green",
            "khaki",
        }
        side_candidates = [candidate for candidate in candidates if candidate.color in side_panel_colors]
        if not side_candidates:
            return None
        return max(side_candidates, key=lambda candidate: self._candidate_share(candidate, candidate.color))

    def _candidate_share(self, result: DominantColorResult, color: str) -> float:
        for name, share in result.candidates:
            if name == color:
                return float(share)
        return 0.0

    def _should_use_outerwear_side_color(
        self,
        wide_color: str,
        core_color: str,
        side_result: DominantColorResult,
    ) -> bool:
        likely_skin_or_inner_noise = {"brown", "beige", "peach", "ivory", "light_pink", "gray", "silver", "white"}
        if wide_color not in likely_skin_or_inner_noise and core_color not in likely_skin_or_inner_noise:
            return False
        return self._candidate_share(side_result, side_result.color) >= 0.45

    def _should_use_outerwear_core_color(self, wide_color: str, core_color: str) -> bool:
        likely_skin_or_inner_noise = {"brown", "beige", "peach", "ivory", "light_pink"}
        stable_garment_colors = {
            "black",
            "charcoal",
            "gray",
            "navy",
            "blue",
            "light_blue",
            "mauve",
            "purple",
            "pink",
            "rose",
            "red",
            "burgundy",
            "khaki",
            "green",
        }
        return wide_color in likely_skin_or_inner_noise and core_color in stable_garment_colors

    def _relative_crop(
        self,
        image: Image.Image,
        left: float,
        top: float,
        right: float,
        bottom: float,
    ) -> Image.Image:
        width, height = image.size
        box = (
            max(0, min(width - 1, int(round(width * left)))),
            max(0, min(height - 1, int(round(height * top)))),
            max(1, min(width, int(round(width * right)))),
            max(1, min(height, int(round(height * bottom)))),
        )
        if box[2] <= box[0] or box[3] <= box[1]:
            return image.convert("RGB")
        return image.crop(box).convert("RGB")

    def _refined_subtype_result(
        self,
        result: ClothingSubtypeResult,
        category: str | None,
        extraction: GarmentExtractionResult,
    ) -> ClothingSubtypeResult:
        aspect = extraction.image.height / float(max(1, extraction.image.width))
        score = lambda value: self._score_for(result.scores, value)

        if category == "outerwear" and result.subtype == "jacket":
            if aspect >= 1.25 and score("coat") >= score("jacket") - 0.01:
                return ClothingSubtypeResult(
                    subtype="coat",
                    tryon_slot_hint="outer_layer_long",
                    scores=result.scores,
                )

        if category == "dress" and result.subtype == "dress":
            if aspect >= 3.0 and score("jumpsuit") >= score("dress") - 0.01:
                return ClothingSubtypeResult(
                    subtype="jumpsuit",
                    tryon_slot_hint="full_body_pants",
                    scores=result.scores,
                )

        return result

    def _maybe_recrop_for_resolved_category(
        self,
        source_image: Image.Image,
        extraction: GarmentExtractionResult,
        category: str | None,
    ) -> GarmentExtractionResult:
        if category not in GARMENT_GROUPS:
            return extraction
        if "resolved_category_recrop" in extraction.warnings:
            return extraction
        if extraction.category == category and extraction.confidence >= 0.35 and extraction.visible_ratio >= 0.05:
            return extraction
        should_recrop = (
            "detector_no_detections" in extraction.warnings
            or "detector_no_matching_category" in extraction.warnings
            or extraction.source_classes == ["classical_foreground"]
            or extraction.category not in {None, category}
            or extraction.confidence < 0.20
            or extraction.visible_ratio < 0.04
        )
        if not should_recrop:
            return extraction

        crop, bounds = self._resolved_category_cropper.crop(source_image, category_hint=category)
        width, height = source_image.size
        visible_ratio = self._bounds_area(bounds) / float(max(1, width * height))
        warnings = list(dict.fromkeys([
            *extraction.warnings,
            "resolved_category_recrop",
            *self._quality_warnings_for_ratio(visible_ratio),
        ]))
        return GarmentExtractionResult(
            image=crop.convert("RGB"),
            mode="rectangular_fallback_crop",
            category=category,
            source_classes=["classical_resolved_category_focus"],
            bounds=bounds,
            canvas_size=crop.size,
            visible_ratio=visible_ratio,
            confidence=min(extraction.confidence, 0.01),
            warnings=warnings,
        )

    def _bounds_area(self, bounds: CropBounds) -> int:
        return max(1, (bounds.right - bounds.left) * (bounds.bottom - bounds.top))

    def _quality_warnings_for_ratio(self, visible_ratio: float) -> list[str]:
        warnings: list[str] = []
        if visible_ratio < 0.035:
            warnings.append("very_small_crop")
        if visible_ratio > 0.88:
            warnings.append("crop_covers_most_of_image")
        return warnings

    def _assess_quality(self, extraction: GarmentExtractionResult) -> GarmentQualityAssessment:
        flags = list(dict.fromkeys(extraction.warnings))
        if extraction.confidence < 0.60:
            flags.append("low_segmentation_confidence")
        if extraction.visible_ratio < 0.035:
            flags.append("very_small_crop")

        flags = sorted(set(flags))
        penalties = {
            "low_segmentation_confidence": 0.24,
            "very_small_crop": 0.32,
            "crop_covers_most_of_image": 0.16,
        }
        score = 1.0 - sum(penalties.get(flag, 0.06) for flag in flags)
        score = round(max(0.0, min(1.0, score)), 3)

        if score >= 0.72:
            status = "usable"
            recommendation = "store_rectangular_crop_and_tags"
        elif score >= 0.50:
            status = "needs_review"
            recommendation = "review_crop_before_saving"
        else:
            status = "retake_recommended"
            recommendation = "ask_user_for_clearer_photo"

        return GarmentQualityAssessment(
            status=status,
            score=score,
            flags=flags,
            recommendation=recommendation,
        )

    def _dominant_color(self, image: Image.Image) -> str:
        return self._color_extractor.extract(image)


class RectangularGarmentCropper:
    """Finds the main garment and returns a plain rectangular crop.

    No alpha mask, background removal, or inpainting is applied. This is the
    simpler closet-analysis path requested for tagging and thumbnail review.
    """

    def __init__(
        self,
        detector: RegionDetector | None = None,
        fallback_cropper: ClassicalRepresentativeCropper | None = None,
    ) -> None:
        self._detector = detector or YoloFashionpediaDetector(confidence_threshold=0.20, image_size=640)
        self._fallback_cropper = fallback_cropper or ClassicalRepresentativeCropper()

    def extract(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        mode: str = "fast",
    ) -> GarmentExtractionResult:
        width, height = image.size
        if width == 0 or height == 0:
            raise ValueError("Image is empty.")

        detections = self._detector.detect(image)
        if not detections:
            return self._fallback_extract(
                image,
                category_hint=category_hint,
                warning="detector_no_detections",
            )

        category = self._resolve_category(detections, category_hint, width, height)
        if category_hint in GARMENT_GROUPS and not any(
            self._category_for_class(detection.class_name) == category_hint for detection in detections
        ):
            return self._fallback_extract(
                image,
                category_hint=category_hint,
                warning="detector_no_matching_category",
            )
        detection = self._select_detection(detections, category, width, height)
        raw_bounds = self._expanded_bounds_for_category(image, detections, detection, category, width, height)
        bounds = self._pad_bounds(raw_bounds, width, height)
        crop = image.crop((bounds.left, bounds.top, bounds.right, bounds.bottom)).convert("RGB")
        visible_ratio = self._bounds_area(bounds) / float(max(1, width * height))
        warnings = self._quality_warnings(visible_ratio)

        return GarmentExtractionResult(
            image=crop,
            mode="rectangular_crop",
            category=category,
            source_classes=self._source_classes(detections, category, detection),
            bounds=bounds,
            canvas_size=crop.size,
            visible_ratio=visible_ratio,
            confidence=detection.confidence,
            warnings=warnings,
        )

    def _fallback_extract(
        self,
        image: Image.Image,
        category_hint: str | None,
        warning: str,
    ) -> GarmentExtractionResult:
        width, height = image.size
        crop, bounds = self._fallback_cropper.crop(image, category_hint=category_hint)
        visible_ratio = self._bounds_area(bounds) / float(max(1, width * height))
        warnings = list(dict.fromkeys([warning, *self._quality_warnings(visible_ratio)]))
        return GarmentExtractionResult(
            image=crop.convert("RGB"),
            mode="rectangular_fallback_crop",
            category=category_hint if category_hint in GARMENT_GROUPS else None,
            source_classes=["classical_foreground"],
            bounds=bounds,
            canvas_size=crop.size,
            visible_ratio=visible_ratio,
            confidence=0.0,
            warnings=warnings,
        )

    def _resolve_category(
        self,
        detections: list[DetectedRegion],
        category_hint: str | None,
        width: int,
        height: int,
    ) -> str | None:
        if category_hint in GARMENT_GROUPS:
            return category_hint

        outerwear = [
            detection
            for detection in detections
            if self._category_for_class(detection.class_name) == "outerwear"
        ]
        if outerwear:
            best_outerwear = max(outerwear, key=lambda detection: detection.confidence)
            image_area = max(1, width * height)
            outerwear_area_ratio = self._bounds_area(best_outerwear.bounds) / float(image_area)
            if best_outerwear.confidence >= 0.85 and outerwear_area_ratio >= 0.04:
                return "outerwear"

        scores: dict[str, float] = {}
        for detection in detections:
            category = self._category_for_class(detection.class_name)
            if category is None:
                continue
            priority = 1.35 if category in {"outerwear", "dress"} else 1.0
            scores[category] = scores.get(category, 0.0) + detection.confidence * self._bounds_area(detection.bounds) * priority

        if not scores:
            return self._category_for_class(max(detections, key=lambda item: item.confidence).class_name)
        return max(scores, key=scores.get)

    def _select_detection(
        self,
        detections: list[DetectedRegion],
        category: str | None,
        width: int,
        height: int,
    ) -> DetectedRegion:
        matching = [
            detection
            for detection in detections
            if category is None or self._category_for_class(detection.class_name) == category
        ]
        candidates = matching or detections
        image_area = max(1, width * height)
        return max(
            candidates,
            key=lambda detection: detection.confidence * self._bounds_area(detection.bounds) / image_area,
        )

    def _expanded_bounds_for_category(
        self,
        image: Image.Image,
        detections: list[DetectedRegion],
        selected: DetectedRegion,
        category: str | None,
        width: int,
        height: int,
    ) -> CropBounds:
        if category != "outerwear":
            return selected.bounds

        bounds = self._union_related_outerwear_detections(detections, selected, width, height)
        return self._expand_open_outerwear_by_color(image, selected, bounds, width, height)

    def _union_related_outerwear_detections(
        self,
        detections: list[DetectedRegion],
        selected: DetectedRegion,
        width: int,
        height: int,
    ) -> CropBounds:
        bounds = selected.bounds
        selected_height = max(1, selected.bounds.bottom - selected.bounds.top)
        selected_width = max(1, selected.bounds.right - selected.bounds.left)

        for detection in detections:
            if detection is selected:
                continue
            if self._category_for_class(detection.class_name) != "outerwear":
                continue

            vertical_overlap = self._overlap_length(
                selected.bounds.top,
                selected.bounds.bottom,
                detection.bounds.top,
                detection.bounds.bottom,
            )
            min_height = max(1, min(selected_height, detection.bounds.bottom - detection.bounds.top))
            horizontal_gap = self._horizontal_gap(selected.bounds, detection.bounds)
            if vertical_overlap / min_height < 0.35:
                continue
            if horizontal_gap > selected_width * 1.8:
                continue

            bounds = self._union_bounds(bounds, detection.bounds, width, height)

        return bounds

    def _expand_open_outerwear_by_color(
        self,
        image: Image.Image,
        selected: DetectedRegion,
        current_bounds: CropBounds,
        width: int,
        height: int,
    ) -> CropBounds:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        seed_mask = self._seed_mask(selected, width, height)
        seed_pixels = rgb[seed_mask]
        if len(seed_pixels) < 48:
            return current_bounds

        garment_width = max(1, selected.bounds.right - selected.bounds.left)
        garment_height = max(1, selected.bounds.bottom - selected.bounds.top)
        search = CropBounds(
            left=max(selected.bounds.left - int(garment_width * 1.55), 0),
            top=max(selected.bounds.top - int(garment_height * 0.24), 0),
            right=min(selected.bounds.right + int(garment_width * 1.10), width),
            bottom=min(selected.bounds.bottom + int(garment_height * 0.20), height),
        )

        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        seed_lab = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
        lab_center = np.median(seed_lab, axis=0)
        distance = np.linalg.norm(lab - lab_center, axis=2)

        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
        seed_hsv = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
        seed_hue = float(np.median(seed_hsv[:, 0]))
        seed_saturation = float(np.median(seed_hsv[:, 1]))
        seed_value = float(np.median(seed_hsv[:, 2]))
        hue_delta = np.abs(hsv[:, :, 0] - seed_hue)
        hue_delta = np.minimum(hue_delta, 180.0 - hue_delta)
        value_delta = np.abs(hsv[:, :, 2] - seed_value)

        roi = np.zeros((height, width), dtype=bool)
        roi[search.top : search.bottom, search.left : search.right] = True
        if seed_saturation < 34.0:
            color_mask = (distance < 26.0) & (value_delta < 54.0) & roi
        else:
            saturation_floor = max(18.0, seed_saturation * 0.42)
            color_mask = (distance < 32.0) & (hue_delta < 16.0) & (hsv[:, :, 1] >= saturation_floor) & roi

        candidate = (seed_mask | color_mask).astype(np.uint8)
        component_count, labels = cv2.connectedComponents(candidate, connectivity=8)
        expanded = current_bounds
        min_area = max(70, int(seed_mask.sum() * 0.025))

        for label in range(1, component_count):
            component = labels == label
            area = int(component.sum())
            if area < min_area:
                continue
            component_bounds = self._bounds_from_mask(component, width, height)
            if not self._component_looks_like_outerwear_panel(component_bounds, selected.bounds, garment_width):
                continue
            expanded = self._union_bounds(expanded, component_bounds, width, height)

        return expanded

    def _seed_mask(self, detection: DetectedRegion, width: int, height: int) -> np.ndarray:
        if detection.mask is not None and detection.mask.shape == (height, width):
            mask = detection.mask.astype(bool)
            if int(mask.sum()) >= 48:
                return mask

        mask = np.zeros((height, width), dtype=bool)
        bounds = detection.bounds
        inset_x = max(1, int((bounds.right - bounds.left) * 0.10))
        inset_y = max(1, int((bounds.bottom - bounds.top) * 0.08))
        mask[
            bounds.top + inset_y : max(bounds.top + inset_y + 1, bounds.bottom - inset_y),
            bounds.left + inset_x : max(bounds.left + inset_x + 1, bounds.right - inset_x),
        ] = True
        return mask

    def _component_looks_like_outerwear_panel(
        self,
        component: CropBounds,
        selected: CropBounds,
        selected_width: int,
    ) -> bool:
        vertical_overlap = self._overlap_length(selected.top, selected.bottom, component.top, component.bottom)
        min_height = max(1, min(selected.bottom - selected.top, component.bottom - component.top))
        if vertical_overlap / min_height < 0.28:
            return False

        if self._horizontal_gap(selected, component) > selected_width * 1.75:
            return False

        component_width = component.right - component.left
        component_height = component.bottom - component.top
        if component_width < 4 or component_height < 12:
            return False
        return True

    def _bounds_from_mask(self, mask: np.ndarray, width: int, height: int) -> CropBounds:
        ys, xs = np.where(mask)
        if len(xs) == 0 or len(ys) == 0:
            return CropBounds(0, 0, width, height)
        return CropBounds(
            left=max(int(xs.min()), 0),
            top=max(int(ys.min()), 0),
            right=min(int(xs.max()) + 1, width),
            bottom=min(int(ys.max()) + 1, height),
        )

    def _source_classes(
        self,
        detections: list[DetectedRegion],
        category: str | None,
        selected: DetectedRegion,
    ) -> list[str]:
        classes = [
            detection.class_name or "unknown"
            for detection in detections
            if category is not None and self._category_for_class(detection.class_name) == category
        ]
        if not classes:
            classes = [selected.class_name or "unknown"]
        return list(dict.fromkeys(classes))

    def _quality_warnings(self, visible_ratio: float) -> list[str]:
        warnings: list[str] = []
        if visible_ratio < 0.035:
            warnings.append("very_small_crop")
        if visible_ratio > 0.88:
            warnings.append("crop_covers_most_of_image")
        return warnings

    def _category_for_class(self, class_name: str | None) -> str | None:
        if class_name is None:
            return None
        normalized = class_name.lower().replace("_", " ").replace("-", " ")
        for category, terms in GARMENT_GROUPS.items():
            if any(term in normalized for term in terms):
                return category
        return None

    def _pad_bounds(self, bounds: CropBounds, width: int, height: int) -> CropBounds:
        crop_width = bounds.right - bounds.left
        crop_height = bounds.bottom - bounds.top
        pad_x = max(int(crop_width * 0.08), 8)
        pad_y = max(int(crop_height * 0.08), 8)
        return CropBounds(
            left=max(bounds.left - pad_x, 0),
            top=max(bounds.top - pad_y, 0),
            right=min(bounds.right + pad_x, width),
            bottom=min(bounds.bottom + pad_y, height),
        )

    def _bounds_area(self, bounds: CropBounds) -> int:
        return max(1, (bounds.right - bounds.left) * (bounds.bottom - bounds.top))

    def _union_bounds(self, first: CropBounds, second: CropBounds, width: int, height: int) -> CropBounds:
        return CropBounds(
            left=max(min(first.left, second.left), 0),
            top=max(min(first.top, second.top), 0),
            right=min(max(first.right, second.right), width),
            bottom=min(max(first.bottom, second.bottom), height),
        )

    def _overlap_length(self, start_a: int, end_a: int, start_b: int, end_b: int) -> int:
        return max(0, min(end_a, end_b) - max(start_a, start_b))

    def _horizontal_gap(self, first: CropBounds, second: CropBounds) -> int:
        if first.right < second.left:
            return second.left - first.right
        if second.right < first.left:
            return first.left - second.right
        return 0


class OpenCvGarmentInpainter:
    """Fast local inpainting for small holes in extracted garment cutouts.

    This deliberately refuses large structural gaps. Those cases require a
    generative inpainting queue because the original pixels are not present.
    """

    def __init__(self, max_fill_ratio: float = 0.095) -> None:
        self._max_fill_ratio = max_fill_ratio

    def refine(self, image: Image.Image, category: str | None) -> GarmentInpaintResult:
        rgba = image.convert("RGBA")
        if category in {"outerwear", "bottom", "shoes", "boots", "bag", "accessory"}:
            return GarmentInpaintResult(
                image=rgba,
                mask=Image.new("L", rgba.size, 0),
                method="none",
                applied=False,
                notes=[],
                fill_ratio=0.0,
            )

        array = np.asarray(rgba, dtype=np.uint8).copy()
        alpha = array[:, :, 3]
        visible = alpha > 8
        mask = self._candidate_hole_mask(visible)
        visible_area = int(visible.sum())
        fill_area = int(mask.sum())
        fill_ratio = fill_area / float(max(1, visible_area))
        empty_mask = Image.new("L", rgba.size, 0)

        if fill_area < max(64, int(visible_area * 0.003)):
            return GarmentInpaintResult(
                image=rgba,
                mask=empty_mask,
                method="none",
                applied=False,
                notes=[],
                fill_ratio=0.0,
            )

        if fill_ratio > self._max_fill_ratio:
            return GarmentInpaintResult(
                image=rgba,
                mask=Image.fromarray((mask.astype(np.uint8) * 255), mode="L"),
                method="none",
                applied=False,
                notes=["large_holes_require_generative_inpainting"],
                fill_ratio=round(fill_ratio, 4),
            )

        rgb = array[:, :, :3]
        inpaint_mask = (mask.astype(np.uint8) * 255)
        inpainted = cv2.inpaint(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), inpaint_mask, 5, cv2.INPAINT_TELEA)
        inpainted = cv2.cvtColor(inpainted, cv2.COLOR_BGR2RGB)
        array[:, :, :3] = np.where(mask[:, :, None], inpainted, array[:, :, :3])

        fill_alpha = cv2.GaussianBlur(inpaint_mask, (5, 5), 0)
        array[:, :, 3] = np.maximum(alpha, fill_alpha)
        return GarmentInpaintResult(
            image=Image.fromarray(array, mode="RGBA"),
            mask=Image.fromarray(inpaint_mask, mode="L"),
            method="opencv_telea",
            applied=True,
            notes=["small_holes_inpainted"],
            fill_ratio=round(fill_ratio, 4),
        )

    def _candidate_hole_mask(self, visible: np.ndarray) -> np.ndarray:
        if int(visible.sum()) == 0:
            return np.zeros_like(visible, dtype=bool)

        bounds = self._mask_bounds(visible)
        if bounds is None:
            return np.zeros_like(visible, dtype=bool)

        roi = visible[bounds.top : bounds.bottom, bounds.left : bounds.right]
        height, width = roi.shape
        kernel_size = max(9, min(45, (min(width, height) // 12) * 2 + 1))
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
        closed = cv2.morphologyEx(roi.astype(np.uint8), cv2.MORPH_CLOSE, kernel, iterations=1).astype(bool)
        closed = self._fill_internal_holes(closed)
        candidate = closed & ~roi

        candidate = cv2.morphologyEx(candidate.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8), iterations=1)
        full = np.zeros_like(visible, dtype=bool)
        full[bounds.top : bounds.bottom, bounds.left : bounds.right] = candidate.astype(bool)
        return full

    def _fill_internal_holes(self, mask: np.ndarray) -> np.ndarray:
        padded = np.pad(mask.astype(np.uint8), 1, constant_values=0)
        flood = padded.copy()
        h, w = flood.shape
        cv2.floodFill(flood, np.zeros((h + 2, w + 2), dtype=np.uint8), (0, 0), 1)
        holes = flood == 0
        filled = padded.astype(bool) | holes
        return filled[1:-1, 1:-1]

    def _mask_bounds(self, mask: np.ndarray) -> CropBounds | None:
        ys, xs = np.where(mask)
        if len(xs) == 0 or len(ys) == 0:
            return None
        return CropBounds(int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)


def build_precision_region_detector_from_env() -> RegionDetector:
    primary = YoloFashionpediaDetector(
        confidence_threshold=_float_env("WEARHOUSE_YOLO_CONFIDENCE_THRESHOLD", 0.01),
        image_size=_int_env("WEARHOUSE_YOLO_IMAGE_SIZE", 640),
    )
    auxiliary_model_path = os.getenv("WEARHOUSE_AUXILIARY_YOLO_MODEL_PATH", "").strip()
    if not auxiliary_model_path:
        return primary

    auxiliary_base = YoloFashionpediaDetector(
        confidence_threshold=_float_env("WEARHOUSE_AUXILIARY_YOLO_CONFIDENCE_THRESHOLD", 0.01),
        image_size=_int_env("WEARHOUSE_AUXILIARY_YOLO_IMAGE_SIZE", 640),
        model_path=auxiliary_model_path,
    )
    tile_size = _int_env("WEARHOUSE_AUXILIARY_YOLO_TILE_SIZE", 384)
    auxiliary: RegionDetector
    if tile_size > 0:
        auxiliary = TiledRegionDetector(
            auxiliary_base,
            tile_size=tile_size,
            overlap=_float_env("WEARHOUSE_AUXILIARY_YOLO_TILE_OVERLAP", 0.0),
            padding_ratio=_float_env("WEARHOUSE_AUXILIARY_YOLO_TILE_PADDING_RATIO", 0.8),
        )
    else:
        auxiliary = auxiliary_base

    requested_categories = {
        category.strip()
        for category in os.getenv("WEARHOUSE_AUXILIARY_YOLO_CATEGORIES", "accessory").split(",")
        if category.strip()
    }
    allowed_categories = {category for category in requested_categories if category in GARMENT_GROUPS}
    if not allowed_categories:
        allowed_categories = {"accessory"}

    return AuxiliaryCategoryRegionDetector(
        primary,
        auxiliary,
        auxiliary_categories=allowed_categories,
        min_auxiliary_confidence=_float_env("WEARHOUSE_AUXILIARY_YOLO_MIN_CONFIDENCE", 0.0),
    )


def _float_env(name: str, default: float) -> float:
    value = os.getenv(name, "").strip()
    if not value:
        return default
    try:
        return float(value)
    except ValueError:
        return default


def _int_env(name: str, default: int) -> int:
    value = os.getenv(name, "").strip()
    if not value:
        return default
    try:
        return int(value)
    except ValueError:
        return default
