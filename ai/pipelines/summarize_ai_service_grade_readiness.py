from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def summarize_service_grade_readiness(
    ai_quality_report: dict[str, Any],
    provider_smoke_report: dict[str, Any] | None = None,
    training_runtime_report: dict[str, Any] | None = None,
    rocm_runtime_report: dict[str, Any] | None = None,
    windows_gpu_visibility_report: dict[str, Any] | None = None,
    require_provider_smoke: bool = True,
    require_virtual_tryon_provider: bool = True,
    require_gpu_training: bool = False,
    min_provider_uploads: int = 4,
) -> dict[str, Any]:
    findings: list[dict[str, Any]] = []
    capabilities = {
        "offline_ai_quality": assess_ai_quality(ai_quality_report, findings),
        "fresh_provider_smoke": assess_provider_smoke(
            provider_smoke_report,
            findings,
            require_provider_smoke=require_provider_smoke,
            require_virtual_tryon_provider=require_virtual_tryon_provider,
            min_provider_uploads=min_provider_uploads,
        ),
        "local_training_runtime": assess_training_runtime(training_runtime_report, findings),
        "windows_gpu_visibility": assess_windows_gpu_visibility(
            windows_gpu_visibility_report,
            findings,
            require_gpu_training=require_gpu_training,
        ),
        "local_gpu_training_runtime": assess_gpu_runtime(
            training_runtime_report,
            rocm_runtime_report,
            windows_gpu_visibility_report,
            findings,
            require_gpu_training=require_gpu_training,
        ),
    }
    passed = not any(finding["severity"] == "error" for finding in findings)
    return {
        "passed": passed,
        "capabilities": capabilities,
        "findings": findings,
        "next_actions": next_actions(findings, capabilities),
        "thresholds": {
            "min_provider_uploads": min_provider_uploads,
            "require_provider_smoke": require_provider_smoke,
            "require_virtual_tryon_provider": require_virtual_tryon_provider,
            "require_gpu_training": require_gpu_training,
        },
    }


def assess_ai_quality(report: dict[str, Any], findings: list[dict[str, Any]]) -> dict[str, Any]:
    passed = report.get("passed") is True
    if not passed:
        findings.append(error("offline_ai_quality_failed", "combined offline AI quality readiness report did not pass"))
    return {
        "passed": passed,
        "next_actions": report.get("next_actions") or [],
        "capabilities": sorted((report.get("capabilities") or {}).keys()),
    }


def assess_provider_smoke(
    report: dict[str, Any] | None,
    findings: list[dict[str, Any]],
    require_provider_smoke: bool,
    require_virtual_tryon_provider: bool,
    min_provider_uploads: int,
) -> dict[str, Any]:
    if report is None:
        finding = error if require_provider_smoke else warning
        findings.append(finding("fresh_provider_smoke_missing", "fresh current-provider smoke report is missing"))
        return {
            "passed": not require_provider_smoke,
            "mode": "missing",
            "paid_provider_calls_ran": False,
            "uploaded_items": 0,
            "virtual_tryon_status": "unknown",
        }

    mode = str(report.get("mode") or (report.get("plan") or {}).get("mode") or "unknown")
    paid_calls_ran = mode == "fresh_provider_calls"
    if report.get("passed") is not True:
        findings.append(error("fresh_provider_smoke_failed", "fresh current-provider smoke report did not pass"))
    if require_provider_smoke and not paid_calls_ran:
        findings.append(error("fresh_provider_smoke_dry_run_only", "fresh provider smoke is only a dry-run plan"))

    uploaded_items = report.get("uploaded_items") or []
    selected_images = (report.get("plan") or {}).get("selected_images") or []
    image_selection_source = report.get("image_selection_source") or (report.get("plan") or {}).get("image_selection_source")
    if paid_calls_ran and image_selection_source != "provider_dispatch_manifest":
        findings.append(error(
            "fresh_provider_smoke_not_using_provider_ready_manifest",
            f"fresh provider smoke image selection source is {image_selection_source or 'missing'}",
        ))
    coverage = report.get("coverage") or (report.get("plan") or {}).get("coverage") or {}
    category_hints_sent = report.get("category_hints_sent")
    if category_hints_sent is None:
        category_hints_sent = (report.get("plan") or {}).get("category_hints_sent")
    upload_title_strategy = report.get("upload_title_strategy") or (report.get("plan") or {}).get("upload_title_strategy")
    upload_filename_strategy = (
        report.get("upload_filename_strategy") or (report.get("plan") or {}).get("upload_filename_strategy")
    )
    local_script_env_preflight = (
        report.get("local_script_env_preflight")
        or (report.get("plan") or {}).get("local_script_env_preflight")
        or {}
    )
    preflight_warnings = [
        str(code)
        for code in (local_script_env_preflight.get("warnings") or [])
        if str(code)
    ]
    if preflight_warnings:
        findings.append(warning(
            "fresh_provider_smoke_local_preflight_warnings",
            f"fresh provider smoke local script preflight has warnings: {preflight_warnings}",
        ))
    crop_readiness_validation = (
        report.get("crop_readiness_validation")
        or (report.get("plan") or {}).get("crop_readiness_validation")
        or {}
    )
    crop_readiness_checked = crop_readiness_validation.get("checked") is True
    crop_readiness_passed = crop_readiness_validation.get("passed") is True
    crop_blocked_selected = int(crop_readiness_validation.get("blocked_selected") or 0)
    crop_manual_review_selected = int(crop_readiness_validation.get("manual_review_required_selected") or 0)
    if paid_calls_ran and not crop_readiness_checked:
        findings.append(error(
            "fresh_provider_smoke_crop_readiness_not_checked",
            "fresh provider smoke did not prove selected actual-photo inputs passed crop readiness before paid calls",
        ))
    elif crop_readiness_validation and not crop_readiness_checked:
        findings.append(warning(
            "fresh_provider_smoke_crop_readiness_not_checked",
            "fresh provider smoke plan could not check selected actual-photo crop readiness",
        ))
    if crop_readiness_checked and (not crop_readiness_passed or crop_blocked_selected > 0):
        findings.append(error(
            "fresh_provider_smoke_crop_readiness_blocked",
            (
                "fresh provider smoke selected "
                f"{crop_blocked_selected} crop-blocked and {crop_manual_review_selected} manual-review actual-photo inputs"
            ),
        ))
    upload_validation = report.get("upload_validation") or {}
    upload_count = len(uploaded_items) if isinstance(uploaded_items, list) else 0
    planned_upload_count = len(selected_images) if isinstance(selected_images, list) else 0
    if paid_calls_ran and upload_count < min_provider_uploads:
        findings.append(error(
            "fresh_provider_smoke_upload_coverage_low",
            f"fresh provider smoke uploaded {upload_count} items; expected at least {min_provider_uploads}",
        ))
    if paid_calls_ran and category_hints_sent is not False:
        findings.append(error(
            "fresh_provider_smoke_category_hints_not_blocked",
            "fresh provider smoke did not prove that category hints were blocked from upload inputs",
        ))
    if paid_calls_ran and upload_filename_strategy != "neutral_ordinal_without_source_filename_or_expected_category":
        findings.append(error(
            "fresh_provider_smoke_upload_filename_hints_not_blocked",
            "fresh provider smoke did not prove that source filenames were blocked from multipart upload metadata",
        ))
    has_outfit_skeleton = coverage.get("has_outfit_skeleton") is True
    has_footwear = coverage.get("has_footwear") is True
    if paid_calls_ran and not has_outfit_skeleton:
        findings.append(error(
            "fresh_provider_smoke_outfit_skeleton_not_selected",
            "fresh provider smoke did not include top+bottom or dress coverage",
        ))
    if paid_calls_ran and require_virtual_tryon_provider and not has_footwear:
        findings.append(error(
            "fresh_provider_smoke_footwear_not_selected",
            "fresh provider smoke did not include shoes or boots coverage",
        ))
    mismatch_count = int(upload_validation.get("mismatch_count") or 0)
    if paid_calls_ran and mismatch_count > 0:
        findings.append(error(
            "fresh_provider_smoke_category_mismatch",
            f"fresh provider smoke had {mismatch_count} category mismatches",
        ))

    recommendation = report.get("recommendation") or {}
    recommendation_validation = report.get("recommendation_validation") or {}
    recommendation_candidate_isolation = report.get("recommendation_candidate_isolation") or {}
    if paid_calls_ran and not recommendation_candidate_isolation:
        findings.append(warning(
            "fresh_provider_smoke_candidate_isolation_not_recorded",
            "fresh provider smoke did not record whether pre-existing closet items were excluded from recommendation candidates",
        ))
    recommended_item_ids = recommendation.get("recommended_item_ids") or []
    if paid_calls_ran and not recommended_item_ids:
        findings.append(error("fresh_provider_smoke_recommendation_missing", "fresh provider smoke returned no recommendation items"))
    recommendation_error_count = int(recommendation_validation.get("error_count") or 0)
    if paid_calls_ran and recommendation_error_count > 0:
        findings.append(error(
            "fresh_provider_smoke_recommendation_invalid",
            f"fresh provider smoke recommendation validation had {recommendation_error_count} errors",
        ))

    virtual_tryon = report.get("virtual_tryon") or {}
    virtual_tryon_validation = report.get("virtual_tryon_validation") or {}
    virtual_tryon_status = str(virtual_tryon.get("status") or "unknown")
    if paid_calls_ran and require_virtual_tryon_provider and virtual_tryon_status != "ok":
        findings.append(error(
            "fresh_provider_smoke_virtual_tryon_missing",
            f"fresh provider smoke virtual try-on status is {virtual_tryon_status}",
        ))
    virtual_tryon_error_count = int(virtual_tryon_validation.get("error_count") or 0)
    if paid_calls_ran and require_virtual_tryon_provider and virtual_tryon_error_count > 0:
        findings.append(error(
            "fresh_provider_smoke_virtual_tryon_media_asset_invalid",
            f"fresh provider smoke virtual try-on media validation had {virtual_tryon_error_count} errors",
        ))
    visual_quality = virtual_tryon_validation.get("visual_quality") or {}
    visual_quality_passed = visual_quality.get("visual_quality_passed") is True
    if paid_calls_ran and require_virtual_tryon_provider and not visual_quality_passed:
        findings.append(error(
            "fresh_provider_smoke_virtual_tryon_visual_quality_missing_or_failed",
            "fresh provider smoke did not prove that the generated virtual try-on image was nonblank and sufficiently detailed",
        ))

    return {
        "passed": (
            report.get("passed") is True
            and (paid_calls_ran or not require_provider_smoke)
            and (not paid_calls_ran or upload_count >= min_provider_uploads)
            and (not paid_calls_ran or category_hints_sent is False)
            and (not paid_calls_ran or image_selection_source == "provider_dispatch_manifest")
            and (
                not paid_calls_ran
                or upload_filename_strategy == "neutral_ordinal_without_source_filename_or_expected_category"
            )
            and (not paid_calls_ran or has_outfit_skeleton)
            and (not paid_calls_ran or not require_virtual_tryon_provider or has_footwear)
            and (not paid_calls_ran or mismatch_count == 0)
            and (not paid_calls_ran or bool(recommended_item_ids))
            and (not paid_calls_ran or recommendation_error_count == 0)
            and (not paid_calls_ran or not require_virtual_tryon_provider or virtual_tryon_status == "ok")
            and (not paid_calls_ran or not require_virtual_tryon_provider or virtual_tryon_error_count == 0)
            and (not paid_calls_ran or not require_virtual_tryon_provider or visual_quality_passed)
            and (
                not paid_calls_ran
                or (
                    crop_readiness_checked
                    and crop_readiness_passed
                    and crop_blocked_selected == 0
                    and crop_manual_review_selected == 0
                )
            )
        ),
        "mode": mode,
        "paid_provider_calls_ran": paid_calls_ran,
        "uploaded_items": upload_count,
        "planned_uploads": planned_upload_count,
        "image_selection_source": image_selection_source,
        "category_hints_sent": category_hints_sent,
        "upload_title_strategy": upload_title_strategy,
        "upload_filename_strategy": upload_filename_strategy,
        "local_script_env_preflight": local_script_env_preflight,
        "crop_readiness_validation": crop_readiness_validation,
        "recommendation_candidate_isolation": recommendation_candidate_isolation,
        "recommendation_validation": recommendation_validation,
        "virtual_tryon_status": virtual_tryon_status,
        "virtual_tryon_validation": virtual_tryon_validation,
        "virtual_tryon_visual_quality": visual_quality,
        "coverage": coverage,
        "upload_validation": upload_validation,
    }


def assess_training_runtime(
    report: dict[str, Any] | None,
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    if report is None:
        findings.append(warning("training_runtime_probe_missing", "CPU-safe local training runtime probe report is missing"))
        return {"passed": False, "torch_available": False, "mode": "missing"}

    torch_available = report.get("torch_available") is True
    if not torch_available:
        findings.append(error("training_runtime_torch_unavailable", str(report.get("error") or "torch is unavailable")))
    return {
        "passed": torch_available,
        "torch_available": torch_available,
        "torch_version": report.get("torch_version"),
        "cuda_available": report.get("cuda_available"),
        "directml_available": report.get("directml_available"),
        "directml_imported": report.get("directml_imported"),
        "directml_import_error": report.get("directml_import_error"),
        "gpu_available": report.get("gpu_available"),
        "backend_used": report.get("backend_used"),
        "backend_unavailable_reason": report.get("backend_unavailable_reason"),
        "device_name": report.get("device_name"),
        "mode": report.get("mode") or "probe_only",
    }


def assess_gpu_runtime(
    training_report: dict[str, Any] | None,
    report: dict[str, Any] | None,
    windows_gpu_visibility_report: dict[str, Any] | None,
    findings: list[dict[str, Any]],
    require_gpu_training: bool,
) -> dict[str, Any]:
    expected_gpu_terms = [str(term) for term in (
        (report or {}).get("expected_gpu_terms")
        or (windows_gpu_visibility_report or {}).get("expected_gpu_terms")
        or []
    )]
    require_expected_gpu = (
        (report or {}).get("require_expected_gpu") is True
        or bool((windows_gpu_visibility_report or {}).get("expected_gpu_terms"))
    )
    directml_ready = (
        training_report is not None
        and training_report.get("torch_available") is True
        and training_report.get("directml_available") is True
        and str(training_report.get("backend_used") or "") == "directml"
    )
    if directml_ready:
        device_name = str(training_report.get("device_name") or training_report.get("directml_device_name") or "")
        directml_expected_gpu_ready = not expected_gpu_terms or any(
            term.lower() in device_name.lower()
            for term in expected_gpu_terms
        )
        if not directml_expected_gpu_ready:
            finding = error if require_gpu_training else warning
            findings.append(finding(
                "directml_expected_gpu_not_visible",
                f"DirectML is available on {device_name!r}, but expected GPU terms {expected_gpu_terms} were not found.",
            ))
            return {
                "passed": False,
                "gpu_training_ready": False,
                "backend": "directml",
                "device_name": device_name,
                "reported_error_codes": ["directml_expected_gpu_not_visible"],
                "expected_gpu_terms": expected_gpu_terms,
                "require_expected_gpu": require_expected_gpu,
            }
        return {
            "passed": True,
            "gpu_training_ready": True,
            "backend": "directml",
            "device_name": device_name,
            "reported_error_codes": [],
            "expected_gpu_terms": expected_gpu_terms,
            "require_expected_gpu": require_expected_gpu,
        }

    if report is None:
        if not require_gpu_training and str((training_report or {}).get("backend_used") or "") == "cpu":
            return {
                "passed": False,
                "gpu_training_ready": False,
                "backend": "cpu_only_optional",
                "mode": "skipped",
                "reported_error_codes": [],
                "expected_gpu_terms": expected_gpu_terms,
                "require_expected_gpu": require_expected_gpu,
            }
        finding = error if require_gpu_training else warning
        findings.append(finding("gpu_training_runtime_missing", "ROCm/GPU training runtime diagnostic report is missing"))
        return {"passed": False, "gpu_training_ready": False, "mode": "missing"}

    passed = report.get("passed") is True
    report_findings = report.get("findings") or []
    gpu_error_codes = [
        str(finding.get("code"))
        for finding in report_findings
        if finding.get("severity") == "error"
    ]
    if not passed:
        finding = error if require_gpu_training else warning
        findings.append(finding(
            "gpu_training_runtime_not_ready",
            f"ROCm/GPU training runtime is not ready: {gpu_error_codes}",
        ))
    return {
        "passed": passed,
        "gpu_training_ready": passed,
        "backend": "rocm",
        "reported_error_codes": gpu_error_codes,
        "directml_backend_unavailable_reason": (
            training_report or {}
        ).get("backend_unavailable_reason"),
        "directml_imported": (training_report or {}).get("directml_imported"),
        "expected_gpu_terms": expected_gpu_terms,
        "require_expected_gpu": require_expected_gpu,
    }


def assess_windows_gpu_visibility(
    report: dict[str, Any] | None,
    findings: list[dict[str, Any]],
    require_gpu_training: bool,
) -> dict[str, Any]:
    if report is None:
        if not require_gpu_training:
            return {
                "passed": False,
                "mode": "skipped",
                "optional": True,
                "gpu_visibility_ready": False,
                "matching_active_video_controllers": 0,
                "inactive_matching_pnp_display_devices": 0,
                "next_actions": [],
            }
        return {
            "passed": False,
            "mode": "missing",
            "matching_active_video_controllers": 0,
            "inactive_matching_pnp_display_devices": 0,
            "next_actions": [],
        }

    passed = report.get("passed") is True
    report_findings = report.get("findings") or []
    error_codes = [
        str(finding.get("code"))
        for finding in report_findings
        if finding.get("severity") == "error"
    ]
    if not passed:
        finding = error if require_gpu_training else warning
        findings.append(finding(
            "windows_gpu_visibility_not_ready",
            f"Windows GPU visibility is not ready: {error_codes}",
        ))
    return {
        "passed": passed,
        "gpu_visibility_ready": passed,
        "expected_gpu_terms": report.get("expected_gpu_terms") or [],
        "matching_active_video_controllers": len(report.get("matching_active_video_controllers") or []),
        "matching_pnp_display_devices": len(report.get("matching_pnp_display_devices") or []),
        "inactive_matching_pnp_display_devices": len(report.get("inactive_matching_pnp_display_devices") or []),
        "inactive_matching_pnp_device_summaries": summarize_pnp_devices(
            report.get("inactive_matching_pnp_display_devices") or []
        ),
        "active_video_controller_summaries": summarize_video_controllers(
            report.get("active_video_controllers") or []
        ),
        "directml": report.get("directml") or {},
        "reported_error_codes": error_codes,
        "next_actions": report.get("next_actions") or [],
    }


def error(code: str, message: str) -> dict[str, str]:
    return {"severity": "error", "code": code, "message": message}


def warning(code: str, message: str) -> dict[str, str]:
    return {"severity": "warning", "code": code, "message": message}


def summarize_pnp_devices(devices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "name": device.get("FriendlyName") or device.get("Name"),
            "status": device.get("Status"),
            "problem": device.get("Problem"),
            "is_present": device.get("IsPresent"),
            "has_problem": device.get("HasProblem"),
            "driver_version": device.get("DriverVersion"),
            "driver_date": device.get("DriverDate"),
        }
        for device in devices
    ]


def summarize_video_controllers(adapters: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "name": adapter.get("Name"),
            "status": adapter.get("Status"),
            "adapter_ram": adapter.get("AdapterRAM"),
            "driver_version": adapter.get("DriverVersion"),
        }
        for adapter in adapters
    ]


def next_actions(findings: list[dict[str, Any]], capabilities: dict[str, Any]) -> list[str]:
    if not findings:
        return ["service_grade_ai_readiness_evidence_is_current"]

    actions = {str(finding["code"]) for finding in findings}
    if "fresh_provider_smoke_dry_run_only" in actions:
        actions.add("run_paid_fresh_provider_smoke_when_cost_is_approved")
    if "fresh_provider_smoke_local_preflight_warnings" in actions:
        actions.add("resolve_fresh_provider_smoke_local_preflight_warnings_before_paid_run")
    if "fresh_provider_smoke_crop_readiness_not_checked" in actions:
        actions.add("run_actual_photo_ai_smoke_before_fresh_provider_smoke")
    if "fresh_provider_smoke_crop_readiness_blocked" in actions:
        actions.add("fix_blocked_actual_photo_crops_before_paid_provider_smoke")
    if "fresh_provider_smoke_not_using_provider_ready_manifest" in actions:
        actions.add("rerun_fresh_provider_smoke_with_provider_dispatch_manifest")
    if "fresh_provider_smoke_candidate_isolation_not_recorded" in actions:
        actions.add("rerun_fresh_provider_smoke_with_candidate_isolation")

    training_runtime = capabilities.get("local_training_runtime") or {}
    gpu_runtime = capabilities.get("local_gpu_training_runtime") or {}
    gpu_visibility = capabilities.get("windows_gpu_visibility") or {}
    unavailable_reason = str(training_runtime.get("backend_unavailable_reason") or "")
    if "torch_directml_not_importable" in unavailable_reason:
        actions.add("install_or_enable_torch_directml_runtime")

    gpu_errors = set(str(code) for code in (gpu_runtime.get("reported_error_codes") or []))
    if gpu_errors & {
        "expected_discrete_gpu_not_visible",
        "expected_discrete_gpu_disconnected",
        "directml_expected_gpu_not_visible",
    }:
        actions.add("fix_windows_discrete_gpu_driver_or_hardware_visibility")
    actions.update(str(action) for action in (gpu_visibility.get("next_actions") or []))

    return sorted(actions)


def load_optional_json(path: Path | None) -> dict[str, Any] | None:
    if path is None or not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8-sig"))


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Summarize service-grade AI readiness evidence.")
    parser.add_argument("--ai-quality-report", required=True, type=Path)
    parser.add_argument("--provider-smoke-report", type=Path)
    parser.add_argument("--training-runtime-report", type=Path)
    parser.add_argument("--rocm-runtime-report", type=Path)
    parser.add_argument("--windows-gpu-visibility-report", type=Path)
    parser.add_argument("--min-provider-uploads", type=int, default=4)
    parser.add_argument("--no-require-provider-smoke", action="store_true")
    parser.add_argument("--no-require-virtual-tryon-provider", action="store_true")
    parser.add_argument("--require-gpu-training", action="store_true")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--allow-fail", action="store_true")
    args = parser.parse_args()

    report = summarize_service_grade_readiness(
        ai_quality_report=load_json(args.ai_quality_report),
        provider_smoke_report=load_optional_json(args.provider_smoke_report),
        training_runtime_report=load_optional_json(args.training_runtime_report),
        rocm_runtime_report=load_optional_json(args.rocm_runtime_report),
        windows_gpu_visibility_report=load_optional_json(args.windows_gpu_visibility_report),
        require_provider_smoke=not args.no_require_provider_smoke,
        require_virtual_tryon_provider=not args.no_require_virtual_tryon_provider,
        require_gpu_training=args.require_gpu_training,
        min_provider_uploads=args.min_provider_uploads,
    )
    payload = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if report["passed"] or args.allow_fail else 1


if __name__ == "__main__":
    raise SystemExit(main())
