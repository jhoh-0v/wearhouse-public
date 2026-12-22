from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image


@dataclass(frozen=True)
class PaletteColor:
    name: str
    rgb: tuple[int, int, int]


@dataclass(frozen=True)
class DominantColorResult:
    color: str
    labels: list[str]
    candidates: list[tuple[str, float]]


V1_PALETTE: tuple[PaletteColor, ...] = (
    PaletteColor("white", (250, 250, 248)),
    PaletteColor("ivory", (250, 247, 224)),
    PaletteColor("gray", (202, 202, 202)),
    PaletteColor("charcoal", (74, 74, 74)),
    PaletteColor("black", (18, 18, 18)),
    PaletteColor("light_pink", (255, 210, 225)),
    PaletteColor("pink", (246, 92, 160)),
    PaletteColor("rose", (214, 105, 128)),
    PaletteColor("mauve", (176, 118, 140)),
    PaletteColor("peach", (255, 181, 138)),
    PaletteColor("coral", (244, 105, 93)),
    PaletteColor("light_blue", (202, 222, 248)),
    PaletteColor("blue", (64, 96, 238)),
    PaletteColor("navy", (25, 49, 132)),
    PaletteColor("beige", (230, 212, 176)),
    PaletteColor("brown", (145, 90, 48)),
    PaletteColor("mint", (184, 220, 204)),
    PaletteColor("green", (32, 185, 98)),
    PaletteColor("khaki", (100, 128, 104)),
    PaletteColor("red", (235, 37, 42)),
    PaletteColor("burgundy", (150, 30, 42)),
    PaletteColor("yellow", (250, 210, 40)),
    PaletteColor("purple", (145, 65, 210)),
    PaletteColor("orange", (245, 151, 32)),
    PaletteColor("silver", (226, 226, 226)),
    PaletteColor("gold", (226, 188, 83)),
)

NEUTRAL_COLOR_NAMES = {"black", "white", "gray", "charcoal", "navy", "brown", "beige", "ivory", "khaki"}


class DominantColorExtractor:
    """Estimate clothing color from crop pixels, not model text labels.

    The saved garment asset can remain a rectangular crop. This extractor uses
    an internal foreground estimate only to keep background, shadows, and glare
    from dominating the final v1 color label.
    """

    def __init__(self) -> None:
        palette_rgb = np.asarray([color.rgb for color in V1_PALETTE], dtype=np.uint8).reshape(-1, 1, 3)
        self._palette_lab = cv2.cvtColor(palette_rgb, cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)

    def extract(self, image: Image.Image) -> str:
        return self.extract_with_labels(image).color

    def extract_with_labels(self, image: Image.Image) -> DominantColorResult:
        cv2.setRNGSeed(37)
        rgb, alpha = self._prepare_image(image)
        foreground = self._foreground_mask(rgb, alpha)
        pixels = self._clean_pixels(rgb, foreground)
        if len(pixels) == 0:
            pixels = rgb.reshape(-1, 3)

        clusters = self._cluster_pixels(pixels)
        if not clusters:
            color = self._nearest_palette(np.median(pixels, axis=0))
            return DominantColorResult(color=color, labels=[color], candidates=[(color, 1.0)])

        mapped = [(self._nearest_palette(center), share, center) for center, share in clusters]
        labels = self._display_color_labels(mapped)
        primary = labels[0] if labels else self._primary_color(mapped)
        candidates = [(name, round(share, 3)) for name, share, _center in self._merged_palette_shares(mapped, min_share=0.04)]
        return DominantColorResult(color=primary, labels=labels or [primary], candidates=candidates)

    def _prepare_image(self, image: Image.Image) -> tuple[np.ndarray, np.ndarray]:
        rgba = image.convert("RGBA")
        rgba.thumbnail((180, 180), Image.Resampling.LANCZOS)
        array = np.asarray(rgba, dtype=np.uint8)
        return array[:, :, :3], array[:, :, 3]

    def _foreground_mask(self, rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
        valid = alpha > 16
        if float(valid.mean()) < 0.92:
            return valid

        contrast_mask = self._background_contrast_mask(rgb, valid)
        mask = self._grabcut_mask(rgb)
        if mask is not None and int(mask.sum()) >= max(64, int(mask.size * 0.06)):
            foreground = mask & valid
            if self._should_prefer_contrast_mask(rgb, foreground, contrast_mask):
                return contrast_mask
            return foreground

        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        border = self._border_pixels(lab)
        if len(border) == 0:
            return valid

        background = np.median(border, axis=0)
        distance = np.linalg.norm(lab - background, axis=2)
        color_mask = distance > 10.0
        if int(color_mask.sum()) < max(64, int(color_mask.size * 0.05)):
            return valid
        return color_mask & valid

    def _background_contrast_mask(self, rgb: np.ndarray, valid: np.ndarray) -> np.ndarray:
        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        border = self._border_pixels(lab)
        if len(border) == 0:
            return np.zeros(valid.shape, dtype=bool)

        background = np.median(border, axis=0)
        distance = np.linalg.norm(lab - background, axis=2)
        mask = (distance > 14.0) & valid
        if int(mask.sum()) < max(48, int(mask.size * 0.012)):
            return np.zeros(valid.shape, dtype=bool)

        kernel = np.ones((3, 3), np.uint8)
        cleaned = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, kernel, iterations=1)
        cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kernel, iterations=1)
        cleaned_mask = self._large_components(cleaned.astype(bool), min_area=max(48, int(mask.size * 0.004)))
        if int(cleaned_mask.sum()) < max(48, int(mask.size * 0.012)):
            return mask
        return cleaned_mask

    def _large_components(self, mask: np.ndarray, min_area: int) -> np.ndarray:
        component_count, labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        output = np.zeros(mask.shape, dtype=bool)
        for label in range(1, component_count):
            component = labels == label
            if int(component.sum()) >= min_area:
                output |= component
        return output

    def _should_prefer_contrast_mask(
        self,
        rgb: np.ndarray,
        foreground: np.ndarray,
        contrast_mask: np.ndarray,
    ) -> bool:
        if int(contrast_mask.sum()) < max(48, int(contrast_mask.size * 0.012)):
            return False
        if int(foreground.sum()) == 0:
            return True

        lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
        border = self._border_pixels(lab)
        if len(border) == 0:
            return False

        background = np.median(border, axis=0)
        foreground_distance = np.linalg.norm(lab[foreground] - background, axis=1)
        contrast_distance = np.linalg.norm(lab[contrast_mask] - background, axis=1)
        foreground_background_like = float(np.median(foreground_distance)) < 8.0
        contrast_has_object_evidence = float(np.median(contrast_distance)) >= 18.0
        if foreground_background_like and contrast_has_object_evidence:
            return True

        foreground_rgb = rgb[foreground]
        contrast_rgb = rgb[contrast_mask]
        foreground_hsv = cv2.cvtColor(foreground_rgb.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3)
        contrast_hsv = cv2.cvtColor(contrast_rgb.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3)
        foreground_near_white = (
            float(np.median(foreground_hsv[:, 1])) < 10.0
            and float(np.median(foreground_hsv[:, 2])) > 242.0
        )
        contrast_not_white = float(np.median(contrast_hsv[:, 2])) < 238.0 or float(np.median(contrast_hsv[:, 1])) > 18.0
        return foreground_near_white and contrast_not_white

    def _grabcut_mask(self, rgb: np.ndarray) -> np.ndarray | None:
        height, width = rgb.shape[:2]
        if height < 12 or width < 12:
            return None

        border = max(2, int(min(height, width) * 0.06))
        mask = np.full((height, width), cv2.GC_PR_BGD, dtype=np.uint8)
        mask[border : height - border, border : width - border] = cv2.GC_PR_FGD

        center_x0 = int(width * 0.28)
        center_x1 = int(width * 0.72)
        center_y0 = int(height * 0.24)
        center_y1 = int(height * 0.76)
        if center_x1 > center_x0 and center_y1 > center_y0:
            mask[center_y0:center_y1, center_x0:center_x1] = cv2.GC_FGD

        mask[:border, :] = cv2.GC_BGD
        mask[-border:, :] = cv2.GC_BGD
        mask[:, :border] = cv2.GC_BGD
        mask[:, -border:] = cv2.GC_BGD

        try:
            bgd_model = np.zeros((1, 65), np.float64)
            fgd_model = np.zeros((1, 65), np.float64)
            bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
            cv2.setRNGSeed(37)
            cv2.grabCut(bgr, mask, None, bgd_model, fgd_model, 3, cv2.GC_INIT_WITH_MASK)
        except cv2.error:
            return None

        return (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)

    def _border_pixels(self, lab: np.ndarray) -> np.ndarray:
        height, width = lab.shape[:2]
        border = max(2, int(min(height, width) * 0.08))
        return np.concatenate(
            [
                lab[:border, :, :].reshape(-1, 3),
                lab[-border:, :, :].reshape(-1, 3),
                lab[:, :border, :].reshape(-1, 3),
                lab[:, -border:, :].reshape(-1, 3),
            ],
            axis=0,
        )

    def _clean_pixels(self, rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
        pixels = rgb[mask]
        if len(pixels) < 64:
            pixels = rgb.reshape(-1, 3)

        hsv = cv2.cvtColor(pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
        saturation = hsv[:, 1]
        value = hsv[:, 2]

        median_value = float(np.median(value))
        keep = np.ones(len(pixels), dtype=bool)
        if median_value > 70.0:
            keep &= value > max(8.0, float(np.percentile(value, 4)) - 4.0)
        if median_value < 225.0:
            keep &= value < min(250.0, float(np.percentile(value, 98)) + 4.0)

        glare = (value > 244.0) & (saturation < 24.0)
        if float(glare.mean()) < 0.55:
            keep &= ~glare

        shadow = value < 18.0
        if median_value > 55.0 and float(shadow.mean()) < 0.45:
            keep &= ~shadow

        skin = self._skin_like_pixels(pixels)
        if 16 <= int(skin.sum()) and float(skin.mean()) < 0.38:
            keep &= ~skin

        cleaned = pixels[keep]
        return cleaned if len(cleaned) >= 48 else pixels

    def _skin_like_pixels(self, pixels: np.ndarray) -> np.ndarray:
        if len(pixels) == 0:
            return np.zeros(0, dtype=bool)

        rgb = pixels.astype(np.int16)
        red = rgb[:, 0]
        green = rgb[:, 1]
        blue = rgb[:, 2]
        max_channel = np.maximum.reduce([red, green, blue])
        min_channel = np.minimum.reduce([red, green, blue])
        rgb_rule = (
            (red > 95)
            & (green > 40)
            & (blue > 20)
            & ((max_channel - min_channel) > 15)
            & (red > green + 10)
            & (red > blue + 14)
        )

        hsv = cv2.cvtColor(pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
        hue = hsv[:, 0]
        saturation = hsv[:, 1]
        value = hsv[:, 2]
        hsv_rule = (
            ((hue <= 18.0) | (hue >= 168.0))
            & (saturation >= 20.0)
            & (saturation <= 170.0)
            & (value >= 80.0)
        )
        return rgb_rule & hsv_rule

    def _cluster_pixels(self, pixels: np.ndarray) -> list[tuple[np.ndarray, float]]:
        if len(pixels) == 0:
            return []

        if len(pixels) > 7000:
            indices = np.linspace(0, len(pixels) - 1, 7000).astype(np.int32)
            pixels = pixels[indices]

        lab = cv2.cvtColor(pixels.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3).astype(np.float32)
        unique_count = len(np.unique(lab.astype(np.uint8), axis=0))
        cluster_count = max(1, min(4, unique_count, len(lab) // 32))
        if cluster_count == 1:
            return [(np.median(pixels, axis=0), 1.0)]

        criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
        cv2.setRNGSeed(37)
        compactness, labels, centers = cv2.kmeans(
            lab,
            cluster_count,
            None,
            criteria,
            3,
            cv2.KMEANS_PP_CENTERS,
        )
        del compactness

        clusters: list[tuple[np.ndarray, float]] = []
        flat_labels = labels.reshape(-1)
        for index in range(cluster_count):
            members = pixels[flat_labels == index]
            if len(members) == 0:
                continue
            share = float(len(members) / len(pixels))
            center_rgb = np.median(members, axis=0)
            clusters.append((center_rgb, share))

        return sorted(clusters, key=lambda item: item[1], reverse=True)

    def _nearest_palette(self, rgb: np.ndarray) -> str:
        sample = np.asarray(rgb, dtype=np.uint8).reshape(1, 1, 3)
        neutral_override = self._neutral_palette_override(sample)
        if neutral_override is not None:
            return neutral_override

        hue_override = self._hue_palette_override(sample)
        if hue_override is not None:
            return hue_override

        lab = cv2.cvtColor(sample, cv2.COLOR_RGB2LAB).reshape(3).astype(np.float32)
        distances = np.linalg.norm(self._palette_lab - lab, axis=1)
        return V1_PALETTE[int(np.argmin(distances))].name

    def _neutral_palette_override(self, sample: np.ndarray) -> str | None:
        hsv = cv2.cvtColor(sample, cv2.COLOR_RGB2HSV).reshape(3).astype(np.float32)
        hue = float(hsv[0])
        saturation = float(hsv[1])
        value = float(hsv[2])
        rgb = sample.reshape(3).astype(np.float32)
        red, green, blue = [float(channel) for channel in rgb]
        if 8.0 <= saturation < 18.0 and 128.0 <= hue <= 170.0 and 50.0 <= value <= 190.0:
            if red >= green + 4.0 and blue >= green + 6.0:
                return "mauve"
        if saturation >= 18.0:
            return None
        if value < 42.0:
            return "black"
        if value < 105.0:
            return "charcoal"
        if value < 215.0:
            return "gray"
        if value < 238.0:
            return "silver"
        return "white"

    def _hue_palette_override(self, sample: np.ndarray) -> str | None:
        hsv = cv2.cvtColor(sample, cv2.COLOR_RGB2HSV).reshape(3).astype(np.float32)
        hue, saturation, value = [float(channel) for channel in hsv]
        rgb = sample.reshape(3).astype(np.float32)
        red, green, blue = [float(channel) for channel in rgb]
        if saturation < 14.0 or value < 35.0 or value > 248.0:
            return None

        if 128.0 <= hue <= 166.0 and 45.0 <= value <= 205.0:
            if red >= green + 4.0 and blue >= green + 8.0:
                return "mauve" if saturation < 115.0 or value < 145.0 else "purple"
        if 4.0 <= hue <= 28.0 and saturation >= 32.0 and 35.0 <= value <= 225.0:
            if green >= blue + 18.0 and red >= green + 18.0:
                return "brown"
        if 88.0 <= hue <= 130.0 and value < 125.0:
            if saturation < 70.0 or blue < red + 22.0 or blue < green + 10.0:
                return "black" if value < 68.0 else "charcoal"
            return "navy"
        if 88.0 <= hue <= 130.0 and 18.0 <= saturation <= 82.0 and blue >= red + 8.0 and blue >= green + 2.0:
            return "light_blue" if value >= 125.0 else "navy"
        if 6.0 <= hue <= 26.0 and saturation >= 35.0 and 35.0 <= value <= 188.0:
            return "brown"
        if 42.0 <= hue <= 88.0 and saturation < 55.0 and value > 145.0:
            return "mint"
        if 38.0 <= hue <= 82.0 and saturation < 92.0 and 76.0 <= value <= 170.0:
            return "khaki"
        if (hue <= 5.0 or hue >= 171.0) and value < 130.0:
            return "burgundy"
        return None

    def _primary_color(self, mapped: list[tuple[str, float, np.ndarray]]) -> str:
        meaningful = self._merged_palette_shares(mapped, min_share=0.10)
        if not meaningful:
            return mapped[0][0]

        ranked = sorted(
            meaningful,
            key=lambda item: self._visual_impact(item[0], item[1], item[2]),
            reverse=True,
        )
        return ranked[0][0]

    def _display_color_labels(self, mapped: list[tuple[str, float, np.ndarray]]) -> list[str]:
        meaningful = self._merged_palette_shares(mapped, min_share=0.18)
        if not meaningful:
            return [mapped[0][0]]

        ranked = sorted(
            meaningful,
            key=lambda item: self._visual_impact(item[0], item[1], item[2]),
            reverse=True,
        )
        top_name, top_share, top_center = ranked[0]
        top_impact = self._visual_impact(top_name, top_share, top_center)

        labels = [top_name]
        centers = [top_center]
        for name, share, center in ranked[1:]:
            if name == top_name or share < 0.20:
                continue
            if any(self._lab_distance(center, existing) < 34.0 for existing in centers):
                continue

            impact = self._visual_impact(name, share, center)
            balanced_by_area = top_share < 0.58 and share >= top_share * 0.56
            balanced_by_impression = impact >= top_impact * 0.62 and share >= 0.24
            if not (balanced_by_area or balanced_by_impression):
                continue

            labels.append(name)
            centers.append(center)
            if len(labels) >= 3:
                break
        return labels

    def _merged_palette_shares(
        self,
        mapped: list[tuple[str, float, np.ndarray]],
        min_share: float,
    ) -> list[tuple[str, float, np.ndarray]]:
        grouped: dict[str, tuple[float, list[tuple[float, np.ndarray]]]] = {}
        for name, share, center in mapped:
            total, centers = grouped.get(name, (0.0, []))
            grouped[name] = (total + share, [*centers, (share, center)])

        merged: list[tuple[str, float, np.ndarray]] = []
        for name, (share, centers) in grouped.items():
            if share < min_share:
                continue
            weighted = sum(weight * center.astype(np.float32) for weight, center in centers) / max(share, 1e-6)
            merged.append((name, share, weighted))
        return sorted(merged, key=lambda item: item[1], reverse=True)

    def _visual_impact(self, name: str, share: float, rgb: np.ndarray) -> float:
        sample = np.asarray(rgb, dtype=np.uint8).reshape(1, 1, 3)
        hsv = cv2.cvtColor(sample, cv2.COLOR_RGB2HSV).reshape(3).astype(np.float32)
        saturation = float(hsv[1] / 255.0)
        value = float(hsv[2] / 255.0)
        vividness = saturation * (0.7 + 0.3 * value)
        neutral_penalty = 0.88 if name in NEUTRAL_COLOR_NAMES else 1.0
        return share * (0.62 + 0.95 * vividness) * neutral_penalty

    def _lab_distance(self, first: np.ndarray, second: np.ndarray) -> float:
        first_lab = cv2.cvtColor(np.asarray(first, dtype=np.uint8).reshape(1, 1, 3), cv2.COLOR_RGB2LAB).reshape(3)
        second_lab = cv2.cvtColor(np.asarray(second, dtype=np.uint8).reshape(1, 1, 3), cv2.COLOR_RGB2LAB).reshape(3)
        return float(np.linalg.norm(first_lab.astype(np.float32) - second_lab.astype(np.float32)))
