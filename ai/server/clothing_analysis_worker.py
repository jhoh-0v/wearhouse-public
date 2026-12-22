from __future__ import annotations

import base64
import os
from io import BytesIO
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict
from PIL import Image, UnidentifiedImageError

from ai.pipelines.virtual_tryon_garment_extraction import (
    GarmentExtractionResult,
    VirtualTryOnGarmentExtractor,
)
from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisOutput


try:
    from dotenv import load_dotenv

    workspace_root = Path(__file__).resolve().parents[2]
    load_dotenv(workspace_root / "ai" / ".env.local")
    load_dotenv(workspace_root / "backend" / ".env.local")
except Exception:
    pass


class ClothingAnalysisResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    category: str | None
    color: str | None
    material: str | None
    pattern: str | None
    season: str | None
    style_tags: list[str]
    brand: str | None


class CropBoundsResponse(BaseModel):
    left: int
    top: int
    right: int
    bottom: int


class DebugClothingAnalysisResponse(ClothingAnalysisResponse):
    crop_bounds: CropBoundsResponse
    crop_image_data_url: str


class DebugGarmentExtractionResponse(BaseModel):
    mode: str
    category: str | None
    source_classes: list[str]
    bounds: CropBoundsResponse
    canvas_size: list[int]
    visible_ratio: float
    confidence: float
    warnings: list[str]
    quality_flags: list[str]
    quality_score: float
    tryon_source: str
    tryon_ready: bool
    reconstruction_status: str
    reconstruction_notes: list[str]
    evidence_image_data_url: str
    tryon_image_data_url: str
    garment_image_data_url: str


class ScoredLabelResponse(BaseModel):
    value: str
    score: float


class ColorCandidateResponse(BaseModel):
    value: str
    share: float


class DebugPrecisionClothingAnalysisResponse(ClothingAnalysisResponse):
    color_labels: list[str]
    color_candidates: list[ColorCandidateResponse]
    crop_bounds: CropBoundsResponse
    extraction_mode: str
    source_classes: list[str]
    confidence: float
    visible_ratio: float
    warnings: list[str]
    detail_tags: list[str]
    subtype: str | None
    tryon_slot_hint: str | None
    quality_status: str
    quality_score: float
    quality_flags: list[str]
    recommendation: str
    inpaint_applied: bool
    inpaint_method: str
    inpaint_notes: list[str]
    inpaint_fill_ratio: float
    tag_scores: dict[str, list[ScoredLabelResponse]]
    embedding_dimension: int
    crop_image_data_url: str
    masked_image_data_url: str
    inpaint_mask_data_url: str


app = FastAPI(title="WearHouse Clothing Analysis Worker")
pipeline: RepresentativeClothingAnalysisPipeline | None = None
garment_extractor: VirtualTryOnGarmentExtractor | None = None
precision_pipeline: PrecisionClothingAnalysisPipeline | None = None
static_dir = Path(__file__).resolve().parent / "static"


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/")
def root() -> RedirectResponse:
    return RedirectResponse(url="/debug/ui")


@app.get("/debug/ui")
def debug_ui() -> FileResponse:
    return FileResponse(static_dir / "clothing-analysis-test.html")


@app.get("/debug/garment-ui")
def debug_garment_ui() -> FileResponse:
    return FileResponse(static_dir / "precision-clothing-analysis-test.html")


@app.get("/debug/precision-ui")
def debug_precision_ui() -> FileResponse:
    return FileResponse(static_dir / "precision-clothing-analysis-test.html")


@app.post("/analyze", response_model=ClothingAnalysisResponse)
async def analyze(
    image: UploadFile = File(...),
    category_hint: str | None = Form(default=None),
    season_hint: str | None = Form(default=None),
) -> ClothingAnalysisResponse:
    pil_image = await parse_image(image)

    try:
        output = get_pipeline().analyze(
            pil_image,
            category_hint=normalize_hint(category_hint),
            season_hint=normalize_hint(season_hint),
        )
    except Exception as exception:  # pragma: no cover - backend handles invalid outputs defensively.
        raise HTTPException(status_code=400, detail="Clothing analysis failed.") from exception

    return to_response(output)


@app.post("/analyze/debug", response_model=DebugClothingAnalysisResponse)
async def analyze_debug(
    image: UploadFile = File(...),
    category_hint: str | None = Form(default=None),
    season_hint: str | None = Form(default=None),
) -> DebugClothingAnalysisResponse:
    pil_image = await parse_image(image)

    try:
        output = get_pipeline().analyze(
            pil_image,
            category_hint=normalize_hint(category_hint),
            season_hint=normalize_hint(season_hint),
        )
    except Exception as exception:  # pragma: no cover - backend handles invalid outputs defensively.
        raise HTTPException(status_code=400, detail="Clothing analysis failed.") from exception

    response = to_response(output)
    return DebugClothingAnalysisResponse(
        category=response.category,
        color=response.color,
        material=response.material,
        pattern=response.pattern,
        season=response.season,
        style_tags=response.style_tags,
        brand=response.brand,
        crop_bounds=CropBoundsResponse(
            left=output.crop_bounds.left,
            top=output.crop_bounds.top,
            right=output.crop_bounds.right,
            bottom=output.crop_bounds.bottom,
        ),
        crop_image_data_url=to_data_url(output.crop_image),
    )


@app.post("/extract-garment/debug", response_model=DebugGarmentExtractionResponse)
async def extract_garment_debug(
    image: UploadFile = File(...),
    category_hint: str | None = Form(default=None),
    extraction_mode: str | None = Form(default="fast"),
    reconstruct: bool = Form(default=False),
) -> DebugGarmentExtractionResponse:
    pil_image = await parse_image(image)

    try:
        output = get_garment_extractor().extract(
            pil_image,
            category_hint=normalize_hint(category_hint),
            mode=normalize_hint(extraction_mode) or "fast",
        )
    except Exception as exception:  # pragma: no cover - debug endpoint reports model failures defensively.
        raise HTTPException(status_code=400, detail="Garment extraction failed.") from exception

    return to_garment_extraction_response(output)


@app.post("/analyze/precision/debug", response_model=DebugPrecisionClothingAnalysisResponse)
async def analyze_precision_debug(
    image: UploadFile = File(...),
    category_hint: str | None = Form(default=None),
    season_hint: str | None = Form(default=None),
    extraction_mode: str | None = Form(default="fast"),
) -> DebugPrecisionClothingAnalysisResponse:
    pil_image = await parse_image(image)

    try:
        output = get_precision_pipeline().analyze(
            pil_image,
            category_hint=normalize_hint(category_hint),
            season_hint=normalize_hint(season_hint),
            extraction_mode=normalize_hint(extraction_mode) or "fast",
        )
    except Exception as exception:  # pragma: no cover - debug endpoint reports model failures defensively.
        raise HTTPException(status_code=400, detail=f"Precision clothing analysis failed: {exception}") from exception

    return to_precision_response(output)


def get_pipeline() -> RepresentativeClothingAnalysisPipeline:
    global pipeline
    if pipeline is None:
        from ai.pipelines.representative_clothing_analysis import RepresentativeClothingAnalysisPipeline

        pipeline = RepresentativeClothingAnalysisPipeline()
    return pipeline


def get_garment_extractor() -> VirtualTryOnGarmentExtractor:
    global garment_extractor
    if garment_extractor is None:
        garment_extractor = VirtualTryOnGarmentExtractor()
    return garment_extractor


def get_precision_pipeline() -> PrecisionClothingAnalysisPipeline:
    global precision_pipeline
    if precision_pipeline is None:
        from ai.pipelines.precision_clothing_analysis import PrecisionClothingAnalysisPipeline

        precision_pipeline = PrecisionClothingAnalysisPipeline()
    return precision_pipeline


def to_response(output: ClothingAnalysisOutput) -> ClothingAnalysisResponse:
    return ClothingAnalysisResponse(
        category=output.category,
        color=output.color,
        material=output.material,
        pattern=output.pattern,
        season=output.season,
        style_tags=output.style_tags,
        brand=output.brand,
    )


def to_garment_extraction_response(evidence: GarmentExtractionResult) -> DebugGarmentExtractionResponse:
    warnings = sorted(set(evidence.warnings))
    quality_score = extraction_quality_score(warnings)
    image_data_url = to_data_url(evidence.image)
    return DebugGarmentExtractionResponse(
        mode=evidence.mode,
        category=evidence.category,
        source_classes=evidence.source_classes,
        bounds=CropBoundsResponse(
            left=evidence.bounds.left,
            top=evidence.bounds.top,
            right=evidence.bounds.right,
            bottom=evidence.bounds.bottom,
        ),
        canvas_size=[evidence.canvas_size[0], evidence.canvas_size[1]],
        visible_ratio=evidence.visible_ratio,
        confidence=evidence.confidence,
        warnings=evidence.warnings,
        quality_flags=warnings,
        quality_score=quality_score,
        tryon_source="extraction_only",
        tryon_ready=False,
        reconstruction_status="disabled",
        reconstruction_notes=["generation_and_reconstruction_disabled"],
        evidence_image_data_url=image_data_url,
        tryon_image_data_url=image_data_url,
        garment_image_data_url=image_data_url,
    )


def to_precision_response(output: PrecisionClothingAnalysisOutput) -> DebugPrecisionClothingAnalysisResponse:
    extraction = output.extraction
    return DebugPrecisionClothingAnalysisResponse(
        category=output.category,
        color=output.color,
        color_labels=output.color_labels,
        color_candidates=[
            ColorCandidateResponse(value=value, share=share)
            for value, share in output.color_candidates
        ],
        material=output.material,
        pattern=output.pattern,
        season=output.season,
        style_tags=output.style_tags,
        brand=output.brand,
        crop_bounds=CropBoundsResponse(
            left=output.crop_bounds.left,
            top=output.crop_bounds.top,
            right=output.crop_bounds.right,
            bottom=output.crop_bounds.bottom,
        ),
        extraction_mode=extraction.mode,
        source_classes=extraction.source_classes,
        confidence=extraction.confidence,
        visible_ratio=extraction.visible_ratio,
        warnings=extraction.warnings,
        detail_tags=output.detail_tags,
        subtype=output.subtype,
        tryon_slot_hint=output.tryon_slot_hint,
        quality_status=output.quality.status,
        quality_score=output.quality.score,
        quality_flags=output.quality.flags,
        recommendation=output.quality.recommendation,
        inpaint_applied=output.inpaint.applied,
        inpaint_method=output.inpaint.method,
        inpaint_notes=output.inpaint.notes,
        inpaint_fill_ratio=output.inpaint.fill_ratio,
        tag_scores={
            group: [ScoredLabelResponse(value=scored.value, score=scored.score) for scored in scores]
            for group, scores in output.tag_scores.items()
        },
        embedding_dimension=output.embedding_dimension,
        crop_image_data_url=to_data_url(output.crop_image),
        masked_image_data_url=to_data_url(output.masked_image),
        inpaint_mask_data_url=to_data_url(output.inpaint.mask),
    )


def extraction_quality_score(flags: list[str]) -> float:
    penalties = {
        "very_low_visible_area": 0.34,
        "mask_may_include_background": 0.28,
        "garment_may_be_partial": 0.22,
    }
    score = 1.0 - sum(penalties.get(flag, 0.05) for flag in set(flags))
    return round(max(0.0, min(1.0, score)), 3)


async def parse_image(image: UploadFile) -> Image.Image:
    if image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=400, detail="Unsupported image type.")

    content = await image.read()
    if not content:
        raise HTTPException(status_code=400, detail="Image is empty.")

    try:
        return Image.open(BytesIO(content)).convert("RGB")
    except UnidentifiedImageError as exception:
        raise HTTPException(status_code=400, detail="Image could not be parsed.") from exception


def to_data_url(image: Image.Image) -> str:
    output = BytesIO()
    if image.mode in {"RGBA", "LA", "L"}:
        image.save(output, format="PNG")
        media_type = "image/png"
    else:
        image.convert("RGB").save(output, format="JPEG", quality=92)
        media_type = "image/jpeg"
    encoded = base64.b64encode(output.getvalue()).decode("ascii")
    return f"data:{media_type};base64,{encoded}"


def normalize_hint(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None
