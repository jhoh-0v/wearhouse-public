from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image

from ai.inference.representative_cropper import CropBounds, DetectedRegion, RegionDetector, YoloFashionpediaDetector


GARMENT_GROUPS: dict[str, tuple[str, ...]] = {
    "outerwear": ("jacket", "coat", "blazer", "cardigan", "outerwear"),
    "top": ("top", "t-shirt", "sweatshirt", "shirt", "blouse", "sweater", "hoodie", "vest"),
    "bottom": ("bottom", "bottoms", "pants", "trousers", "jeans", "shorts", "skirt", "leggings"),
    "dress": ("dress", "jumpsuit", "romper"),
    "boots": ("boots", "boot", "bootie", "rain boot", "ankle boot", "tall boot"),
    "shoes": ("shoes", "shoe", "sneaker", "sandal", "heel", "loafer", "flat"),
    "bag": ("bag", "wallet", "backpack", "purse", "handbag"),
    "accessory": (
        "accessory",
        "accessories",
        "hat",
        "belt",
        "scarf",
        "tie",
        "glove",
        "glasses",
        "sunglasses",
        "watch",
        "necklace",
        "earring",
        "jewelry",
    ),
}

UPPER_BODY_GROUPS = {"outerwear", "top", "dress"}


@dataclass(frozen=True)
class GarmentExtractionResult:
    image: Image.Image
    mode: str
    category: str | None
    source_classes: list[str]
    bounds: CropBounds
    canvas_size: tuple[int, int]
    visible_ratio: float
    confidence: float
    warnings: list[str]


class RembgAlphaRefiner:
    def __init__(self, model_name: str = "u2net") -> None:
        self._model_name = model_name
        self._session = None

    def refine(self, image: Image.Image, alpha: np.ndarray, bounds: CropBounds) -> np.ndarray:
        if self._session is None:
            from rembg import new_session

            self._session = new_session(self._model_name)

        from rembg import remove

        roi = image.crop((bounds.left, bounds.top, bounds.right, bounds.bottom)).convert("RGB")
        matting_mask = remove(
            roi,
            session=self._session,
            only_mask=True,
            post_process_mask=True,
        ).convert("L")

        alpha_crop = alpha[bounds.top : bounds.bottom, bounds.left : bounds.right]
        matte = np.asarray(matting_mask, dtype=np.uint8)
        loose = cv2.dilate(alpha_crop, np.ones((17, 17), np.uint8), iterations=1)
        color_guard = self._garment_color_guard(roi, alpha_crop)
        constrained_matte = np.where((loose > 8) & color_guard, matte, 0).astype(np.uint8)
        blended = np.maximum((alpha_crop.astype(np.float32) * 0.82), (constrained_matte.astype(np.float32) * 0.72))
        blended = cv2.GaussianBlur(np.clip(blended, 0, 255).astype(np.uint8), (5, 5), 0)

        refined = np.zeros_like(alpha, dtype=np.uint8)
        refined[bounds.top : bounds.bottom, bounds.left : bounds.right] = blended
        return refined

    def _garment_color_guard(self, image: Image.Image, alpha_crop: np.ndarray) -> np.ndarray:
        seed = alpha_crop > 140
        if int(seed.sum()) < 64:
            return alpha_crop > 8

        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        seed_pixels = rgb[seed]
        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
        seed_lab = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
        seed_hsv = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
        lab_center = np.median(seed_lab, axis=0)
        hue_center = float(np.median(seed_hsv[:, 0]))
        saturation_center = float(np.median(seed_hsv[:, 1]))

        lab_distance = np.linalg.norm(lab - lab_center, axis=2)
        hue_delta = np.abs(hsv[:, :, 0] - hue_center)
        hue_delta = np.minimum(hue_delta, 180.0 - hue_delta)
        saturation_floor = max(14.0, saturation_center * 0.32)
        return (alpha_crop > 36) | ((lab_distance < 36.0) & (hue_delta < 18.0) & (hsv[:, :, 1] >= saturation_floor))


class VirtualTryOnGarmentExtractor:
    """Extracts a clean, centered garment PNG for virtual try-on inputs.

    This does not hallucinate hidden garment parts. It preserves visible garment pixels,
    merges likely same-garment regions, smooths the alpha matte, and normalizes the
    result onto a transparent canvas.
    """

    def __init__(
        self,
        detector: RegionDetector | None = None,
        canvas_size: int = 768,
        alpha_refiner: RembgAlphaRefiner | None = None,
    ) -> None:
        self._detector = detector or YoloFashionpediaDetector(image_size=640)
        self._canvas_size = canvas_size
        self._alpha_refiner = alpha_refiner or RembgAlphaRefiner()

    def extract(
        self,
        image: Image.Image,
        category_hint: str | None = None,
        mode: str = "fast",
    ) -> GarmentExtractionResult:
        normalized_mode = mode if mode in {"fast", "quality"} else "fast"
        width, height = image.size
        if width == 0 or height == 0:
            raise ValueError("Image is empty.")

        detections = [detection for detection in self._detector.detect(image) if detection.mask is not None]
        if not detections:
            raise ValueError("No garment segmentation was detected.")

        category = self._resolve_category(detections, category_hint, width, height)
        seeds = self._seed_detections(detections, category)
        if not seeds:
            raise ValueError("No matching garment segmentation was detected.")

        mask = self._merged_mask(image, seeds, category, detections)
        mask = self._clean_mask(mask, seeds)
        alpha = self._soft_alpha(mask)
        alpha = self._auto_refine_alpha(image, alpha, seeds, category)
        bounds = self._bounds_from_alpha(alpha, width, height)
        if normalized_mode == "quality":
            alpha = self._alpha_refiner.refine(image, alpha, bounds)
            alpha = self._clean_alpha_components(alpha, seeds)
        if category in UPPER_BODY_GROUPS:
            alpha = self._remove_skin_like_pixels(image, alpha)
            alpha = self._remove_stray_alpha_components(alpha)
            bounds = self._bounds_from_alpha(alpha, width, height)
        extracted = self._apply_alpha(image, alpha, bounds)
        normalized = self._normalize_canvas(extracted)

        visible_ratio = self._visible_ratio(normalized)
        warnings = self._quality_warnings(normalized, category, visible_ratio, bounds, (width, height))
        return GarmentExtractionResult(
            image=normalized,
            mode=normalized_mode,
            category=category,
            source_classes=sorted({detection.class_name or "unknown" for detection in seeds}),
            bounds=bounds,
            canvas_size=normalized.size,
            visible_ratio=visible_ratio,
            confidence=max(detection.confidence for detection in seeds),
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
            area = self._bounds_area(detection.bounds)
            priority = 1.35 if category in {"outerwear", "dress"} else 1.0
            scores[category] = scores.get(category, 0.0) + detection.confidence * area * priority

        if not scores:
            return None
        return max(scores, key=scores.get)

    def _seed_detections(self, detections: list[DetectedRegion], category: str | None) -> list[DetectedRegion]:
        if category is None:
            return [max(detections, key=lambda detection: detection.confidence * self._bounds_area(detection.bounds))]

        matches = [
            detection
            for detection in detections
            if self._category_for_class(detection.class_name) == category and detection.confidence >= 0.20
        ]
        if matches:
            primary = max(matches, key=lambda detection: detection.confidence * self._bounds_area(detection.bounds))
            compatible = [
                detection
                for detection in matches
                if detection is primary or self._is_compatible_seed_detection(primary, detection, category)
            ]
            return compatible or [primary]
        return [max(detections, key=lambda detection: detection.confidence * self._bounds_area(detection.bounds))]

    def _is_compatible_seed_detection(
        self,
        primary: DetectedRegion,
        detection: DetectedRegion,
        category: str | None,
    ) -> bool:
        primary_bounds = primary.bounds
        bounds = detection.bounds
        primary_width = primary_bounds.right - primary_bounds.left
        primary_height = primary_bounds.bottom - primary_bounds.top
        width = bounds.right - bounds.left
        height = bounds.bottom - bounds.top

        vertical_overlap = max(0, min(primary_bounds.bottom, bounds.bottom) - max(primary_bounds.top, bounds.top))
        overlap_ratio = vertical_overlap / float(max(1, min(primary_height, height)))
        horizontal_gap = max(primary_bounds.left - bounds.right, bounds.left - primary_bounds.right, 0)

        if category in UPPER_BODY_GROUPS:
            if width < max(10, int(primary_width * 0.10)) and height > int(primary_height * 0.35):
                return False
            if horizontal_gap > max(96, int(primary_width * 0.80)) and overlap_ratio < 0.30:
                return False
            return overlap_ratio >= 0.12 or horizontal_gap <= max(48, int(primary_width * 0.35))

        if category in {"bottom", "dress"}:
            return overlap_ratio >= 0.18 or horizontal_gap <= max(36, int(primary_width * 0.25))

        return overlap_ratio >= 0.12 or horizontal_gap <= 48

    def _merged_mask(
        self,
        image: Image.Image,
        seeds: list[DetectedRegion],
        category: str | None,
        detections: list[DetectedRegion],
    ) -> np.ndarray:
        seed_mask = np.zeros_like(seeds[0].mask, dtype=bool)
        for detection in seeds:
            seed_mask |= detection.mask.astype(bool)

        if category in {"outerwear", "dress"}:
            seed_mask |= self._same_color_expansion(image, seed_mask, seeds)

        return self._remove_occluder_masks(seed_mask, detections, category)

    def _remove_occluder_masks(
        self,
        mask: np.ndarray,
        detections: list[DetectedRegion],
        target_category: str | None,
    ) -> np.ndarray:
        if target_category is None:
            return mask

        cleaned = mask.copy()
        for detection in detections:
            detected_category = self._category_for_class(detection.class_name)
            if detected_category is None or detected_category == target_category or detection.mask is None:
                continue
            if detection.confidence < 0.35:
                continue
            if not self._should_subtract_occluder(target_category, detected_category):
                continue

            occluder_mask = detection.mask.astype(np.uint8)
            if detected_category in {"bag", "accessory", "shoes"}:
                occluder_mask = cv2.dilate(occluder_mask, np.ones((19, 19), np.uint8), iterations=1)
            elif detected_category in {"top", "bottom"}:
                occluder_mask = cv2.dilate(occluder_mask, np.ones((9, 9), np.uint8), iterations=1)

            overlap = occluder_mask.astype(bool) & cleaned
            if int(overlap.sum()) == 0:
                continue
            cleaned &= ~overlap

        return cleaned if cleaned.any() else mask

    def _should_subtract_occluder(self, target_category: str, detected_category: str) -> bool:
        if target_category == "outerwear":
            return detected_category in {"top", "bottom", "bag", "accessory", "shoes"}
        if target_category == "top":
            return detected_category in {"bottom", "bag", "accessory", "shoes"}
        if target_category == "bottom":
            return detected_category in {"top", "outerwear", "bag", "accessory", "shoes"}
        if target_category == "dress":
            return detected_category in {"outerwear", "bag", "accessory", "shoes"}
        return detected_category in {"bag", "accessory", "shoes"}

    def _same_color_expansion(self, image: Image.Image, seed_mask: np.ndarray, seeds: list[DetectedRegion]) -> np.ndarray:
        seed_pixels = np.asarray(image.convert("RGB"), dtype=np.uint8)[seed_mask]
        if len(seed_pixels) < 64:
            return np.zeros_like(seed_mask, dtype=bool)

        height, width = seed_mask.shape
        union_bounds = self._union_bounds([detection.bounds for detection in seeds], width, height)
        garment_width = union_bounds.right - union_bounds.left
        garment_height = union_bounds.bottom - union_bounds.top
        search = CropBounds(
            left=max(union_bounds.left - int(garment_width * 0.85), 0),
            top=max(union_bounds.top - int(garment_height * 0.16), 0),
            right=min(union_bounds.right + int(garment_width * 0.85), width),
            bottom=min(union_bounds.bottom + int(garment_height * 0.18), height),
        )

        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
        seed_lab = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
        seed_hsv = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)

        lab_center = np.median(seed_lab, axis=0)
        hue_center = float(np.median(seed_hsv[:, 0]))
        saturation_center = float(np.median(seed_hsv[:, 1]))

        lab_distance = np.linalg.norm(lab - lab_center, axis=2)
        hue_delta = np.abs(hsv[:, :, 0] - hue_center)
        hue_delta = np.minimum(hue_delta, 180.0 - hue_delta)

        roi = np.zeros((height, width), dtype=bool)
        roi[search.top : search.bottom, search.left : search.right] = True
        saturation_floor = max(16.0, saturation_center * 0.38)
        dark_garment = float(np.median(seed_hsv[:, 2])) < 92.0
        if dark_garment:
            candidate = (lab_distance < 28.0) & (hsv[:, :, 2] < 126.0) & roi
        else:
            candidate = (lab_distance < 31.0) & (hue_delta < 15.0) & (hsv[:, :, 1] >= saturation_floor) & roi

        return self._keep_components_near_seed(candidate, seed_mask)

    def _keep_components_near_seed(self, candidate: np.ndarray, seed_mask: np.ndarray) -> np.ndarray:
        components, labels = cv2.connectedComponents(candidate.astype(np.uint8), connectivity=8)
        seed_dilated = cv2.dilate(seed_mask.astype(np.uint8), np.ones((17, 17), np.uint8), iterations=2).astype(bool)
        kept = np.zeros_like(candidate, dtype=bool)

        for label in range(1, components):
            component = labels == label
            if int(component.sum()) < 160:
                continue
            touches_seed = np.any(component & seed_mask)
            if not touches_seed and not self._is_plausible_auxiliary_component(component, seed_mask):
                continue
            if np.any(component & seed_dilated) or self._component_has_torso_overlap(component, seed_mask):
                kept |= component

        return kept

    def _component_has_torso_overlap(self, component: np.ndarray, seed_mask: np.ndarray) -> bool:
        component_bounds = self._mask_bounds(component)
        seed_bounds = self._mask_bounds(seed_mask)
        if component_bounds is None or seed_bounds is None:
            return False

        horizontal_gap = max(seed_bounds.left - component_bounds.right, component_bounds.left - seed_bounds.right, 0)
        vertical_overlap = min(component_bounds.bottom, seed_bounds.bottom) - max(component_bounds.top, seed_bounds.top)
        return horizontal_gap < max(96, int((seed_bounds.right - seed_bounds.left) * 0.40)) and vertical_overlap > 0

    def _clean_mask(self, mask: np.ndarray, seeds: list[DetectedRegion]) -> np.ndarray:
        seed_mask = np.zeros_like(mask, dtype=bool)
        for detection in seeds:
            seed_mask |= detection.mask.astype(bool)

        binary = mask.astype(np.uint8)
        binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8), iterations=1)
        binary = cv2.morphologyEx(binary, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8), iterations=1)

        components, labels = cv2.connectedComponents(binary, connectivity=8)
        seed_area = max(1, int(seed_mask.sum()))
        min_area = max(320, int(seed_area * 0.018))
        kept = np.zeros_like(mask, dtype=bool)
        for label in range(1, components):
            component = labels == label
            area = int(component.sum())
            if np.any(component & seed_mask) or (
                area >= min_area and self._is_plausible_auxiliary_component(component, seed_mask)
            ):
                kept |= component

        return kept if kept.any() else seed_mask

    def _soft_alpha(self, mask: np.ndarray) -> np.ndarray:
        alpha = mask.astype(np.uint8) * 255
        alpha = cv2.dilate(alpha, np.ones((3, 3), np.uint8), iterations=1)
        alpha = cv2.GaussianBlur(alpha, (5, 5), 0)
        return alpha

    def _auto_refine_alpha(
        self,
        image: Image.Image,
        alpha: np.ndarray,
        seeds: list[DetectedRegion],
        category: str | None,
    ) -> np.ndarray:
        """Automatically clean the YOLO mask edge without requiring brush edits."""

        visible = alpha > 8
        if int(visible.sum()) < 128:
            return alpha

        bounds = self._mask_bounds(visible)
        if bounds is None:
            return alpha

        padded = self._pad_bounds(bounds, image.width, image.height, pad_ratio=0.10)
        roi_alpha = alpha[padded.top : padded.bottom, padded.left : padded.right]
        roi_visible = roi_alpha > 8
        if int(roi_visible.sum()) < 128:
            return alpha

        roi_image = np.asarray(image.crop((padded.left, padded.top, padded.right, padded.bottom)).convert("RGB"))
        refined = self._grabcut_refine_roi(roi_image, roi_visible)
        refined = self._constrain_refined_mask(refined, roi_visible, category)
        refined = self._remove_small_roi_components(refined, roi_visible)

        roi_result = np.zeros_like(roi_alpha, dtype=np.uint8)
        roi_result[refined] = 255
        roi_result = cv2.morphologyEx(roi_result, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8), iterations=1)
        roi_result = cv2.GaussianBlur(roi_result, (5, 5), 0)

        result = np.zeros_like(alpha, dtype=np.uint8)
        result[padded.top : padded.bottom, padded.left : padded.right] = roi_result
        seed_mask = self._seed_mask_like(alpha, seeds)
        return self._preserve_seed_core(result, alpha, seed_mask)

    def _grabcut_refine_roi(self, roi_image: np.ndarray, visible: np.ndarray) -> np.ndarray:
        grabcut_mask = np.full(visible.shape, cv2.GC_BGD, dtype=np.uint8)
        dilated = cv2.dilate(visible.astype(np.uint8), np.ones((9, 9), np.uint8), iterations=1).astype(bool)
        eroded = cv2.erode(visible.astype(np.uint8), np.ones((7, 7), np.uint8), iterations=1).astype(bool)

        grabcut_mask[dilated] = cv2.GC_PR_FGD
        grabcut_mask[eroded] = cv2.GC_FGD
        grabcut_mask[~dilated] = cv2.GC_BGD

        rect = (1, 1, max(1, roi_image.shape[1] - 2), max(1, roi_image.shape[0] - 2))
        bg_model = np.zeros((1, 65), dtype=np.float64)
        fg_model = np.zeros((1, 65), dtype=np.float64)
        try:
            cv2.grabCut(roi_image, grabcut_mask, rect, bg_model, fg_model, 2, cv2.GC_INIT_WITH_MASK)
        except cv2.error:
            return visible

        return (grabcut_mask == cv2.GC_FGD) | (grabcut_mask == cv2.GC_PR_FGD)

    def _constrain_refined_mask(self, refined: np.ndarray, original: np.ndarray, category: str | None) -> np.ndarray:
        if category in {"outerwear", "dress"}:
            allowed = cv2.dilate(original.astype(np.uint8), np.ones((13, 13), np.uint8), iterations=1).astype(bool)
        else:
            allowed = cv2.dilate(original.astype(np.uint8), np.ones((7, 7), np.uint8), iterations=1).astype(bool)

        # Keep original high-confidence pixels unless GrabCut strongly trims their edge neighborhood.
        core = cv2.erode(original.astype(np.uint8), np.ones((5, 5), np.uint8), iterations=1).astype(bool)
        return (refined & allowed) | core

    def _remove_small_roi_components(self, mask: np.ndarray, original: np.ndarray) -> np.ndarray:
        components, labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        if components <= 2:
            return mask

        original_components, original_labels = cv2.connectedComponents(original.astype(np.uint8), connectivity=8)
        original_seed = original_labels > 0
        total_area = max(1, int(mask.sum()))
        kept = np.zeros_like(mask, dtype=bool)
        for label in range(1, components):
            component = labels == label
            area = int(component.sum())
            if area >= max(220, int(total_area * 0.025)) or np.any(component & original_seed):
                kept |= component
        return kept if kept.any() else original

    def _seed_mask_like(self, alpha: np.ndarray, seeds: list[DetectedRegion]) -> np.ndarray:
        seed_mask = np.zeros_like(alpha, dtype=bool)
        for detection in seeds:
            if detection.mask is not None and detection.mask.shape == alpha.shape:
                seed_mask |= detection.mask.astype(bool)
        return seed_mask

    def _preserve_seed_core(self, refined: np.ndarray, original_alpha: np.ndarray, seed_mask: np.ndarray) -> np.ndarray:
        if int(seed_mask.sum()) == 0:
            return refined

        core = cv2.erode(seed_mask.astype(np.uint8), np.ones((5, 5), np.uint8), iterations=1).astype(bool)
        preserved = refined.copy()
        preserved[core] = np.maximum(preserved[core], original_alpha[core])
        return preserved.astype(np.uint8)

    def _clean_alpha_components(self, alpha: np.ndarray, seeds: list[DetectedRegion]) -> np.ndarray:
        seed_mask = np.zeros_like(alpha, dtype=bool)
        for detection in seeds:
            seed_mask |= detection.mask.astype(bool)

        binary = alpha > 8
        components, labels = cv2.connectedComponents(binary.astype(np.uint8), connectivity=8)
        seed_area = max(1, int(seed_mask.sum()))
        min_area = max(320, int(seed_area * 0.018))
        kept = np.zeros_like(binary, dtype=bool)
        for label in range(1, components):
            component = labels == label
            area = int(component.sum())
            if np.any(component & seed_mask) or (
                area >= min_area and self._is_plausible_auxiliary_component(component, seed_mask)
            ):
                kept |= component

        return np.where(kept, alpha, 0).astype(np.uint8)

    def _is_plausible_auxiliary_component(self, component: np.ndarray, seed_mask: np.ndarray) -> bool:
        component_bounds = self._mask_bounds(component)
        seed_bounds = self._mask_bounds(seed_mask)
        if component_bounds is None or seed_bounds is None:
            return False

        seed_width = seed_bounds.right - seed_bounds.left
        seed_height = seed_bounds.bottom - seed_bounds.top
        width = component_bounds.right - component_bounds.left
        height = component_bounds.bottom - component_bounds.top
        if width < max(8, int(seed_width * 0.07)) and height > int(seed_height * 0.22):
            return False

        horizontal_gap = max(seed_bounds.left - component_bounds.right, component_bounds.left - seed_bounds.right, 0)
        vertical_overlap = min(component_bounds.bottom, seed_bounds.bottom) - max(component_bounds.top, seed_bounds.top)
        if vertical_overlap <= 0:
            return False

        vertical_overlap_ratio = vertical_overlap / float(max(1, min(seed_height, height)))
        return horizontal_gap <= max(52, int(seed_width * 0.28)) and vertical_overlap_ratio >= 0.18

    def _remove_skin_like_pixels(self, image: Image.Image, alpha: np.ndarray) -> np.ndarray:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
        hue = hsv[:, :, 0]
        saturation = hsv[:, :, 1]
        value = hsv[:, :, 2]
        skin_like = (hue <= 24) & (saturation >= 45) & (saturation <= 165) & (value >= 70) & (value <= 235)
        visible = alpha > 8
        if int(visible.sum()) == 0:
            return alpha

        skin_area_ratio = float((skin_like & visible).sum() / max(1, visible.sum()))
        if skin_area_ratio > 0.12:
            return alpha

        cleaned = np.where(skin_like & visible, 0, alpha).astype(np.uint8)
        return cv2.GaussianBlur(cleaned, (3, 3), 0)

    def _remove_stray_alpha_components(self, alpha: np.ndarray) -> np.ndarray:
        mask = alpha > 8
        component_count, labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        if component_count <= 2:
            return alpha

        areas = {label: int((labels == label).sum()) for label in range(1, component_count)}
        largest_label = max(areas, key=areas.get)
        largest_area = areas[largest_label]
        largest_bounds = self._mask_bounds(labels == largest_label)
        if largest_bounds is None:
            return alpha

        largest_width = largest_bounds.right - largest_bounds.left
        largest_height = largest_bounds.bottom - largest_bounds.top
        kept = labels == largest_label
        for label, area in areas.items():
            if label == largest_label:
                continue

            component = labels == label
            bounds = self._mask_bounds(component)
            if bounds is None:
                continue

            width = bounds.right - bounds.left
            height = bounds.bottom - bounds.top
            skinny_stray = width < max(12, int(largest_width * 0.07)) and height > int(largest_height * 0.16)
            substantial_panel = area >= max(600, int(largest_area * 0.075)) and width >= max(18, int(largest_width * 0.11))
            if substantial_panel and not skinny_stray:
                kept |= component

        return np.where(kept, alpha, 0).astype(np.uint8)

    def _bounds_from_alpha(self, alpha: np.ndarray, width: int, height: int) -> CropBounds:
        ys, xs = np.where(alpha > 8)
        if len(xs) == 0 or len(ys) == 0:
            return CropBounds(0, 0, width, height)

        raw = CropBounds(int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        return self._pad_bounds(raw, width, height)

    def _apply_alpha(self, image: Image.Image, alpha: np.ndarray, bounds: CropBounds) -> Image.Image:
        rgba = image.convert("RGBA")
        alpha_image = Image.fromarray(alpha.astype(np.uint8), mode="L")
        transparent = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
        transparent.paste(rgba, mask=alpha_image)
        return transparent.crop((bounds.left, bounds.top, bounds.right, bounds.bottom))

    def _normalize_canvas(self, image: Image.Image) -> Image.Image:
        target = self._canvas_size
        canvas = Image.new("RGBA", (target, target), (0, 0, 0, 0))
        working = image.copy()
        working.thumbnail((int(target * 0.88), int(target * 0.88)), Image.Resampling.LANCZOS)
        x = (target - working.width) // 2
        y = (target - working.height) // 2
        canvas.alpha_composite(working, (x, y))
        return canvas

    def _quality_warnings(
        self,
        image: Image.Image,
        category: str | None,
        visible_ratio: float,
        source_bounds: CropBounds,
        source_size: tuple[int, int],
    ) -> list[str]:
        warnings: list[str] = []
        if visible_ratio < 0.05:
            warnings.append("very_low_visible_area")
        if visible_ratio > 0.72:
            warnings.append("mask_may_include_background")
        bounds = self._mask_bounds(np.asarray(image.getchannel("A")) > 8)
        if bounds is not None:
            width = bounds.right - bounds.left
            height = bounds.bottom - bounds.top
            if category in UPPER_BODY_GROUPS and width < height * 0.35:
                warnings.append("garment_may_be_partial")
            source_width = source_bounds.right - source_bounds.left
            source_height = source_bounds.bottom - source_bounds.top
            source_image_width, source_image_height = source_size
            if category == "boots" and (
                height < image.height * 0.24
                or height < width * 0.45
                or source_height < source_image_height * 0.16
                or source_height < source_width * 0.45
            ):
                warnings.append("boot_reference_too_small_for_shaft_preservation")
        if self._touches_source_edge(source_bounds, source_size):
            warnings.append("source_crop_may_be_truncated")
        return warnings

    def _touches_source_edge(self, bounds: CropBounds, source_size: tuple[int, int]) -> bool:
        width, height = source_size
        margin_x = max(2, int(width * 0.015))
        margin_y = max(2, int(height * 0.015))
        return (
            bounds.left <= margin_x
            or bounds.top <= margin_y
            or bounds.right >= width - margin_x
            or bounds.bottom >= height - margin_y
        )

    def _visible_ratio(self, image: Image.Image) -> float:
        alpha = np.asarray(image.getchannel("A"))
        return float((alpha > 8).sum() / alpha.size)

    def _category_for_class(self, class_name: str | None) -> str | None:
        if class_name is None:
            return None
        normalized = class_name.lower().replace("_", " ").replace("-", " ")
        for category, terms in GARMENT_GROUPS.items():
            if any(term in normalized for term in terms):
                return category
        return None

    def _bounds_area(self, bounds: CropBounds) -> int:
        return max(1, (bounds.right - bounds.left) * (bounds.bottom - bounds.top))

    def _union_bounds(self, bounds_list: list[CropBounds], width: int, height: int) -> CropBounds:
        return self._pad_bounds(
            CropBounds(
                left=max(min(bounds.left for bounds in bounds_list), 0),
                top=max(min(bounds.top for bounds in bounds_list), 0),
                right=min(max(bounds.right for bounds in bounds_list), width),
                bottom=min(max(bounds.bottom for bounds in bounds_list), height),
            ),
            width,
            height,
            pad_ratio=0.04,
        )

    def _pad_bounds(self, bounds: CropBounds, width: int, height: int, pad_ratio: float = 0.08) -> CropBounds:
        crop_width = bounds.right - bounds.left
        crop_height = bounds.bottom - bounds.top
        pad_x = max(int(crop_width * pad_ratio), 8)
        pad_y = max(int(crop_height * pad_ratio), 8)
        return CropBounds(
            left=max(bounds.left - pad_x, 0),
            top=max(bounds.top - pad_y, 0),
            right=min(bounds.right + pad_x, width),
            bottom=min(bounds.bottom + pad_y, height),
        )

    def _mask_bounds(self, mask: np.ndarray) -> CropBounds | None:
        ys, xs = np.where(mask)
        if len(xs) == 0 or len(ys) == 0:
            return None
        return CropBounds(int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
