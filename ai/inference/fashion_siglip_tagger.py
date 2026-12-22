from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image


@dataclass(frozen=True)
class PromptedLabel:
    value: str
    prompt: str


@dataclass(frozen=True)
class ScoredLabel:
    value: str
    score: float


class FashionSiglipTagger:
    """FashionSigLIP zero-shot tagger for masked garment crops.

    The model is loaded lazily because it is large and only needed by the
    high-precision debug pipeline.
    """

    def __init__(self, model_name: str = "Marqo/marqo-fashionSigLIP") -> None:
        self._model_name = model_name
        self._model = None
        self._preprocess = None
        self._tokenizer = None
        self._device = None
        self._text_embedding_cache: dict[tuple[str, ...], np.ndarray] = {}

    def image_embedding(self, image: Image.Image) -> np.ndarray:
        model, preprocess, _, device = self._load_model()
        import torch

        rgb = self._to_rgb_for_model(image)
        pixel_values = preprocess(rgb).unsqueeze(0).to(device)

        with torch.no_grad():
            features = model.encode_image(pixel_values, normalize=True)

        return self._normalize(features.detach().cpu().numpy()[0].astype(np.float32))

    def score_labels(
        self,
        image: Image.Image,
        labels: Sequence[PromptedLabel],
    ) -> list[ScoredLabel]:
        embedding = self.image_embedding(image)
        return self.score_embedding(embedding, labels)

    def score_embedding(
        self,
        embedding: np.ndarray,
        labels: Sequence[PromptedLabel],
    ) -> list[ScoredLabel]:
        if not labels:
            return []

        prompts = tuple(label.prompt for label in labels)
        text_embeddings = self._text_embeddings(prompts)
        normalized_embedding = self._normalize(np.asarray(embedding, dtype=np.float32))
        similarities = normalized_embedding @ text_embeddings.T
        scores = self._independent_probabilities(similarities)

        return [
            ScoredLabel(value=label.value, score=round(float(score), 4))
            for label, score in zip(labels, scores, strict=True)
        ]

    def top1(
        self,
        embedding: np.ndarray,
        labels: Sequence[PromptedLabel],
        threshold: float,
    ) -> str | None:
        scores = self.score_embedding(embedding, labels)
        if not scores:
            return None

        best = max(scores, key=lambda scored: scored.score)
        return best.value if best.score >= threshold else None

    def topk(
        self,
        embedding: np.ndarray,
        labels: Sequence[PromptedLabel],
        threshold: float,
        limit: int,
    ) -> list[str]:
        scores = sorted(self.score_embedding(embedding, labels), key=lambda scored: scored.score, reverse=True)
        return [scored.value for scored in scores if scored.score >= threshold][:limit]

    def ranked(
        self,
        embedding: np.ndarray,
        labels: Sequence[PromptedLabel],
        limit: int,
    ) -> list[ScoredLabel]:
        scores = sorted(self.score_embedding(embedding, labels), key=lambda scored: scored.score, reverse=True)
        return scores[:limit]

    def _text_embeddings(self, prompts: tuple[str, ...]) -> np.ndarray:
        cached = self._text_embedding_cache.get(prompts)
        if cached is not None:
            return cached

        model, _, tokenizer, device = self._load_model()
        import torch

        input_ids = tokenizer(list(prompts)).to(device)

        with torch.no_grad():
            features = model.encode_text(input_ids, normalize=True)

        normalized = self._normalize(features.detach().cpu().numpy().astype(np.float32))
        self._text_embedding_cache[prompts] = normalized
        return normalized

    def _independent_probabilities(self, similarities: np.ndarray) -> np.ndarray:
        model, _, _, _ = self._load_model()
        scale = 10.0
        bias = 0.0

        try:
            import torch

            if hasattr(model, "logit_scale"):
                value = model.logit_scale.detach()
                if isinstance(value, torch.Tensor):
                    value = value.exp() if float(value.detach().cpu()) < 10.0 else value
                    scale = float(value.detach().cpu())
            if hasattr(model, "logit_bias"):
                bias_value = model.logit_bias.detach()
                if isinstance(bias_value, torch.Tensor):
                    bias = float(bias_value.detach().cpu())
        except Exception:
            pass

        logits = np.clip((similarities * scale) + bias, -40.0, 40.0)
        return 1.0 / (1.0 + np.exp(-logits))

    def _load_model(self):
        if (
            self._model is not None
            and self._preprocess is not None
            and self._tokenizer is not None
            and self._device is not None
        ):
            return self._model, self._preprocess, self._tokenizer, self._device

        try:
            import torch
            import open_clip
        except ImportError as exception:
            raise RuntimeError(
                "FashionSigLIP tagging requires torch and open_clip_torch. Install ai/requirements.txt before running."
            ) from exception

        device = self._select_device(torch)
        hub_id = f"hf-hub:{self._model_name}"
        model, preprocess, tokenizer = self._load_open_clip_assets(open_clip, hub_id)
        model = model.to(device)
        model.eval()
        self._model = model
        self._preprocess = preprocess
        self._tokenizer = tokenizer
        self._device = device
        return model, preprocess, tokenizer, device

    def _select_device(self, torch) -> str:
        requested = os.getenv("WEARHOUSE_AI_DEVICE", "auto").strip().lower()
        if requested == "cpu":
            return "cpu"
        if requested == "cuda":
            return "cuda" if torch.cuda.is_available() else "cpu"
        return "cuda" if torch.cuda.is_available() else "cpu"

    def _load_open_clip_assets(self, open_clip, hub_id: str):
        original_download = None
        try:
            import open_clip.factory as open_clip_factory

            original_download = open_clip_factory.download_pretrained_from_hf
            open_clip_factory.download_pretrained_from_hf = self._local_hf_download(original_download)
            model, _, preprocess = open_clip.create_model_and_transforms(hub_id)
            tokenizer = open_clip.get_tokenizer(hub_id, local_files_only=True)
            return model, preprocess, tokenizer
        except Exception:
            if original_download is not None:
                open_clip_factory.download_pretrained_from_hf = original_download
            model, _, preprocess = open_clip.create_model_and_transforms(hub_id)
            tokenizer = open_clip.get_tokenizer(hub_id)
            return model, preprocess, tokenizer
        finally:
            if original_download is not None:
                open_clip_factory.download_pretrained_from_hf = original_download

    def _local_hf_download(self, fallback):
        def download(model_id: str, filename: str | None = None, revision: str | None = None, cache_dir: str | None = None):
            local_file = self._cached_hf_file(model_id, filename)
            if local_file is not None:
                return str(local_file)
            return fallback(model_id, filename=filename, revision=revision, cache_dir=cache_dir)

        return download

    def _cached_hf_file(self, model_id: str, filename: str | None) -> Path | None:
        cache_root = Path.home() / ".cache" / "huggingface" / "hub"
        snapshot_root = cache_root / f"models--{model_id.replace('/', '--')}" / "snapshots"
        if not snapshot_root.exists():
            return None

        candidates = [filename] if filename else ["open_clip_model.safetensors", "open_clip_pytorch_model.bin"]
        snapshots = sorted(
            (path for path in snapshot_root.iterdir() if path.is_dir()),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        for snapshot in snapshots:
            for candidate in candidates:
                if not candidate:
                    continue
                path = snapshot / candidate
                if path.exists():
                    return path
        return None

    def _to_rgb_for_model(self, image: Image.Image) -> Image.Image:
        if image.mode != "RGBA":
            return image.convert("RGB")

        background = Image.new("RGBA", image.size, (255, 255, 255, 255))
        return Image.alpha_composite(background, image).convert("RGB")

    def _normalize(self, embedding: np.ndarray) -> np.ndarray:
        norms = np.linalg.norm(embedding, ord=2, axis=-1, keepdims=True)
        norms = np.clip(norms, a_min=1e-12, a_max=None)
        return embedding / norms
