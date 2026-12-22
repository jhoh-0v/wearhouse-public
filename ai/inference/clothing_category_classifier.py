from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from ai.inference.fashion_siglip_tagger import ScoredLabel


CATEGORY_CLASSIFIER_VERSION = "clothing_category_classifier_v1"
CATEGORY_CLASSIFIER_FEATURE_SCHEMA = "wearhouse_fashionsiglip_embedding_v1"
CANONICAL_CATEGORIES = (
    "top",
    "bottom",
    "outerwear",
    "dress",
    "shoes",
    "boots",
    "bag",
    "accessory",
)
DEFAULT_CATEGORY_CLASSIFIER_PATH = (
    Path(__file__).resolve().parents[1] / "artifacts" / "clothing_category_classifier.json"
)


@dataclass(frozen=True)
class CategoryClassifierArtifact:
    categories: tuple[str, ...]
    weights: np.ndarray
    bias: np.ndarray
    threshold: float
    margin: float
    training_summary: dict[str, Any]


class ClothingCategoryClassifier:
    """Small linear classifier over normalized FashionSigLIP image embeddings."""

    def __init__(self, artifact: CategoryClassifierArtifact) -> None:
        self._artifact = artifact

    @classmethod
    def from_default(cls) -> "ClothingCategoryClassifier | None":
        if not DEFAULT_CATEGORY_CLASSIFIER_PATH.exists():
            return None
        return cls.from_path(DEFAULT_CATEGORY_CLASSIFIER_PATH)

    @classmethod
    def from_path(cls, path: Path) -> "ClothingCategoryClassifier":
        payload = json.loads(path.read_text(encoding="utf-8"))
        return cls(from_mapping(payload))

    def ranked(self, embedding: np.ndarray, limit: int | None = None) -> list[ScoredLabel]:
        scores = self.probabilities(embedding)
        ranked_scores = sorted(
            (
                ScoredLabel(category, round(float(score), 4))
                for category, score in zip(self._artifact.categories, scores, strict=True)
            ),
            key=lambda scored: scored.score,
            reverse=True,
        )
        return ranked_scores if limit is None else ranked_scores[:limit]

    @property
    def embedding_dimension(self) -> int:
        return int(self._artifact.weights.shape[1])

    def probabilities(self, embedding: np.ndarray) -> np.ndarray:
        normalized = normalize_embedding(np.asarray(embedding, dtype=np.float32))
        if normalized.shape[0] != self.embedding_dimension:
            raise ValueError("Embedding dimension does not match the clothing category classifier artifact.")
        logits = self._artifact.weights @ normalized + self._artifact.bias
        return softmax(logits)

    def confident_top1(self, embedding: np.ndarray) -> str | None:
        ranked = self.ranked(embedding, limit=2)
        if not ranked:
            return None
        best = ranked[0]
        second = ranked[1] if len(ranked) > 1 else None
        if best.score >= self._artifact.threshold:
            return best.value
        if second is not None and best.score - second.score >= self._artifact.margin:
            return best.value
        return None


def from_mapping(payload: dict[str, Any]) -> CategoryClassifierArtifact:
    if payload.get("version") != CATEGORY_CLASSIFIER_VERSION:
        raise ValueError("Unsupported clothing category classifier artifact version.")
    if payload.get("feature_schema") != CATEGORY_CLASSIFIER_FEATURE_SCHEMA:
        raise ValueError("Unsupported clothing category classifier feature schema.")

    categories = tuple(str(category) for category in payload.get("categories", []))
    if categories != CANONICAL_CATEGORIES:
        raise ValueError("Clothing category classifier categories must match the canonical v1 order.")

    weights = np.asarray(payload.get("weights"), dtype=np.float32)
    bias = np.asarray(payload.get("bias"), dtype=np.float32)
    if weights.ndim != 2 or weights.shape[0] != len(categories):
        raise ValueError("Clothing category classifier weights must be category x embedding_dimension.")
    if bias.ndim != 1 or bias.shape[0] != len(categories):
        raise ValueError("Clothing category classifier bias must have one value per category.")

    return CategoryClassifierArtifact(
        categories=categories,
        weights=weights,
        bias=bias,
        threshold=float(payload.get("decision_threshold", 0.55)),
        margin=float(payload.get("decision_margin", 0.14)),
        training_summary=dict(payload.get("training_summary", {})),
    )


def normalize_embedding(embedding: np.ndarray) -> np.ndarray:
    vector = np.asarray(embedding, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(vector, ord=2))
    if norm <= 1e-12 or math.isnan(norm):
        return vector
    return vector / norm


def softmax(logits: np.ndarray) -> np.ndarray:
    values = np.asarray(logits, dtype=np.float32)
    shifted = values - np.max(values)
    exp_values = np.exp(shifted)
    denominator = float(np.sum(exp_values))
    if denominator <= 0.0:
        return np.full_like(values, 1.0 / max(1, len(values)), dtype=np.float32)
    return exp_values / denominator
