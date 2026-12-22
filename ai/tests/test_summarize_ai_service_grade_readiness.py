from __future__ import annotations

import unittest

from ai.pipelines.summarize_ai_service_grade_readiness import summarize_service_grade_readiness


class AiServiceGradeReadinessSummaryTest(unittest.TestCase):
    def test_fails_when_provider_smoke_is_only_dry_run(self) -> None:
        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_dry_run_report(),
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=failed_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_dry_run_only", finding_codes(report))
        self.assertIn("gpu_training_runtime_not_ready", finding_codes(report))
        self.assertEqual("dry_run", report["capabilities"]["fresh_provider_smoke"]["mode"])
        self.assertEqual(
            "provider_dispatch_manifest",
            report["capabilities"]["fresh_provider_smoke"]["image_selection_source"],
        )
        self.assertTrue(report["capabilities"]["fresh_provider_smoke"]["coverage"]["has_footwear"])
        self.assertIs(report["capabilities"]["fresh_provider_smoke"]["category_hints_sent"], False)
        self.assertEqual(
            "neutral_ordinal_without_source_filename_or_expected_category",
            report["capabilities"]["fresh_provider_smoke"]["upload_filename_strategy"],
        )
        self.assertEqual(
            "no_gpu_backend_available_torch_directml_not_importable",
            report["capabilities"]["local_training_runtime"]["backend_unavailable_reason"],
        )
        self.assertFalse(report["capabilities"]["local_training_runtime"]["directml_imported"])
        self.assertIn("run_paid_fresh_provider_smoke_when_cost_is_approved", report["next_actions"])
        self.assertIn("install_or_enable_torch_directml_runtime", report["next_actions"])
        self.assertIn("fix_windows_discrete_gpu_driver_or_hardware_visibility", report["next_actions"])

    def test_passes_with_fresh_provider_calls_and_cpu_training_even_when_gpu_is_optional(self) -> None:
        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=failed_rocm_report(),
        )

        self.assertTrue(report["passed"])
        self.assertEqual(
            12,
            report["capabilities"]["fresh_provider_smoke"]["recommendation_candidate_isolation"]["pre_existing_item_ids_excluded"],
        )
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["passed"])
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["gpu_training_ready"])
        self.assertEqual(["gpu_training_runtime_not_ready"], finding_codes(report))
        self.assertIn("install_or_enable_torch_directml_runtime", report["next_actions"])
        self.assertIn("fix_windows_discrete_gpu_driver_or_hardware_visibility", report["next_actions"])

    def test_warns_when_paid_provider_smoke_lacks_recommendation_candidate_isolation_evidence(self) -> None:
        provider = provider_call_report()
        provider.pop("recommendation_candidate_isolation")

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertTrue(report["passed"])
        self.assertIn("fresh_provider_smoke_candidate_isolation_not_recorded", finding_codes(report))
        self.assertIn("rerun_fresh_provider_smoke_with_candidate_isolation", report["next_actions"])

    def test_cpu_only_training_does_not_warn_when_gpu_report_is_omitted_and_gpu_is_optional(self) -> None:
        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=None,
        )

        self.assertTrue(report["passed"])
        self.assertEqual([], finding_codes(report))
        self.assertEqual("cpu_only_optional", report["capabilities"]["local_gpu_training_runtime"]["backend"])
        self.assertEqual("skipped", report["capabilities"]["local_gpu_training_runtime"]["mode"])
        self.assertEqual("skipped", report["capabilities"]["windows_gpu_visibility"]["mode"])
        self.assertTrue(report["capabilities"]["windows_gpu_visibility"]["optional"])
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["gpu_training_ready"])
        self.assertEqual(["service_grade_ai_readiness_evidence_is_current"], report["next_actions"])

    def test_fails_when_gpu_training_is_required_and_rocm_is_not_ready(self) -> None:
        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=failed_rocm_report(),
            require_gpu_training=True,
        )

        self.assertFalse(report["passed"])
        self.assertIn("gpu_training_runtime_not_ready", finding_codes(report))

    def test_accepts_directml_training_runtime_when_rocm_is_not_ready(self) -> None:
        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=directml_training_report(),
            rocm_runtime_report=failed_rocm_report(),
            require_gpu_training=True,
        )

        self.assertTrue(report["passed"])
        self.assertEqual([], finding_codes(report))
        self.assertTrue(report["capabilities"]["local_gpu_training_runtime"]["gpu_training_ready"])
        self.assertEqual("directml", report["capabilities"]["local_gpu_training_runtime"]["backend"])
        self.assertEqual(["service_grade_ai_readiness_evidence_is_current"], report["next_actions"])

    def test_rejects_directml_runtime_when_it_is_not_the_expected_discrete_gpu(self) -> None:
        training = directml_training_report()
        training["device_name"] = "AMD Radeon(TM) Graphics"
        training["directml_device_name"] = "AMD Radeon(TM) Graphics"

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=training,
            rocm_runtime_report=failed_rocm_report(),
            require_gpu_training=True,
        )

        self.assertFalse(report["passed"])
        self.assertIn("directml_expected_gpu_not_visible", finding_codes(report))
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["passed"])
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["gpu_training_ready"])
        self.assertIn("fix_windows_discrete_gpu_driver_or_hardware_visibility", report["next_actions"])

    def test_rejects_directml_igpu_using_windows_expected_gpu_when_rocm_report_is_missing(self) -> None:
        training = directml_training_report()
        training["device_name"] = "AMD Radeon(TM) Graphics"
        training["directml_device_name"] = "AMD Radeon(TM) Graphics"

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=training,
            rocm_runtime_report=None,
            windows_gpu_visibility_report=windows_gpu_visibility_report(),
        )

        self.assertTrue(report["passed"])
        self.assertIn("directml_expected_gpu_not_visible", finding_codes(report))
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["passed"])
        self.assertFalse(report["capabilities"]["local_gpu_training_runtime"]["gpu_training_ready"])
        self.assertEqual(["9070"], report["capabilities"]["local_gpu_training_runtime"]["expected_gpu_terms"])
        self.assertTrue(report["capabilities"]["local_gpu_training_runtime"]["require_expected_gpu"])

    def test_includes_windows_gpu_visibility_report_actions(self) -> None:
        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider_call_report(),
            training_runtime_report=directml_training_report(),
            rocm_runtime_report=failed_rocm_report(),
            windows_gpu_visibility_report=windows_gpu_visibility_report(),
        )

        self.assertTrue(report["passed"])
        self.assertFalse(report["capabilities"]["windows_gpu_visibility"]["passed"])
        self.assertEqual(0, report["capabilities"]["windows_gpu_visibility"]["matching_active_video_controllers"])
        self.assertEqual(1, report["capabilities"]["windows_gpu_visibility"]["inactive_matching_pnp_display_devices"])
        self.assertEqual(
            [
                {
                    "name": "AMD Radeon RX 9070 XT",
                    "status": "Unknown",
                    "problem": 45,
                    "is_present": False,
                    "has_problem": False,
                    "driver_version": "32.0.31019.2002",
                    "driver_date": "/Date(1780012800000)/",
                }
            ],
            report["capabilities"]["windows_gpu_visibility"]["inactive_matching_pnp_device_summaries"],
        )
        self.assertEqual(
            "AMD Radeon(TM) Graphics",
            report["capabilities"]["windows_gpu_visibility"]["directml"]["device_name"],
        )
        self.assertIn(
            "fix_windows_device_manager_or_driver_until_expected_gpu_status_is_ok",
            report["next_actions"],
        )

    def test_fails_when_virtual_tryon_provider_smoke_is_skipped(self) -> None:
        provider = provider_call_report()
        provider["virtual_tryon"] = {"status": "skipped"}

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_virtual_tryon_missing", finding_codes(report))

    def test_fails_when_fresh_provider_category_validation_has_mismatch(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["upload_validation"] = {
            "evaluated_count": 4,
            "matched_count": 3,
            "mismatch_count": 1,
            "accuracy": 0.75,
            "mismatches": [
                {
                    "id": "item-3",
                    "expected_category": "boots",
                    "actual_category": "shoes",
                }
            ],
        }

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_category_mismatch", finding_codes(report))
        self.assertEqual(1, report["capabilities"]["fresh_provider_smoke"]["upload_validation"]["mismatch_count"])

    def test_fails_when_paid_provider_smoke_did_not_use_provider_ready_manifest(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["image_selection_source"] = "actual_photo_manifest"

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_not_using_provider_ready_manifest", finding_codes(report))
        self.assertIn("rerun_fresh_provider_smoke_with_provider_dispatch_manifest", report["next_actions"])

    def test_fails_when_fresh_provider_selected_crop_readiness_is_blocked(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["crop_readiness_validation"] = {
            "checked": True,
            "passed": False,
            "selected_count": 4,
            "ready_selected": 3,
            "review_selected": 0,
            "blocked_selected": 1,
            "missing_selected": 0,
            "send_to_provider_selected": 3,
            "manual_review_required_selected": 0,
            "blocked_selected_images": [
                {
                    "filename": "image_3.jpg",
                    "category": "boots",
                    "readiness": "blocked",
                    "blocking_reasons": ["footwear_crop_too_shallow"],
                    "recommended_actions": ["ask_user_for_full_footwear_reference_preserving_shaft_height"],
                }
            ],
            "selected_images": [],
            "warnings": [],
        }

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_crop_readiness_blocked", finding_codes(report))
        self.assertEqual(
            1,
            report["capabilities"]["fresh_provider_smoke"]["crop_readiness_validation"]["blocked_selected"],
        )
        self.assertIn(
            "fix_blocked_actual_photo_crops_before_paid_provider_smoke",
            report["next_actions"],
        )

    def test_fails_when_fresh_provider_selected_manual_review_crop(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["crop_readiness_validation"] = {
            "checked": True,
            "passed": False,
            "selected_count": 4,
            "ready_selected": 3,
            "review_selected": 1,
            "blocked_selected": 0,
            "missing_selected": 0,
            "send_to_provider_selected": 3,
            "manual_review_required_selected": 1,
            "blocked_selected_images": [],
            "manual_review_required_images": [
                {
                    "filename": "image_2.jpg",
                    "category": "outerwear",
                    "readiness": "review",
                    "provider_dispatch": "manual_review_required",
                    "blocking_reasons": [],
                    "recommended_actions": ["manual_review_required"],
                }
            ],
            "selected_images": [],
            "warnings": [],
        }

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_crop_readiness_blocked", finding_codes(report))
        self.assertEqual(
            1,
            report["capabilities"]["fresh_provider_smoke"]["crop_readiness_validation"]["manual_review_required_selected"],
        )

    def test_fails_when_fresh_provider_smoke_used_category_hints(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["category_hints_sent"] = True

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_category_hints_not_blocked", finding_codes(report))
        self.assertTrue(report["capabilities"]["fresh_provider_smoke"]["category_hints_sent"])

    def test_fails_when_fresh_provider_smoke_used_source_filenames(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["upload_filename_strategy"] = "source_filename"

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_upload_filename_hints_not_blocked", finding_codes(report))
        self.assertEqual("source_filename", report["capabilities"]["fresh_provider_smoke"]["upload_filename_strategy"])

    def test_fails_when_paid_provider_smoke_lacks_outfit_skeleton_coverage(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["coverage"]["has_outfit_skeleton"] = False
        provider["coverage"]["has_top_bottom_skeleton"] = False
        provider["coverage"]["has_dress_skeleton"] = False

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_outfit_skeleton_not_selected", finding_codes(report))

    def test_fails_when_paid_virtual_tryon_smoke_lacks_footwear_coverage(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["coverage"]["has_footwear"] = False
        provider["coverage"]["footwear_categories"] = []

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_footwear_not_selected", finding_codes(report))

    def test_fails_when_recommendation_does_not_use_smoke_uploaded_items(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["recommendation_validation"] = {
            "evaluated": True,
            "recommendation_id": "recommendation-1",
            "recommended_item_ids": ["existing-item-1", "existing-item-2"],
            "uploaded_item_ids": ["item-0", "item-1", "item-2", "item-3"],
            "recommended_uploaded_item_ids": [],
            "uses_smoke_uploaded_items": False,
            "duplicate_recommended_item_ids": [],
            "error_count": 1,
            "errors": ["no_smoke_uploaded_items_recommended"],
        }

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_recommendation_invalid", finding_codes(report))
        self.assertFalse(report["capabilities"]["fresh_provider_smoke"]["recommendation_validation"]["uses_smoke_uploaded_items"])

    def test_fails_when_virtual_tryon_media_asset_validation_has_error(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["virtual_tryon_validation"] = {
            "evaluated": True,
            "has_media_asset_id": True,
            "has_storage_url": False,
            "mime_type": "text/plain",
            "mime_type_is_image": False,
            "error_count": 2,
            "errors": ["missing_storage_url", "mime_type_not_image"],
        }

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_virtual_tryon_media_asset_invalid", finding_codes(report))
        self.assertEqual(2, report["capabilities"]["fresh_provider_smoke"]["virtual_tryon_validation"]["error_count"])

    def test_fails_when_virtual_tryon_visual_quality_is_missing_or_failed(self) -> None:
        provider = provider_call_report()
        provider["passed"] = False
        provider["virtual_tryon_validation"]["visual_quality"] = {
            "evaluated": True,
            "fetched": True,
            "visual_quality_passed": False,
            "byte_length": 1200,
            "width": 512,
            "height": 768,
            "channel_stddev": 1.2,
            "unique_color_count_64px": 3,
            "error_count": 1,
            "errors": ["visual_quality_low_detail"],
            "warnings": [],
        }
        provider["virtual_tryon_validation"]["error_count"] = 1
        provider["virtual_tryon_validation"]["errors"] = ["visual_quality_visual_quality_low_detail"]

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=passing_rocm_report(),
        )

        self.assertFalse(report["passed"])
        self.assertIn("fresh_provider_smoke_virtual_tryon_media_asset_invalid", finding_codes(report))
        self.assertIn("fresh_provider_smoke_virtual_tryon_visual_quality_missing_or_failed", finding_codes(report))
        self.assertFalse(report["capabilities"]["fresh_provider_smoke"]["virtual_tryon_visual_quality"]["visual_quality_passed"])

    def test_provider_preflight_warnings_are_advisory_next_actions(self) -> None:
        provider = provider_call_report()
        provider["local_script_env_preflight"] = {
            "advisory_only": True,
            "warnings": ["virtual_tryon_openai_key_missing"],
        }

        report = summarize_service_grade_readiness(
            ai_quality_report=ai_quality_report(),
            provider_smoke_report=provider,
            training_runtime_report=cpu_training_report(),
            rocm_runtime_report=None,
        )

        self.assertTrue(report["passed"])
        self.assertIn("fresh_provider_smoke_local_preflight_warnings", finding_codes(report))
        self.assertEqual(
            ["virtual_tryon_openai_key_missing"],
            report["capabilities"]["fresh_provider_smoke"]["local_script_env_preflight"]["warnings"],
        )
        self.assertIn(
            "resolve_fresh_provider_smoke_local_preflight_warnings_before_paid_run",
            report["next_actions"],
        )


def finding_codes(report: dict) -> list[str]:
    return sorted(str(finding["code"]) for finding in report["findings"])


def ai_quality_report() -> dict:
    return {
        "passed": True,
        "capabilities": {
            "person_worn_recognition": {"passed": True},
            "recommendation": {"passed": True},
            "virtual_tryon_preparation": {"passed": True},
        },
        "next_actions": ["run_fresh_current_provider_smoke_before_release_claim"],
    }


def provider_dry_run_report() -> dict:
    return {
        "passed": True,
        "plan": {
            "mode": "dry_run",
            "image_selection_source": "provider_dispatch_manifest",
            "category_hints_sent": False,
            "upload_title_strategy": "neutral_ordinal_without_filename_or_expected_category",
            "upload_filename_strategy": "neutral_ordinal_without_source_filename_or_expected_category",
            "crop_readiness_validation": passing_crop_readiness_validation(),
            "selected_images": [{"filename": f"image_{index}.jpg"} for index in range(4)],
            "coverage": {
                "selected_categories": ["top", "bottom", "outerwear", "boots"],
                "has_outfit_skeleton": True,
                "has_footwear": True,
            },
        },
    }


def provider_call_report() -> dict:
    return {
        "passed": True,
        "mode": "fresh_provider_calls",
        "image_selection_source": "provider_dispatch_manifest",
        "category_hints_sent": False,
        "upload_title_strategy": "neutral_ordinal_without_filename_or_expected_category",
        "upload_filename_strategy": "neutral_ordinal_without_source_filename_or_expected_category",
        "crop_readiness_validation": passing_crop_readiness_validation(),
        "coverage": {
            "selected_categories": ["top", "bottom", "outerwear", "boots"],
            "has_outfit_skeleton": True,
            "has_top_bottom_skeleton": True,
            "has_dress_skeleton": False,
            "has_footwear": True,
            "footwear_categories": ["boots"],
        },
        "uploaded_items": [{"id": f"item-{index}"} for index in range(4)],
        "upload_validation": {
            "evaluated_count": 4,
            "matched_count": 4,
            "mismatch_count": 0,
            "accuracy": 1.0,
            "mismatches": [],
        },
        "recommendation_candidate_isolation": {
            "pre_existing_item_ids_excluded": 12,
            "smoke_uploaded_items_available": 4,
            "used_excluded_item_ids": True,
        },
        "recommendation": {"recommended_item_ids": ["item-0", "item-1"]},
        "recommendation_validation": {
            "evaluated": True,
            "recommendation_id": "recommendation-1",
            "recommended_item_ids": ["item-0", "item-1"],
            "uploaded_item_ids": ["item-0", "item-1", "item-2", "item-3"],
            "recommended_uploaded_item_ids": ["item-0", "item-1"],
            "uses_smoke_uploaded_items": True,
            "duplicate_recommended_item_ids": [],
            "error_count": 0,
            "errors": [],
        },
        "virtual_tryon": {
            "status": "ok",
            "media_asset_id": "media-1",
            "has_storage_url": True,
            "mime_type": "image/jpeg",
            "width": 1080,
            "height": 1440,
        },
        "virtual_tryon_validation": {
            "evaluated": True,
            "requested_item_ids": ["item-0", "item-1", "item-2", "item-3"],
            "has_media_asset_id": True,
            "has_storage_url": True,
            "mime_type": "image/jpeg",
            "mime_type_is_image": True,
            "has_dimensions": True,
            "width": 1080,
            "height": 1440,
            "visual_quality": {
                "evaluated": True,
                "fetched": True,
                "visual_quality_passed": True,
                "byte_length": 128000,
                "width": 1080,
                "height": 1440,
                "mean_luminance": 122.5,
                "channel_stddev": 38.4,
                "unique_color_count_64px": 820,
                "error_count": 0,
                "warnings": [],
                "errors": [],
            },
            "error_count": 0,
            "warnings": [],
            "errors": [],
        },
    }


def passing_crop_readiness_validation() -> dict:
    return {
        "checked": True,
        "passed": True,
        "selected_count": 4,
        "ready_selected": 2,
        "review_selected": 2,
        "blocked_selected": 0,
        "missing_selected": 0,
        "send_to_provider_selected": 4,
        "manual_review_required_selected": 0,
        "blocked_selected_images": [],
        "manual_review_required_images": [],
        "selected_images": [
            {
                "filename": f"image_{index}.jpg",
                "readiness": "ready" if index < 2 else "review",
                "provider_dispatch": "send_to_provider",
            }
            for index in range(4)
        ],
        "warnings": [],
    }


def cpu_training_report() -> dict:
    return {
        "torch_available": True,
        "torch_version": "2.12.0+cpu",
        "cuda_available": False,
        "directml_available": False,
        "directml_imported": False,
        "directml_import_error": "ModuleNotFoundError: No module named 'torch_directml'",
        "gpu_available": False,
        "backend_used": "cpu",
        "backend_unavailable_reason": "no_gpu_backend_available_torch_directml_not_importable",
    }


def directml_training_report() -> dict:
    return {
        "torch_available": True,
        "torch_version": "2.4.1",
        "cuda_available": False,
        "directml_available": True,
        "directml_imported": True,
        "directml_import_error": None,
        "directml_device_name": "AMD Radeon RX 9070 XT",
        "gpu_available": True,
        "backend_used": "directml",
        "backend_unavailable_reason": None,
        "device_name": "AMD Radeon RX 9070 XT",
    }


def failed_rocm_report() -> dict:
    return {
        "passed": False,
        "expected_gpu_terms": ["9070"],
        "require_expected_gpu": True,
        "findings": [
            {"severity": "error", "code": "expected_discrete_gpu_not_visible"},
            {"severity": "error", "code": "rocm_torch_probe_process_failed"},
        ],
    }


def passing_rocm_report() -> dict:
    return {
        "passed": True,
        "expected_gpu_terms": ["9070"],
        "require_expected_gpu": True,
        "findings": [],
    }


def windows_gpu_visibility_report() -> dict:
    return {
        "passed": False,
        "expected_gpu_terms": ["9070"],
        "active_video_controllers": [
            {
                "Name": "AMD Radeon(TM) Graphics",
                "Status": "OK",
                "AdapterRAM": 536870912,
                "DriverVersion": "32.0.21043.12001",
            }
        ],
        "matching_active_video_controllers": [],
        "matching_pnp_display_devices": [
            {
                "FriendlyName": "AMD Radeon RX 9070 XT",
                "Status": "Unknown",
                "Problem": 45,
                "IsPresent": False,
                "HasProblem": False,
                "DriverVersion": "32.0.31019.2002",
                "DriverDate": "/Date(1780012800000)/",
            }
        ],
        "inactive_matching_pnp_display_devices": [
            {
                "FriendlyName": "AMD Radeon RX 9070 XT",
                "Status": "Unknown",
                "Problem": 45,
                "IsPresent": False,
                "HasProblem": False,
                "DriverVersion": "32.0.31019.2002",
                "DriverDate": "/Date(1780012800000)/",
            }
        ],
        "directml": {
            "available": True,
            "backend_used": "directml",
            "device_name": "AMD Radeon(TM) Graphics",
            "gpu_available": True,
            "import_error": None,
            "imported": True,
        },
        "findings": [
            {"severity": "error", "code": "expected_gpu_present_but_not_started"},
        ],
        "next_actions": [
            "fix_windows_device_manager_or_driver_until_expected_gpu_status_is_ok",
            "rerun_directml_probe_after_9070xt_is_active",
        ],
    }


if __name__ == "__main__":
    unittest.main()
