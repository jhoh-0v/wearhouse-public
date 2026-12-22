from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Sequence

import numpy as np
from PIL import Image


class FashionClipTagger:
    def __init__(self, model_name: str = "patrickjohncyh/fashion-clip") -> None:
        self._model = self._load_model(model_name)
        self._text_embedding_cache: dict[tuple[str, ...], np.ndarray] = {}

    def image_embedding(self, image: Image.Image) -> np.ndarray:
        return self._image_embedding(image)

    def classify_top1(
        self,
        image: Image.Image,
        labels: Sequence[str],
        threshold: float,
    ) -> str | None:
        embedding = self.image_embedding(image)
        return self.classify_top1_from_embedding(embedding, labels, threshold)

    def classify_top1_from_embedding(
        self,
        embedding: np.ndarray,
        labels: Sequence[str],
        threshold: float,
    ) -> str | None:
        scores = self.score_embedding(embedding, labels)
        index = int(np.argmax(scores))
        score = float(scores[index])
        return labels[index] if score >= threshold else None

    def classify_topk(
        self,
        image: Image.Image,
        labels: Sequence[str],
        top_k: int,
        threshold: float,
    ) -> list[str]:
        embedding = self.image_embedding(image)
        return self.classify_topk_from_embedding(embedding, labels, top_k, threshold)

    def classify_topk_from_embedding(
        self,
        embedding: np.ndarray,
        labels: Sequence[str],
        top_k: int,
        threshold: float,
    ) -> list[str]:
        scores = self.score_embedding(embedding, labels)
        ranked = np.argsort(scores)[::-1]
        selected: list[str] = []

        for index in ranked[:top_k]:
            score = float(scores[index])
            if score >= threshold:
                selected.append(labels[int(index)])

        return selected

    def score_labels(self, image: Image.Image, labels: Sequence[str]) -> np.ndarray:
        if not labels:
            raise ValueError("labels must not be empty")

        embedding = self.image_embedding(image)
        return self.score_embedding(embedding, labels)

    def score_embedding(self, embedding: np.ndarray, labels: Sequence[str]) -> np.ndarray:
        if not labels:
            raise ValueError("labels must not be empty")

        text_embeddings = self._text_embeddings(tuple(labels))
        normalized_embedding = self._normalize(np.asarray(embedding, dtype=np.float32))
        return normalized_embedding @ text_embeddings.T

    def _image_embedding(self, image: Image.Image) -> np.ndarray:
        with TemporaryDirectory() as directory:
            path = Path(directory) / "crop.jpg"
            self._to_rgb_for_model(image).save(path, format="JPEG", quality=95)
            embedding = self._model.encode_images([str(path)], batch_size=1)[0]
        return self._normalize(np.asarray(embedding, dtype=np.float32))

    def _to_rgb_for_model(self, image: Image.Image) -> Image.Image:
        if image.mode != "RGBA":
            return image.convert("RGB")

        background = Image.new("RGBA", image.size, (255, 255, 255, 255))
        return Image.alpha_composite(background, image).convert("RGB")

    def _text_embeddings(self, labels: tuple[str, ...]) -> np.ndarray:
        cached = self._text_embedding_cache.get(labels)
        if cached is not None:
            return cached

        embeddings = self._model.encode_text(list(labels), batch_size=max(8, len(labels)))
        normalized = self._normalize(np.asarray(embeddings, dtype=np.float32))
        self._text_embedding_cache[labels] = normalized
        return normalized

    def _normalize(self, embeddings: np.ndarray) -> np.ndarray:
        norms = np.linalg.norm(embeddings, ord=2, axis=-1, keepdims=True)
        norms = np.clip(norms, a_min=1e-12, a_max=None)
        return embeddings / norms

    def _load_model(self, model_name: str):
        from fashion_clip.fashion_clip import FashionCLIP

        return FashionCLIP(model_name)
