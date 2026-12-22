from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from PIL import Image

from ai.inference.dominant_color_extractor import DominantColorExtractor
from ai.inference.fashion_clip_tagger import FashionClipTagger
from ai.inference.representative_cropper import CropBounds, RepresentativeCropper


CATEGORY_LABELS = ["top", "bottom", "outerwear", "dress", "shoes", "boots", "bag", "accessory"]
PATTERN_LABELS = ["solid", "striped", "plaid", "floral", "graphic"]
MATERIAL_LABELS = ["cotton", "denim", "leather", "wool", "linen", "polyester", "knit"]
STYLE_LABELS = [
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
]
SEASON_LABELS = ["spring", "summer", "fall", "winter", "all_season"]


@dataclass(frozen=True)
class ClothingAnalysisOutput:
    category: str | None
    color: str | None
    material: str | None
    pattern: str | None
    season: str | None
    style_tags: list[str]
    brand: str | None
    crop_bounds: CropBounds
    crop_image: Image.Image


class RepresentativeClothingAnalysisPipeline:
    def __init__(
        self,
        cropper: RepresentativeCropper | None = None,
        tagger: FashionClipTagger | None = None,
        color_extractor: DominantColorExtractor | None = None,
    ) -> None:
        self._cropper = cropper or RepresentativeCropper()
        self._tagger = tagger or FashionClipTagger()
        self._color_extractor = color_extractor or DominantColorExtractor()

    def analyze(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        season_hint: str | None = None,
    ) -> ClothingAnalysisOutput:
        crop, bounds = self._cropper.crop(image, category_hint=category_hint)
        embedding = self._tagger.image_embedding(crop)

        category = category_hint or self._tagger.classify_top1_from_embedding(
            embedding,
            CATEGORY_LABELS,
            threshold=0.22,
        )
        season = season_hint or self._tagger.classify_top1_from_embedding(
            embedding,
            SEASON_LABELS,
            threshold=0.18,
        )

        return ClothingAnalysisOutput(
            category=category,
            color=self._dominant_color(crop),
            material=self._tagger.classify_top1_from_embedding(
                embedding,
                MATERIAL_LABELS,
                threshold=0.20,
            ),
            pattern=self._tagger.classify_top1_from_embedding(
                embedding,
                PATTERN_LABELS,
                threshold=0.20,
            ),
            season=season,
            style_tags=self._tagger.classify_topk_from_embedding(
                embedding,
                STYLE_LABELS,
                top_k=3,
                threshold=0.18,
            ),
            brand=None,
            crop_bounds=bounds,
            crop_image=crop,
        )

    def _dominant_color(self, crop: Image.Image) -> str:
        return self._color_extractor.extract(crop)
