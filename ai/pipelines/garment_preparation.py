from __future__ import annotations

import base64
import os
from dataclasses import dataclass
from io import BytesIO
from typing import Protocol

import cv2
import numpy as np
from PIL import Image

from ai.inference.representative_cropper import CropBounds
from ai.pipelines.virtual_tryon_garment_extraction import (
    UPPER_BODY_GROUPS,
    GarmentExtractionResult,
    VirtualTryOnGarmentExtractor,
)


RECONSTRUCTION_TRIGGER_FLAGS = {
    "open_front_or_center_gap",
    "strong_left_right_asymmetry",
    "garment_may_be_partial",
    "very_low_visible_area",
}

DETERMINISTIC_REJECTION_FLAGS = {
    "worn_pose_sleeves_extended",
    "center_opening_still_visible",
}

FREE_EXTRACTION_BLOCKING_FLAGS = {
    "deterministic_reconstruction_not_tryon_ready",
    "low_product_cutout_confidence",
    "requires_product_or_generative_reference",
    "boot_reference_too_small_for_shaft_preservation",
    "source_crop_may_be_truncated",
}

BLOCKING_REASON_BY_FLAG = {
    "boot_reference_too_small_for_shaft_preservation": "footwear_shaft_detail_insufficient",
    "center_opening_still_visible": "reconstructed_garment_has_large_center_gap",
    "deterministic_reconstruction_not_tryon_ready": "deterministic_reconstruction_not_release_quality",
    "low_product_cutout_confidence": "product_cutout_confidence_low",
    "requires_product_or_generative_reference": "product_or_generative_reference_required",
    "source_crop_may_be_truncated": "source_crop_truncated",
    "worn_pose_sleeves_extended": "worn_pose_shape_not_product_like",
}

RECOMMENDED_ACTION_BY_FLAG = {
    "boot_reference_too_small_for_shaft_preservation": "ask_user_for_full_footwear_reference_preserving_shaft_height",
    "center_opening_still_visible": "use_generative_garment_completion_before_provider_tryon",
    "deterministic_reconstruction_not_tryon_ready": "use_generative_garment_completion_before_provider_tryon",
    "low_product_cutout_confidence": "ask_user_for_cleaner_product_photo",
    "requires_product_or_generative_reference": "use_product_photo_or_generative_garment_completion",
    "source_crop_may_be_truncated": "ask_user_for_full_item_photo_or_manual_recrop",
    "worn_pose_sleeves_extended": "use_generative_garment_completion_before_provider_tryon",
}

BLOCKING_REASON_BY_RECONSTRUCTION_STATUS = {
    "generative_provider_unconfigured": "generative_garment_completion_unconfigured",
    "generative_reconstruction_failed": "generative_garment_completion_failed",
    "needs_generative_reconstruction": "generative_garment_completion_required",
    "required_skipped": "reconstruction_required_but_disabled",
    "required_unavailable": "deterministic_reconstruction_unavailable",
}

RECOMMENDED_ACTION_BY_RECONSTRUCTION_STATUS = {
    "generative_provider_unconfigured": "configure_generative_garment_completion_provider",
    "generative_reconstruction_failed": "retry_or_review_generative_garment_completion",
    "needs_generative_reconstruction": "use_generative_garment_completion_before_provider_tryon",
    "required_skipped": "enable_reconstruction_or_upload_product_photo",
    "required_unavailable": "use_product_photo_or_generative_garment_completion",
}


@dataclass(frozen=True)
class GarmentReconstructionResult:
    image: Image.Image
    status: str
    notes: list[str]


@dataclass(frozen=True)
class PreparedGarmentResult:
    evidence: GarmentExtractionResult
    tryon_image: Image.Image
    tryon_source: str
    tryon_ready: bool
    reconstruction_status: str
    quality_flags: list[str]
    quality_score: float
    reconstruction_notes: list[str]
    blocking_reasons: list[str]
    recommended_actions: list[str]


class GarmentReconstructor(Protocol):
    def reconstruct(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
    ) -> GarmentReconstructionResult:
        ...


class SymmetryGarmentReconstructor:
    """Fast geometric completion for try-on inputs.

    This is intentionally conservative: it only mirrors visible garment pixels when
    the extracted garment is clearly asymmetric. It produces a try-on input, not a
    verified original product image.
    """

    def reconstruct(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
    ) -> GarmentReconstructionResult:
        if evidence.category not in UPPER_BODY_GROUPS and evidence.category != "dress":
            return GarmentReconstructionResult(
                image=evidence.image,
                status="not_required",
                notes=["symmetry_completion_supported_for_upper_body_only"],
            )

        if not RECONSTRUCTION_TRIGGER_FLAGS.intersection(quality_flags):
            return GarmentReconstructionResult(
                image=evidence.image,
                status="not_required",
                notes=[],
            )

        completed = self._complete_by_symmetry(evidence.image)
        if completed is None:
            return GarmentReconstructionResult(
                image=evidence.image,
                status="required_unavailable",
                notes=["insufficient_visible_pixels_for_fast_completion"],
            )

        return GarmentReconstructionResult(
            image=completed,
            status="completed",
            notes=["fast_symmetry_completion_applied"],
        )

    def _complete_by_symmetry(self, image: Image.Image) -> Image.Image | None:
        rgba = image.convert("RGBA")
        array = np.asarray(rgba, dtype=np.uint8)
        alpha = array[:, :, 3]
        alpha_bounds = self._alpha_bounds(alpha)
        if alpha_bounds is None:
            return None

        alpha_width = alpha_bounds.right - alpha_bounds.left
        alpha_height = alpha_bounds.bottom - alpha_bounds.top
        if alpha_height > 0 and alpha_width / alpha_height < 0.56:
            narrow_completion = self._complete_narrow_panel(array, alpha_bounds)
            if narrow_completion is not None:
                return narrow_completion

        bounds = self._completion_bounds(alpha_bounds, alpha.shape[1], alpha.shape[0])
        width = bounds.right - bounds.left
        height = bounds.bottom - bounds.top
        if width < 32 or height < 48:
            return None

        roi = array[bounds.top : bounds.bottom, bounds.left : bounds.right].copy()
        roi_alpha = roi[:, :, 3] > 12
        mid = roi.shape[1] // 2
        left_area = int(roi_alpha[:, :mid].sum())
        right_area = int(roi_alpha[:, mid:].sum())
        larger = max(left_area, right_area)
        smaller = max(1, min(left_area, right_area))
        if larger / smaller < 1.28 and self._center_gap_ratio(roi_alpha) > 0.42:
            return None

        mirrored = np.flip(roi, axis=1)
        mirrored_alpha = mirrored[:, :, 3]
        original_alpha = roi[:, :, 3]
        fill_mask = (original_alpha <= 16) & (mirrored_alpha > 16)
        if int(fill_mask.sum()) < max(96, int(roi_alpha.sum() * 0.05)):
            return None

        fill_alpha = cv2.GaussianBlur((fill_mask.astype(np.uint8) * 255), (5, 5), 0)
        fill_alpha = np.minimum(fill_alpha, mirrored_alpha)

        completed_roi = roi.copy()
        for channel in range(3):
            completed_roi[:, :, channel] = np.where(fill_mask, mirrored[:, :, channel], completed_roi[:, :, channel])
        completed_roi[:, :, 3] = np.maximum(original_alpha, fill_alpha).astype(np.uint8)

        completed = array.copy()
        completed[bounds.top : bounds.bottom, bounds.left : bounds.right] = completed_roi
        return self._regularize_completed_image(Image.fromarray(completed, mode="RGBA"), alpha)

    def _complete_narrow_panel(self, array: np.ndarray, bounds: CropBounds) -> Image.Image | None:
        panel = array[bounds.top : bounds.bottom, bounds.left : bounds.right].copy()
        panel_alpha = panel[:, :, 3]
        if int((panel_alpha > 12).sum()) < 96:
            return None

        mirrored = np.flip(panel, axis=1)
        panel_width = bounds.right - bounds.left
        image_width = array.shape[1]
        image_height = array.shape[0]
        source_center = (bounds.left + bounds.right) / 2

        if source_center >= image_width / 2 and bounds.left - panel_width >= 0:
            target_left = bounds.left - panel_width
        elif bounds.right + panel_width <= image_width:
            target_left = bounds.right
        elif bounds.left - panel_width >= 0:
            target_left = bounds.left - panel_width
        else:
            return None

        target_right = min(target_left + panel_width, image_width)
        target_bottom = min(bounds.bottom, image_height)
        target_width = target_right - target_left
        target_height = target_bottom - bounds.top
        if target_width <= 0 or target_height <= 0:
            return None

        mirrored = mirrored[:target_height, :target_width]
        completed = array.copy()
        target = completed[bounds.top : target_bottom, target_left:target_right]
        fill_mask = (target[:, :, 3] <= 16) & (mirrored[:, :, 3] > 16)
        if int(fill_mask.sum()) < max(96, int((panel_alpha > 12).sum() * 0.18)):
            return None

        fill_alpha = cv2.GaussianBlur((fill_mask.astype(np.uint8) * 255), (5, 5), 0)
        fill_alpha = np.minimum(fill_alpha, mirrored[:, :, 3])
        for channel in range(3):
            target[:, :, channel] = np.where(fill_mask, mirrored[:, :, channel], target[:, :, channel])
        target[:, :, 3] = np.maximum(target[:, :, 3], fill_alpha).astype(np.uint8)
        completed[bounds.top : target_bottom, target_left:target_right] = target
        return self._regularize_completed_image(Image.fromarray(completed, mode="RGBA"), array[:, :, 3])

    def _center_gap_ratio(self, mask: np.ndarray) -> float:
        width = mask.shape[1]
        if width < 10:
            return 1.0
        center_width = max(3, int(width * 0.18))
        start = max(0, (width - center_width) // 2)
        end = min(width, start + center_width)
        center_density = float(mask[:, start:end].mean())
        side_density = max(float(mask[:, : start or 1].mean()), float(mask[:, end:].mean()))
        if side_density <= 0:
            return 1.0
        return center_density / side_density

    def _alpha_bounds(self, alpha: np.ndarray) -> CropBounds | None:
        ys, xs = np.where(alpha > 8)
        if len(xs) == 0 or len(ys) == 0:
            return None
        return CropBounds(int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)

    def _completion_bounds(self, bounds: CropBounds, image_width: int, image_height: int) -> CropBounds:
        width = bounds.right - bounds.left
        height = bounds.bottom - bounds.top
        target_width = max(width, int(height * 0.64))
        pad_x = max(8, (target_width - width) // 2)
        pad_y = max(4, int(height * 0.03))
        return CropBounds(
            left=max(bounds.left - pad_x, 0),
            top=max(bounds.top - pad_y, 0),
            right=min(bounds.right + pad_x, image_width),
            bottom=min(bounds.bottom + pad_y, image_height),
        )

    def _center_alpha_on_canvas(self, image: Image.Image) -> Image.Image:
        rgba = image.convert("RGBA")
        array = np.asarray(rgba, dtype=np.uint8)
        bounds = self._alpha_bounds(array[:, :, 3])
        if bounds is None:
            return rgba

        garment = rgba.crop((bounds.left, bounds.top, bounds.right, bounds.bottom))
        canvas = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
        x = (rgba.width - garment.width) // 2
        y = (rgba.height - garment.height) // 2
        canvas.alpha_composite(garment, (x, y))
        return canvas

    def _regularize_completed_image(self, image: Image.Image, original_alpha: np.ndarray) -> Image.Image:
        rgba = image.convert("RGBA")
        array = np.asarray(rgba, dtype=np.uint8).copy()
        alpha = array[:, :, 3]
        bounds = self._alpha_bounds(alpha)
        if bounds is None:
            return rgba

        roi_alpha = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right]
        roi_mask = roi_alpha > 8
        height, width = roi_mask.shape
        if width < 24 or height < 32:
            return self._center_alpha_on_canvas(rgba)

        kernel_size = max(5, min(25, (min(width, height) // 18) * 2 + 1))
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
        regularized = cv2.morphologyEx(roi_mask.astype(np.uint8), cv2.MORPH_CLOSE, kernel, iterations=2).astype(bool)
        regularized = cv2.morphologyEx(regularized.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8), iterations=1).astype(bool)
        regularized = self._keep_largest_component(regularized)

        original_area = max(1, int(roi_mask.sum()))
        regularized_area = int(regularized.sum())
        if regularized_area > int(original_area * 1.85):
            regularized = roi_mask

        original_roi_alpha = original_alpha[bounds.top : bounds.bottom, bounds.left : bounds.right]
        fill_mask = regularized & (roi_alpha <= 16)
        if int(fill_mask.sum()) > 0:
            roi_rgb = array[bounds.top : bounds.bottom, bounds.left : bounds.right, :3]
            inpaint_mask = (fill_mask.astype(np.uint8) * 255)
            inpainted = cv2.inpaint(cv2.cvtColor(roi_rgb, cv2.COLOR_RGB2BGR), inpaint_mask, 5, cv2.INPAINT_TELEA)
            inpainted = cv2.cvtColor(inpainted, cv2.COLOR_BGR2RGB)
            roi_rgb[fill_mask] = inpainted[fill_mask]
            array[bounds.top : bounds.bottom, bounds.left : bounds.right, :3] = roi_rgb

        merged_alpha = np.maximum(roi_alpha, np.where(regularized, 235, 0).astype(np.uint8))
        merged_alpha = np.where(original_roi_alpha > 16, np.maximum(merged_alpha, original_roi_alpha), merged_alpha)
        merged_alpha = cv2.GaussianBlur(merged_alpha, (3, 3), 0)
        array[bounds.top : bounds.bottom, bounds.left : bounds.right, 3] = merged_alpha
        return self._center_alpha_on_canvas(Image.fromarray(array, mode="RGBA"))

    def _keep_largest_component(self, mask: np.ndarray) -> np.ndarray:
        component_count, labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        if component_count <= 2:
            return mask

        largest_label = max(range(1, component_count), key=lambda label: int((labels == label).sum()))
        largest = labels == largest_label
        largest_area = int(largest.sum())
        kept = largest.copy()
        for label in range(1, component_count):
            if label == largest_label:
                continue
            component = labels == label
            if int(component.sum()) >= max(192, int(largest_area * 0.08)):
                kept |= component
        return kept


class OpenAIGarmentCompletionReconstructor:
    """Remote image-edit completion for garments that deterministic cleanup rejects."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
        timeout_seconds: int = 120,
    ) -> None:
        self._api_key = api_key if api_key is not None else os.getenv("OPENAI_API_KEY")
        self._model = model or os.getenv("GARMENT_RECONSTRUCTION_OPENAI_MODEL", "gpt-image-1.5")
        self._base_url = (base_url or os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")).rstrip("/")
        self._timeout_seconds = timeout_seconds

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def reconstruct(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
    ) -> GarmentReconstructionResult:
        if not self._api_key:
            return GarmentReconstructionResult(
                image=evidence.image,
                status="generative_provider_unconfigured",
                notes=["OPENAI_API_KEY_missing"],
            )

        try:
            image = self._call_image_edit(evidence, quality_flags)
        except Exception as exception:
            return GarmentReconstructionResult(
                image=evidence.image,
                status="generative_reconstruction_failed",
                notes=[str(exception)[:240]],
            )

        return GarmentReconstructionResult(
            image=image,
            status="completed",
            notes=["openai_garment_completion_applied"],
        )

    def _call_image_edit(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
    ) -> Image.Image:
        import requests

        image_bytes = BytesIO()
        evidence.image.save(image_bytes, format="PNG")
        image_bytes.seek(0)

        response = requests.post(
            f"{self._base_url}/images/edits",
            headers={"Authorization": f"Bearer {self._api_key}"},
            data={
                "model": self._model,
                "prompt": self._prompt(evidence, quality_flags),
                "size": "1024x1024",
                "background": "transparent",
                "output_format": "png",
            },
            files={"image": ("garment_evidence.png", image_bytes.getvalue(), "image/png")},
            timeout=self._timeout_seconds,
        )
        if response.status_code >= 400:
            raise RuntimeError(f"OpenAI image edit failed: HTTP {response.status_code} {response.text[:180]}")

        payload = response.json()
        data = payload.get("data") or []
        if not data:
            raise RuntimeError("OpenAI image edit returned no image data.")

        first = data[0]
        if first.get("b64_json"):
            return Image.open(BytesIO(base64.b64decode(first["b64_json"]))).convert("RGBA")
        if first.get("url"):
            image_response = requests.get(first["url"], timeout=self._timeout_seconds)
            image_response.raise_for_status()
            return Image.open(BytesIO(image_response.content)).convert("RGBA")

        raise RuntimeError("OpenAI image edit response did not include b64_json or url.")

    def _prompt(self, evidence: GarmentExtractionResult, quality_flags: list[str]) -> str:
        category = evidence.category or "garment"
        classes = ", ".join(evidence.source_classes) or category
        flags = ", ".join(quality_flags) or "none"
        return (
            "Create a clean, complete, front-facing product image of the same clothing item for virtual try-on. "
            f"Garment category: {category}. Detected classes: {classes}. Quality issues: {flags}. "
            "Use the uploaded image only as reference for color, fabric, logo placement, collar, cuffs, seams, "
            "pockets, hem, and overall design. Remove the person, face, hands, body, bag straps, tickets, and background. "
            "Reconstruct occluded and missing garment parts so the item looks like a normal standalone product cutout. "
            "For outerwear, make both sleeves hang naturally downward, keep the front view coherent, preserve visible logos, "
            "and close impossible holes caused by the wearer while keeping an open-front jacket plausible if the original is open. "
            "Output only one garment centered on a transparent background. Do not add a mannequin, model, hanger, text labels, "
            "extra accessories, or unrelated clothing."
        )


class VirtualTryOnGarmentPreparer:
    def __init__(
        self,
        extractor: VirtualTryOnGarmentExtractor | None = None,
        reconstructor: GarmentReconstructor | None = None,
        generative_reconstructor: GarmentReconstructor | None = None,
    ) -> None:
        self._extractor = extractor or VirtualTryOnGarmentExtractor()
        self._reconstructor = reconstructor or SymmetryGarmentReconstructor()
        self._generative_reconstructor = generative_reconstructor

    def prepare(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        extraction_mode: str = "fast",
        reconstruct: bool = True,
    ) -> PreparedGarmentResult:
        evidence = self._extractor.extract(
            image,
            category_hint=category_hint,
            mode=extraction_mode,
        )
        quality_flags = self._quality_flags(evidence)
        reconstruction_required = bool(RECONSTRUCTION_TRIGGER_FLAGS.intersection(quality_flags))

        if reconstruct:
            reconstruction = self._reconstructor.reconstruct(evidence, quality_flags)
        elif reconstruction_required:
            reconstruction = GarmentReconstructionResult(
                image=evidence.image,
                status="required_skipped",
                notes=["reconstruction_disabled"],
            )
        else:
            reconstruction = GarmentReconstructionResult(
                image=evidence.image,
                status="not_required",
                notes=[],
            )

        post_flags = self._post_reconstruction_flags(evidence, reconstruction.image, reconstruction.status)
        if reconstruction.status == "completed" and DETERMINISTIC_REJECTION_FLAGS.intersection(post_flags):
            reconstruction, post_flags = self._try_generative_reconstruction(evidence, quality_flags, post_flags)

        quality_flags = sorted(set(quality_flags + post_flags))
        quality_flags = sorted(set(quality_flags + self._free_extraction_flags(evidence, reconstruction)))
        quality_score = self._quality_score(quality_flags)
        tryon_source = "reconstructed" if reconstruction.status == "completed" else "evidence"
        tryon_ready = self._is_tryon_ready(evidence, reconstruction, quality_flags)
        blocking_reasons = self._blocking_reasons(tryon_ready, reconstruction, quality_flags)
        recommended_actions = self._recommended_actions(tryon_ready, reconstruction, quality_flags)
        return PreparedGarmentResult(
            evidence=evidence,
            tryon_image=reconstruction.image,
            tryon_source=tryon_source,
            tryon_ready=tryon_ready,
            reconstruction_status=reconstruction.status,
            quality_flags=quality_flags,
            quality_score=quality_score,
            reconstruction_notes=reconstruction.notes,
            blocking_reasons=blocking_reasons,
            recommended_actions=recommended_actions,
        )

    def _try_generative_reconstruction(
        self,
        evidence: GarmentExtractionResult,
        quality_flags: list[str],
        rejection_flags: list[str],
    ) -> tuple[GarmentReconstructionResult, list[str]]:
        fallback = GarmentReconstructionResult(
            image=evidence.image,
            status="needs_generative_reconstruction",
            notes=[
                "deterministic_reconstruction_rejected",
                "use_generative_garment_completion_for_tryon_ready_asset",
            ],
        )
        if self._generative_reconstructor is None:
            return fallback, rejection_flags

        generative = self._generative_reconstructor.reconstruct(evidence, sorted(set(quality_flags + rejection_flags)))
        generative_flags = self._generated_reconstruction_flags(generative.image, generative.status)
        if generative.status == "completed" and not DETERMINISTIC_REJECTION_FLAGS.intersection(generative_flags):
            return generative, generative_flags

        return GarmentReconstructionResult(
            image=evidence.image,
            status="needs_generative_reconstruction",
            notes=fallback.notes + generative.notes,
        ), sorted(set(rejection_flags + generative_flags))

    def _quality_flags(self, evidence: GarmentExtractionResult) -> list[str]:
        flags = list(dict.fromkeys(evidence.warnings))
        alpha = np.asarray(evidence.image.getchannel("A"))
        bounds = self._alpha_bounds(alpha)
        if bounds is None:
            return sorted(set(flags + ["very_low_visible_area", "reconstruction_required"]))

        if evidence.visible_ratio < 0.05 and "very_low_visible_area" not in flags:
            flags.append("very_low_visible_area")

        if evidence.category in UPPER_BODY_GROUPS or evidence.category == "dress":
            width = bounds.right - bounds.left
            height = bounds.bottom - bounds.top
            fill_ratio = self._fill_ratio(alpha, bounds)
            source_classes = " ".join(evidence.source_classes).lower()
            is_long_outerwear = evidence.category == "outerwear" and any(
                term in source_classes for term in ["coat", "trench"]
            )
            if height > 0 and width / height < 0.42 and not (is_long_outerwear and fill_ratio > 0.62):
                flags.append("garment_may_be_partial")

            left_area, right_area = self._left_right_area(alpha, bounds)
            larger = max(left_area, right_area)
            smaller = max(1, min(left_area, right_area))
            if larger / smaller >= 1.45:
                flags.append("strong_left_right_asymmetry")

            if self._center_gap_ratio(alpha, bounds) < 0.34:
                flags.append("open_front_or_center_gap")

        if RECONSTRUCTION_TRIGGER_FLAGS.intersection(flags):
            flags.append("reconstruction_required")

        return sorted(set(flags))

    def _quality_score(self, flags: list[str]) -> float:
        penalties = {
            "very_low_visible_area": 0.34,
            "garment_may_be_partial": 0.24,
            "strong_left_right_asymmetry": 0.18,
            "open_front_or_center_gap": 0.16,
            "mask_may_include_background": 0.20,
            "reconstruction_required": 0.08,
            "worn_pose_sleeves_extended": 0.30,
            "center_opening_still_visible": 0.24,
            "deterministic_reconstruction_not_tryon_ready": 0.35,
            "low_product_cutout_confidence": 0.28,
            "requires_product_or_generative_reference": 0.30,
            "boot_reference_too_small_for_shaft_preservation": 0.26,
            "source_crop_may_be_truncated": 0.24,
        }
        score = 1.0 - sum(penalties.get(flag, 0.05) for flag in set(flags))
        return round(max(0.0, min(1.0, score)), 3)

    def _free_extraction_flags(
        self,
        evidence: GarmentExtractionResult,
        reconstruction: GarmentReconstructionResult,
    ) -> list[str]:
        flags: list[str] = []
        metrics = self._alpha_metrics(reconstruction.image)

        if reconstruction.status == "completed" and "fast_symmetry_completion_applied" in reconstruction.notes:
            flags.append("deterministic_reconstruction_not_tryon_ready")

        if evidence.category == "top" and metrics["fill_ratio"] < 0.55:
            flags.append("low_product_cutout_confidence")

        if evidence.category in {"outerwear", "dress"} and reconstruction.status != "completed" or (
            evidence.category in {"outerwear", "dress"} and "fast_symmetry_completion_applied" in reconstruction.notes
        ):
            flags.append("requires_product_or_generative_reference")

        if evidence.category in {"boots", "shoes"} and (
            "boot_reference_too_small_for_shaft_preservation" in evidence.warnings
            or "source_crop_may_be_truncated" in evidence.warnings
        ):
            flags.append("requires_product_or_generative_reference")

        return flags

    def _is_tryon_ready(
        self,
        evidence: GarmentExtractionResult,
        reconstruction: GarmentReconstructionResult,
        quality_flags: list[str],
    ) -> bool:
        if DETERMINISTIC_REJECTION_FLAGS.intersection(quality_flags):
            return False
        if FREE_EXTRACTION_BLOCKING_FLAGS.intersection(quality_flags):
            return False
        if reconstruction.status not in {"completed", "not_required"}:
            return False
        if reconstruction.status == "completed" and "fast_symmetry_completion_applied" in reconstruction.notes:
            return False
        if evidence.category not in {"top", "bottom"} and reconstruction.status != "completed":
            return False
        return True

    def _blocking_reasons(
        self,
        tryon_ready: bool,
        reconstruction: GarmentReconstructionResult,
        quality_flags: list[str],
    ) -> list[str]:
        if tryon_ready:
            return []

        reasons = [
            BLOCKING_REASON_BY_FLAG[flag]
            for flag in sorted(set(quality_flags))
            if flag in BLOCKING_REASON_BY_FLAG
        ]
        reconstruction_reason = BLOCKING_REASON_BY_RECONSTRUCTION_STATUS.get(reconstruction.status)
        if reconstruction_reason is not None:
            reasons.append(reconstruction_reason)
        if not reasons:
            reasons.append("not_tryon_ready")
        return list(dict.fromkeys(reasons))

    def _recommended_actions(
        self,
        tryon_ready: bool,
        reconstruction: GarmentReconstructionResult,
        quality_flags: list[str],
    ) -> list[str]:
        if tryon_ready:
            return ["send_to_provider"]

        actions = [
            RECOMMENDED_ACTION_BY_FLAG[flag]
            for flag in sorted(set(quality_flags))
            if flag in RECOMMENDED_ACTION_BY_FLAG
        ]
        reconstruction_action = RECOMMENDED_ACTION_BY_RECONSTRUCTION_STATUS.get(reconstruction.status)
        if reconstruction_action is not None:
            actions.append(reconstruction_action)
        if not actions:
            actions.append("review_crop_quality_before_provider_tryon")
        return list(dict.fromkeys(actions))

    def _post_reconstruction_flags(
        self,
        evidence: GarmentExtractionResult,
        tryon_image: Image.Image,
        reconstruction_status: str,
    ) -> list[str]:
        if evidence.category not in UPPER_BODY_GROUPS and evidence.category != "dress":
            return []

        flags: list[str] = []
        evidence_alpha = np.asarray(evidence.image.getchannel("A"))
        tryon_alpha = np.asarray(tryon_image.getchannel("A"))
        if self._has_extended_worn_sleeves(evidence_alpha) or self._has_extended_worn_sleeves(tryon_alpha):
            flags.append("worn_pose_sleeves_extended")
        if reconstruction_status == "completed" and self._has_large_center_opening(tryon_alpha):
            flags.append("center_opening_still_visible")
        return flags

    def _generated_reconstruction_flags(
        self,
        tryon_image: Image.Image,
        reconstruction_status: str,
    ) -> list[str]:
        flags: list[str] = []
        tryon_alpha = np.asarray(tryon_image.getchannel("A"))
        if self._has_extended_worn_sleeves(tryon_alpha):
            flags.append("worn_pose_sleeves_extended")
        if reconstruction_status == "completed" and self._has_large_center_opening(tryon_alpha):
            flags.append("center_opening_still_visible")
        return flags

    def _has_extended_worn_sleeves(self, alpha: np.ndarray) -> bool:
        bounds = self._alpha_bounds(alpha)
        if bounds is None:
            return False

        roi = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right] > 8
        height, width = roi.shape
        if width < 48 or height < 64:
            return False

        row_widths = np.array([self._row_width(row) for row in roi], dtype=np.float32)
        upper = row_widths[int(height * 0.12) : int(height * 0.42)]
        torso = row_widths[int(height * 0.46) : int(height * 0.78)]
        upper_max = float(upper.max()) if len(upper) else 0.0
        torso_nonzero = torso[torso > 0]
        torso_width = float(np.median(torso_nonzero)) if len(torso_nonzero) else 0.0
        aspect = width / float(max(1, height))
        return aspect >= 0.86 and torso_width > 0 and upper_max > torso_width * 1.28

    def _has_large_center_opening(self, alpha: np.ndarray) -> bool:
        bounds = self._alpha_bounds(alpha)
        if bounds is None:
            return False

        roi = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right] > 8
        height, width = roi.shape
        if width < 40 or height < 60:
            return False

        torso = roi[int(height * 0.20) : int(height * 0.78)]
        center_width = max(4, int(width * 0.12))
        start = max(0, (width - center_width) // 2)
        end = min(width, start + center_width)
        center_density = float(torso[:, start:end].mean())
        side_density = max(float(torso[:, : start or 1].mean()), float(torso[:, end:].mean()))
        return side_density > 0.20 and center_density < side_density * 0.22

    def _row_width(self, row: np.ndarray) -> int:
        xs = np.where(row)[0]
        if len(xs) == 0:
            return 0
        return int(xs.max() - xs.min() + 1)

    def _alpha_metrics(self, image: Image.Image) -> dict[str, float | int]:
        alpha = np.asarray(image.convert("RGBA").getchannel("A"))
        mask = alpha > 8
        area = int(mask.sum())
        if area == 0:
            return {"fill_ratio": 0.0, "component_count": 0}

        ys, xs = np.where(mask)
        width = int(xs.max() - xs.min() + 1)
        height = int(ys.max() - ys.min() + 1)
        components, _ = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        return {
            "fill_ratio": area / float(max(1, width * height)),
            "component_count": int(components - 1),
        }

    def _left_right_area(self, alpha: np.ndarray, bounds: CropBounds) -> tuple[int, int]:
        roi = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right] > 8
        mid = roi.shape[1] // 2
        return int(roi[:, :mid].sum()), int(roi[:, mid:].sum())

    def _center_gap_ratio(self, alpha: np.ndarray, bounds: CropBounds) -> float:
        roi = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right] > 8
        width = roi.shape[1]
        center_width = max(3, int(width * 0.16))
        start = max(0, (width - center_width) // 2)
        end = min(width, start + center_width)
        center_density = float(roi[:, start:end].mean())
        side_density = max(float(roi[:, : start or 1].mean()), float(roi[:, end:].mean()))
        if side_density <= 0:
            return 1.0
        return center_density / side_density

    def _fill_ratio(self, alpha: np.ndarray, bounds: CropBounds) -> float:
        roi = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right] > 8
        return float(roi.mean()) if roi.size else 0.0

    def _alpha_bounds(self, alpha: np.ndarray) -> CropBounds | None:
        ys, xs = np.where(alpha > 8)
        if len(xs) == 0 or len(ys) == 0:
            return None
        return CropBounds(int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
