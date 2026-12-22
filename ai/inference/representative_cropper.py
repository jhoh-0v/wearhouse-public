from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np
from PIL import Image


@dataclass(frozen=True)
class CropBounds:
    left: int
    top: int
    right: int
    bottom: int


@dataclass(frozen=True)
class DetectedRegion:
    bounds: CropBounds
    confidence: float
    class_name: str | None = None
    mask: np.ndarray | None = None


class RegionDetector(Protocol):
    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        ...


DEFAULT_YOLO_CONFIDENCE_THRESHOLD = 0.01


class YoloFashionpediaDetector:
    repo_id = "Samuel77/YOLOv8s-seg-fashionpedia"
    weights_filename = "weights/fp13_from_df2/best.pt"

    def __init__(
        self,
        confidence_threshold: float = DEFAULT_YOLO_CONFIDENCE_THRESHOLD,
        image_size: int = 640,
        model_path: str | Path | None = None,
    ) -> None:
        self._confidence_threshold = self._configured_confidence_threshold(confidence_threshold)
        self._image_size = image_size
        self._model_path = self._configured_model_path(model_path)
        self._model = None

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        model = self._load_model()
        rgb = np.asarray(image.convert("RGB"))
        predict_kwargs = {
            "source": rgb,
            "conf": self._confidence_threshold,
            "imgsz": self._image_size,
            "verbose": False,
        }
        device = self._selected_device()
        if device is not None:
            predict_kwargs["device"] = device
        results = model.predict(**predict_kwargs)

        if not results:
            return []

        result = results[0]
        boxes = getattr(result, "boxes", None)
        if boxes is None or boxes.xyxy is None:
            return []

        xyxy = boxes.xyxy.cpu().numpy()
        confidences = boxes.conf.cpu().numpy() if boxes.conf is not None else np.ones(len(xyxy), dtype=np.float32)
        class_ids = boxes.cls.cpu().numpy().astype(int) if boxes.cls is not None else np.full(len(xyxy), -1, dtype=int)
        names = getattr(result, "names", {}) or {}
        masks = self._masks(result, image.size)

        detections: list[DetectedRegion] = []
        width, height = image.size
        for index, (box, confidence, class_id) in enumerate(zip(xyxy, confidences, class_ids)):
            left, top, right, bottom = [int(round(value)) for value in box.tolist()]
            bounds = CropBounds(
                left=max(left, 0),
                top=max(top, 0),
                right=min(right, width),
                bottom=min(bottom, height),
            )
            if bounds.right <= bounds.left or bounds.bottom <= bounds.top:
                continue

            class_name = names.get(int(class_id)) if isinstance(names, dict) else None
            detections.append(
                DetectedRegion(
                    bounds=bounds,
                    confidence=float(confidence),
                    class_name=class_name,
                    mask=masks[index] if index < len(masks) else None,
                )
            )

        return detections

    def _masks(self, result, image_size: tuple[int, int]) -> list[np.ndarray]:
        result_masks = getattr(result, "masks", None)
        if result_masks is None or result_masks.data is None:
            return []

        width, height = image_size
        raw_masks = result_masks.data.cpu().numpy()
        masks: list[np.ndarray] = []
        for raw_mask in raw_masks:
            if raw_mask.shape != (height, width):
                raw_mask = cv2.resize(raw_mask, (width, height), interpolation=cv2.INTER_LINEAR)
            masks.append(raw_mask > 0.5)
        return masks

    def _load_model(self):
        if self._model is not None:
            return self._model

        try:
            from ultralytics import YOLO
        except ImportError as exception:
            raise RuntimeError(
                "YOLO Fashionpedia cropper requires ultralytics. "
                "Install ai/requirements.txt before running the worker."
            ) from exception

        if self._model_path is not None:
            self._model = YOLO(str(self._model_path))
            return self._model

        try:
            from huggingface_hub import hf_hub_download
        except ImportError as exception:
            raise RuntimeError(
                "Default YOLO Fashionpedia cropper requires huggingface-hub. "
                "Install ai/requirements.txt before running the worker or provide WEARHOUSE_YOLO_MODEL_PATH."
            ) from exception

        try:
            model_path = hf_hub_download(repo_id=self.repo_id, filename=self.weights_filename, local_files_only=True)
        except Exception:
            model_path = hf_hub_download(repo_id=self.repo_id, filename=self.weights_filename)
        self._model = YOLO(model_path)
        return self._model

    def _configured_model_path(self, model_path: str | Path | None) -> Path | None:
        if model_path is not None:
            return Path(model_path)
        configured = os.getenv("WEARHOUSE_YOLO_MODEL_PATH", "").strip()
        if not configured:
            return None
        return Path(configured)

    def _selected_device(self) -> str | None:
        requested = os.getenv("WEARHOUSE_AI_DEVICE", "auto").strip().lower()
        if requested == "cpu":
            return "cpu"
        if requested in {"cuda", "gpu"}:
            return "0"
        return None

    def _configured_confidence_threshold(self, fallback: float) -> float:
        configured = os.getenv("WEARHOUSE_YOLO_CONFIDENCE_THRESHOLD", "").strip()
        if not configured:
            return float(fallback)
        try:
            value = float(configured)
        except ValueError:
            return float(fallback)
        return max(0.01, min(0.95, value))


class ClassicalRepresentativeCropper:
    """Finds a single dominant garment-like foreground region.

    This is a classical-vision fallback cropper for the representative-item flow.
    """

    def crop(self, image: Image.Image, category_hint: str | None = None) -> tuple[Image.Image, CropBounds]:
        rgb = np.array(image.convert("RGB"))
        height, width = rgb.shape[:2]

        if width == 0 or height == 0:
            raise ValueError("Image is empty.")

        mask = self._foreground_mask(rgb)
        bounds = self._largest_bounds(mask, width, height, category_hint)
        cropped = image.crop((bounds.left, bounds.top, bounds.right, bounds.bottom))
        return cropped, bounds

    def _foreground_mask(self, rgb: np.ndarray) -> np.ndarray:
        border_pixels = np.concatenate(
            [
                rgb[0, :, :],
                rgb[-1, :, :],
                rgb[:, 0, :],
                rgb[:, -1, :],
            ],
            axis=0,
        )
        background = np.median(border_pixels, axis=0)
        delta = np.linalg.norm(rgb.astype(np.float32) - background.astype(np.float32), axis=2)
        mask = (delta > 28).astype(np.uint8) * 255

        kernel = np.ones((5, 5), np.uint8)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
        return mask

    def _largest_bounds(
        self,
        mask: np.ndarray,
        width: int,
        height: int,
        category_hint: str | None,
    ) -> CropBounds:
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        focus = self._focus_region(width, height, category_hint)

        if not contours:
            return focus

        contour = max(contours, key=lambda current: self._contour_score(current, focus, width, height))
        x, y, w, h = cv2.boundingRect(contour)

        if w * h < width * height * 0.03:
            return focus

        pad_x = max(int(w * 0.08), 8)
        pad_y = max(int(h * 0.08), 8)

        left = max(x - pad_x, 0)
        top = max(y - pad_y, 0)
        right = min(x + w + pad_x, width)
        bottom = min(y + h + pad_y, height)

        candidate = CropBounds(left, top, right, bottom)
        if self._coverage_ratio(candidate, width, height) > 0.92:
            return focus

        return candidate

    def _focus_region(self, width: int, height: int, category_hint: str | None) -> CropBounds:
        ratios = {
            "top": (0.16, 0.04, 0.84, 0.58),
            "bottom": (0.18, 0.40, 0.82, 0.96),
            "outerwear": (0.12, 0.04, 0.88, 0.82),
            "dress": (0.14, 0.06, 0.86, 0.94),
            "shoes": (0.20, 0.72, 0.80, 0.98),
            "bag": (0.06, 0.20, 0.62, 0.78),
            "accessory": (0.20, 0.00, 0.80, 0.34),
            None: (0.12, 0.08, 0.88, 0.90),
        }
        left_ratio, top_ratio, right_ratio, bottom_ratio = ratios.get(category_hint, ratios[None])
        return CropBounds(
            max(int(width * left_ratio), 0),
            max(int(height * top_ratio), 0),
            min(int(width * right_ratio), width),
            min(int(height * bottom_ratio), height),
        )

    def _contour_score(self, contour: np.ndarray, focus: CropBounds, width: int, height: int) -> float:
        x, y, w, h = cv2.boundingRect(contour)
        area_ratio = (w * h) / float(width * height)
        candidate = CropBounds(x, y, x + w, y + h)
        overlap = self._intersection_area(candidate, focus)
        overlap_ratio = overlap / float(max(1, w * h))

        center_x = x + (w / 2.0)
        center_y = y + (h / 2.0)
        focus_center_x = (focus.left + focus.right) / 2.0
        focus_center_y = (focus.top + focus.bottom) / 2.0
        distance = abs(center_x - focus_center_x) / max(1.0, width) + abs(center_y - focus_center_y) / max(1.0, height)

        return (area_ratio * 3.0) + (overlap_ratio * 2.0) - distance

    def _coverage_ratio(self, bounds: CropBounds, width: int, height: int) -> float:
        return ((bounds.right - bounds.left) * (bounds.bottom - bounds.top)) / float(width * height)

    def _intersection_area(self, first: CropBounds, second: CropBounds) -> int:
        left = max(first.left, second.left)
        top = max(first.top, second.top)
        right = min(first.right, second.right)
        bottom = min(first.bottom, second.bottom)
        if right <= left or bottom <= top:
            return 0
        return (right - left) * (bottom - top)


class RepresentativeCropper:
    """Uses Fashionpedia YOLO segmentation to find the representative garment."""

    def __init__(
        self,
        detector: RegionDetector | None = None,
        fallback_cropper: ClassicalRepresentativeCropper | None = None,
    ) -> None:
        self._detector = detector or YoloFashionpediaDetector()
        self._fallback_cropper = fallback_cropper or ClassicalRepresentativeCropper()

    def crop(self, image: Image.Image, category_hint: str | None = None) -> tuple[Image.Image, CropBounds]:
        width, height = image.size
        if width == 0 or height == 0:
            raise ValueError("Image is empty.")

        detections = self._detector.detect(image)
        if not detections:
            return self._fallback_cropper.crop(image, category_hint=category_hint)

        if category_hint is not None and not self._has_matching_category_hint(detections, category_hint):
            return self._fallback_cropper.crop(image, category_hint=category_hint)

        focus = self._fallback_cropper._focus_region(width, height, category_hint)
        detection = max(detections, key=lambda current: self._detection_score(current, focus, width, height, category_hint))
        mask = self._representative_mask(image, detection)
        bounds = self._bounds_from_mask(mask, width, height) if mask is not None else self._padded_bounds(detection.bounds, width, height)
        cropped = self._masked_crop(image, mask, bounds)
        return cropped, bounds

    def _detection_score(
        self,
        detection: DetectedRegion,
        focus: CropBounds,
        width: int,
        height: int,
        category_hint: str | None,
    ) -> float:
        bounds = detection.bounds
        area = max(1, (bounds.right - bounds.left) * (bounds.bottom - bounds.top))
        area_ratio = area / float(width * height)
        overlap_ratio = self._fallback_cropper._intersection_area(bounds, focus) / float(area)
        hint_bonus = 0.35 if self._matches_category_hint(detection.class_name, category_hint) else 0.0
        return (detection.confidence * 3.0) + (overlap_ratio * 2.0) + area_ratio + hint_bonus

    def _has_matching_category_hint(self, detections: list[DetectedRegion], category_hint: str) -> bool:
        return any(self._matches_category_hint(detection.class_name, category_hint) for detection in detections)

    def _padded_bounds(self, bounds: CropBounds, width: int, height: int) -> CropBounds:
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

    def _bounds_from_mask(self, mask: np.ndarray, width: int, height: int) -> CropBounds:
        ys, xs = np.where(mask > 8)
        if len(xs) == 0 or len(ys) == 0:
            return CropBounds(0, 0, width, height)

        raw_bounds = CropBounds(
            left=int(xs.min()),
            top=int(ys.min()),
            right=int(xs.max()) + 1,
            bottom=int(ys.max()) + 1,
        )
        return self._padded_bounds(raw_bounds, width, height)

    def _matches_category_hint(self, class_name: str | None, category_hint: str | None) -> bool:
        if class_name is None or category_hint is None:
            return False

        normalized = class_name.lower().replace("_", " ").replace("-", " ")
        hint_terms = {
            "top": ["shirt", "blouse", "top", "tee", "sweater", "hoodie", "vest"],
            "bottom": ["pants", "trousers", "shorts", "skirt", "jeans", "leggings"],
            "outerwear": ["jacket", "coat", "blazer", "cardigan", "outerwear"],
            "dress": ["dress", "jumpsuit", "romper"],
            "boots": ["boot", "bootie", "rain boot", "ankle boot", "tall boot"],
            "shoes": ["shoe", "boot", "sneaker", "sandal", "heel"],
            "bag": ["bag", "backpack", "purse", "handbag"],
            "accessory": ["hat", "belt", "scarf", "tie", "glove", "glasses", "watch", "jewelry", "necklace"],
        }
        return any(term in normalized for term in hint_terms.get(category_hint, []))

    def _representative_mask(self, image: Image.Image, detection: DetectedRegion) -> np.ndarray | None:
        if detection.mask is None:
            return None

        mask = detection.mask.astype(bool)
        if self._is_outerwear_class(detection.class_name):
            mask = self._expand_outerwear_mask_by_color(image, detection, mask)

        mask = self._filter_mask_components(mask, detection.mask.astype(bool))
        return self._smooth_alpha(mask)

    def _is_outerwear_class(self, class_name: str | None) -> bool:
        if class_name is None:
            return False

        normalized = class_name.lower().replace("_", " ").replace("-", " ")
        return any(term in normalized for term in ["jacket", "coat", "blazer", "cardigan", "outerwear"])

    def _expand_outerwear_mask_by_color(
        self,
        image: Image.Image,
        detection: DetectedRegion,
        seed_mask: np.ndarray,
    ) -> np.ndarray:
        height, width = seed_mask.shape
        seed_pixels = np.asarray(image.convert("RGB"), dtype=np.uint8)[seed_mask]
        if len(seed_pixels) < 64:
            return seed_mask

        bounds = detection.bounds
        garment_width = bounds.right - bounds.left
        garment_height = bounds.bottom - bounds.top
        search = CropBounds(
            left=max(bounds.left - int(garment_width * 1.45), 0),
            top=max(bounds.top - int(garment_height * 0.20), 0),
            right=min(bounds.right + int(garment_width * 0.45), width),
            bottom=min(bounds.bottom + int(garment_height * 0.12), height),
        )

        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        seed_lab = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
        center = np.median(seed_lab, axis=0)
        distance = np.linalg.norm(lab - center, axis=2)

        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
        seed_hsv = cv2.cvtColor(seed_pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
        seed_hue = float(np.median(seed_hsv[:, 0]))
        seed_saturation = float(np.median(seed_hsv[:, 1]))
        hue_delta = np.abs(hsv[:, :, 0] - seed_hue)
        hue_delta = np.minimum(hue_delta, 180.0 - hue_delta)
        saturation_floor = max(18.0, seed_saturation * 0.45)

        roi = np.zeros((height, width), dtype=bool)
        roi[search.top : search.bottom, search.left : search.right] = True
        color_mask = (distance < 30.0) & (hue_delta < 14.0) & (hsv[:, :, 1] >= saturation_floor) & roi

        kernel = np.ones((9, 9), np.uint8)
        connected_seed = cv2.dilate(seed_mask.astype(np.uint8), kernel, iterations=2).astype(bool)
        candidate = (seed_mask | color_mask).astype(np.uint8)
        components, labels = cv2.connectedComponents(candidate, connectivity=8)

        expanded = seed_mask.copy()
        for label in range(1, components):
            component = labels == label
            area = int(component.sum())
            if area < 80:
                continue
            if np.any(component & connected_seed) or self._component_is_near_seed(component, seed_mask):
                expanded |= component

        return expanded

    def _filter_mask_components(self, mask: np.ndarray, seed_mask: np.ndarray) -> np.ndarray:
        components, labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        seed_area = max(1, int(seed_mask.sum()))
        min_area = max(256, int(seed_area * 0.025))
        filtered = np.zeros_like(mask, dtype=bool)

        for label in range(1, components):
            component = labels == label
            area = int(component.sum())
            if np.any(component & seed_mask) or area >= min_area:
                filtered |= component

        return filtered if filtered.any() else seed_mask

    def _component_is_near_seed(self, component: np.ndarray, seed_mask: np.ndarray) -> bool:
        component_y, component_x = np.where(component)
        seed_y, seed_x = np.where(seed_mask)
        if len(component_x) == 0 or len(seed_x) == 0:
            return False

        component_box = CropBounds(int(component_x.min()), int(component_y.min()), int(component_x.max()) + 1, int(component_y.max()) + 1)
        seed_box = CropBounds(int(seed_x.min()), int(seed_y.min()), int(seed_x.max()) + 1, int(seed_y.max()) + 1)
        horizontal_gap = max(seed_box.left - component_box.right, component_box.left - seed_box.right, 0)
        vertical_overlap = min(component_box.bottom, seed_box.bottom) - max(component_box.top, seed_box.top)
        return horizontal_gap < max(120, int((seed_box.right - seed_box.left) * 0.45)) and vertical_overlap > 0

    def _smooth_alpha(self, mask: np.ndarray) -> np.ndarray:
        binary = (mask.astype(np.uint8) * 255)
        close_kernel = np.ones((7, 7), np.uint8)
        binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, close_kernel, iterations=1)
        binary = cv2.dilate(binary, np.ones((3, 3), np.uint8), iterations=1)
        return cv2.GaussianBlur(binary, (5, 5), 0)

    def _masked_crop(self, image: Image.Image, mask: np.ndarray | None, bounds: CropBounds) -> Image.Image:
        if mask is None:
            return image.crop((bounds.left, bounds.top, bounds.right, bounds.bottom))

        rgba = image.convert("RGBA")
        alpha = Image.fromarray(mask.astype(np.uint8), mode="L")
        transparent = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
        transparent.paste(rgba, mask=alpha)
        return transparent.crop((bounds.left, bounds.top, bounds.right, bounds.bottom))
