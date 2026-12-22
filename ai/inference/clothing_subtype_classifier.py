from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import numpy as np

from ai.inference.fashion_siglip_tagger import PromptedLabel, ScoredLabel


class EmbeddingLabelRanker(Protocol):
    def ranked(
        self,
        embedding: np.ndarray,
        labels: list[PromptedLabel],
        limit: int,
    ) -> list[ScoredLabel]:
        ...


@dataclass(frozen=True)
class ClothingSubtypeResult:
    subtype: str | None
    tryon_slot_hint: str | None
    scores: list[ScoredLabel]


SUBTYPE_PROMPTS: dict[str, list[PromptedLabel]] = {
    "top": [
        PromptedLabel("t_shirt", "a product photo of a t-shirt or short sleeve tee"),
        PromptedLabel("shirt", "a product photo of a collared shirt or button down shirt"),
        PromptedLabel("blouse", "a product photo of a blouse"),
        PromptedLabel("knit_top", "a product photo of a knit top or sweater"),
        PromptedLabel("hoodie", "a product photo of a hoodie or hooded sweatshirt"),
        PromptedLabel("sweatshirt", "a product photo of a sweatshirt"),
        PromptedLabel("tank_top", "a product photo of a sleeveless tank top"),
    ],
    "bottom": [
        PromptedLabel("jeans", "a product photo of jeans"),
        PromptedLabel("trousers", "a product photo of tailored trousers or slacks"),
        PromptedLabel("shorts", "a product photo of shorts"),
        PromptedLabel("skirt", "a product photo of a skirt"),
        PromptedLabel("leggings", "a product photo of leggings"),
    ],
    "outerwear": [
        PromptedLabel("coat", "a product photo of a coat or long coat"),
        PromptedLabel("jacket", "a product photo of a jacket"),
        PromptedLabel("blazer", "a product photo of a blazer"),
        PromptedLabel("cardigan", "a product photo of a cardigan"),
        PromptedLabel("vest", "a product photo of a sleeveless vest or waistcoat worn as an outer layer"),
        PromptedLabel("windbreaker", "a product photo of a windbreaker or light shell jacket"),
    ],
    "dress": [
        PromptedLabel("dress", "a product photo of a dress"),
        PromptedLabel("jumpsuit", "a product photo of a jumpsuit"),
        PromptedLabel("romper", "a product photo of a romper"),
    ],
    "shoes": [
        PromptedLabel("sneaker", "a product photo of sneakers or athletic shoes"),
        PromptedLabel("loafer", "a product photo of loafers"),
        PromptedLabel("dress_shoe", "a product photo of formal dress shoes"),
        PromptedLabel("flat", "a product photo of flat shoes"),
        PromptedLabel("heel", "a product photo of high heels or pumps"),
        PromptedLabel("sandal", "a product photo of sandals or open toe shoes"),
    ],
    "boots": [
        PromptedLabel("ankle_boot", "a product photo of ankle boots or booties"),
        PromptedLabel("tall_boot", "a product photo of tall boots"),
        PromptedLabel("heeled_boot", "a product photo of heeled boots"),
        PromptedLabel("lace_up_boot", "a product photo of lace-up boots"),
        PromptedLabel("rain_boot", "a product photo of rain boots"),
    ],
    "bag": [
        PromptedLabel("tote_bag", "a product photo of a tote bag"),
        PromptedLabel("backpack", "a product photo of a backpack"),
        PromptedLabel("handbag", "a product photo of a handbag or purse"),
        PromptedLabel("crossbody_bag", "a product photo of a crossbody bag"),
        PromptedLabel("wallet", "a product photo of a wallet"),
    ],
    "accessory": [
        PromptedLabel("hat", "a product photo of a hat or cap"),
        PromptedLabel("scarf", "a product photo of a scarf"),
        PromptedLabel("belt", "a product photo of a belt"),
        PromptedLabel("tie", "a product photo of a necktie"),
        PromptedLabel("glasses", "a product photo of glasses or sunglasses"),
        PromptedLabel("watch", "a product photo of a watch"),
        PromptedLabel("jewelry", "a product photo of jewelry"),
    ],
}


DEFAULT_TRYON_SLOT_HINTS = {
    "top": "upper_body",
    "bottom": "lower_body",
    "outerwear": "outer_layer",
    "dress": "full_body",
    "shoes": "footwear_low",
    "boots": "footwear_high_shaft",
    "bag": "carried_item",
    "accessory": "accessory_overlay",
}


SUBTYPE_TRYON_SLOT_HINTS = {
    "coat": "outer_layer_long",
    "vest": "outer_layer_sleeveless",
    "dress": "full_body_dress",
    "jumpsuit": "full_body_pants",
    "romper": "full_body_pants",
    "shorts": "lower_body_short",
    "skirt": "lower_body_skirt",
    "sandal": "footwear_open",
    "heel": "footwear_heeled",
    "ankle_boot": "footwear_high_shaft",
    "tall_boot": "footwear_high_shaft",
    "heeled_boot": "footwear_high_shaft",
    "lace_up_boot": "footwear_high_shaft",
    "rain_boot": "footwear_high_shaft",
    "tote_bag": "carried_item",
    "backpack": "carried_item_back",
}


class ClothingSubtypeClassifier:
    """Classifies transient fine-grained garment hints from an existing image embedding.

    These labels are internal model hints. They must not be persisted as
    canonical clothing metadata or emitted as user-facing style tags.
    """

    def classify(
        self,
        category: str | None,
        embedding: np.ndarray,
        tagger: EmbeddingLabelRanker,
    ) -> ClothingSubtypeResult:
        normalized_category = self._normalize_category(category)
        default_slot = DEFAULT_TRYON_SLOT_HINTS.get(normalized_category)
        prompts = SUBTYPE_PROMPTS.get(normalized_category or "")
        if not prompts:
            return ClothingSubtypeResult(
                subtype=None,
                tryon_slot_hint=default_slot,
                scores=[],
            )

        scores = sorted(
            tagger.ranked(embedding, prompts, limit=len(prompts)),
            key=lambda score: score.score,
            reverse=True,
        )
        subtype = self._accepted_subtype(scores)
        slot = SUBTYPE_TRYON_SLOT_HINTS.get(subtype or "", default_slot)
        return ClothingSubtypeResult(
            subtype=subtype,
            tryon_slot_hint=slot,
            scores=scores,
        )

    def _accepted_subtype(self, scores: list[ScoredLabel]) -> str | None:
        if not scores:
            return None

        best = scores[0]
        second = scores[1] if len(scores) > 1 else None
        margin = best.score - second.score if second else best.score
        if best.score >= 0.55:
            return best.value
        if best.score >= 0.42 and margin >= 0.06:
            return best.value
        return None

    def _normalize_category(self, category: str | None) -> str | None:
        if category is None:
            return None
        value = category.strip().lower()
        return value or None
