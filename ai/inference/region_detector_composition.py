from __future__ import annotations

from PIL import Image

from ai.inference.representative_cropper import CropBounds, DetectedRegion, RegionDetector
from ai.pipelines.virtual_tryon_garment_extraction import GARMENT_GROUPS


class AuxiliaryCategoryRegionDetector:
    """Adds auxiliary detections only for explicitly allowed canonical categories."""

    def __init__(
        self,
        primary: RegionDetector,
        auxiliary: RegionDetector,
        auxiliary_categories: set[str],
        min_auxiliary_confidence: float = 0.0,
    ) -> None:
        self._primary = primary
        self._auxiliary = auxiliary
        self._auxiliary_categories = set(auxiliary_categories)
        self._min_auxiliary_confidence = min_auxiliary_confidence

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        primary_detections = list(self._primary.detect(image))
        auxiliary_detections = [
            detection
            for detection in self._auxiliary.detect(image)
            if detection.confidence >= self._min_auxiliary_confidence
            and category_for_class(detection.class_name) in self._auxiliary_categories
            and not overlaps_existing_detection(detection, primary_detections, iou_threshold=0.65)
        ]
        return primary_detections + auxiliary_detections


class TiledRegionDetector:
    """Runs a detector on overlapping tiles and translates detections back to the source image."""

    def __init__(
        self,
        detector: RegionDetector,
        tile_size: int,
        overlap: float = 0.25,
        padding_ratio: float = 0.0,
        duplicate_iou_threshold: float = 0.65,
    ) -> None:
        if tile_size <= 0:
            raise ValueError("tile_size must be positive.")
        if overlap < 0 or overlap >= 0.9:
            raise ValueError("overlap must be in the range [0.0, 0.9).")
        if padding_ratio < 0:
            raise ValueError("padding_ratio must be greater than or equal to 0.")
        self._detector = detector
        self._tile_size = tile_size
        self._overlap = overlap
        self._padding_ratio = padding_ratio
        self._duplicate_iou_threshold = duplicate_iou_threshold

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        width, height = image.size
        detections: list[DetectedRegion] = []
        for window in tile_windows(width, height, self._tile_size, self._overlap):
            tile = image.crop((window.left, window.top, window.right, window.bottom))
            for detection in self._detector.detect(tile):
                translated = translate_detection_to_window(detection, window, width, height, self._padding_ratio)
                if translated is not None:
                    detections.append(translated)
        return deduplicate_detections(detections, self._duplicate_iou_threshold)


def tile_windows(width: int, height: int, tile_size: int, overlap: float) -> list[CropBounds]:
    tile_width = min(tile_size, width)
    tile_height = min(tile_size, height)
    step_x = max(1, int(round(tile_width * (1.0 - overlap))))
    step_y = max(1, int(round(tile_height * (1.0 - overlap))))
    return [
        CropBounds(left=x, top=y, right=x + tile_width, bottom=y + tile_height)
        for y in axis_starts(height, tile_height, step_y)
        for x in axis_starts(width, tile_width, step_x)
    ]


def axis_starts(length: int, tile_length: int, step: int) -> list[int]:
    if length <= tile_length:
        return [0]
    starts = list(range(0, length - tile_length + 1, step))
    final_start = length - tile_length
    if starts[-1] != final_start:
        starts.append(final_start)
    return starts


def translate_detection_to_window(
    detection: DetectedRegion,
    window: CropBounds,
    image_width: int,
    image_height: int,
    padding_ratio: float = 0.0,
) -> DetectedRegion | None:
    translated_bounds = CropBounds(
        left=max(0, min(image_width, window.left + detection.bounds.left)),
        top=max(0, min(image_height, window.top + detection.bounds.top)),
        right=max(0, min(image_width, window.left + detection.bounds.right)),
        bottom=max(0, min(image_height, window.top + detection.bounds.bottom)),
    )
    bounds = pad_bounds(translated_bounds, image_width, image_height, padding_ratio)
    if bounds.right <= bounds.left or bounds.bottom <= bounds.top:
        return None
    return DetectedRegion(
        bounds=bounds,
        confidence=detection.confidence,
        class_name=detection.class_name,
        mask=None,
    )


def pad_bounds(
    bounds: CropBounds,
    image_width: int,
    image_height: int,
    padding_ratio: float,
) -> CropBounds:
    if padding_ratio <= 0:
        return bounds
    width = bounds.right - bounds.left
    height = bounds.bottom - bounds.top
    pad_x = int(round(width * padding_ratio))
    pad_y = int(round(height * padding_ratio))
    return CropBounds(
        left=max(0, bounds.left - pad_x),
        top=max(0, bounds.top - pad_y),
        right=min(image_width, bounds.right + pad_x),
        bottom=min(image_height, bounds.bottom + pad_y),
    )


def deduplicate_detections(
    detections: list[DetectedRegion],
    iou_threshold: float,
) -> list[DetectedRegion]:
    selected: list[DetectedRegion] = []
    for detection in sorted(detections, key=lambda item: item.confidence, reverse=True):
        if not overlaps_existing_detection(detection, selected, iou_threshold):
            selected.append(detection)
    return selected


def overlaps_existing_detection(
    detection: DetectedRegion,
    existing_detections: list[DetectedRegion],
    iou_threshold: float,
) -> bool:
    return any(iou(detection.bounds, existing.bounds) >= iou_threshold for existing in existing_detections)


def category_for_class(class_name: str | None) -> str | None:
    if class_name is None:
        return None
    normalized = class_name.lower().replace("_", " ").replace("-", " ")
    for category, terms in GARMENT_GROUPS.items():
        if any(term in normalized for term in terms):
            return category
    return None


def iou(first: CropBounds, second: CropBounds) -> float:
    left = max(first.left, second.left)
    top = max(first.top, second.top)
    right = min(first.right, second.right)
    bottom = min(first.bottom, second.bottom)
    if right <= left or bottom <= top:
        return 0.0
    intersection = (right - left) * (bottom - top)
    first_area = max(1, (first.right - first.left) * (first.bottom - first.top))
    second_area = max(1, (second.right - second.left) * (second.bottom - second.top))
    union = first_area + second_area - intersection
    return intersection / float(max(1, union))
