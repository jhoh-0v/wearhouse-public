from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


class FreshProviderSmokeScriptTest(unittest.TestCase):
    def test_paid_tryon_smoke_records_visual_metrics_without_storage_url(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        script = (repo_root / "scripts" / "smoke_ai_provider_fresh.ps1").read_text(encoding="utf-8")

        self.assertIn("function Get-VirtualTryOnImageQuality", script)
        self.assertIn("visual_quality", script)
        self.assertIn("unique_color_count_64px", script)
        self.assertIn("channel_stddev", script)
        self.assertIn("visual_quality_low_detail", script)
        self.assertIn("has_storage_url", script)
        self.assertIn("has_image_url = -not [string]::IsNullOrWhiteSpace([string]$upload.data.image_url)", script)
        self.assertNotIn("image_url = $upload.data.image_url", script)
        self.assertNotIn("storage_url = $virtualTryOn.data.storage_url", script)
        self.assertIn("image_selection_source = Get-ImageSelectionSource -Rows $imageRows", script)
        self.assertIn("selected_images = Get-SelectedImageEvidence -Rows $imageRows", script)
        self.assertIn("selection_source = $row.selection_source", script)
        self.assertIn("source_filename = [System.IO.Path]::GetFileName($row.file)", script)
        self.assertIn("function Get-ExistingClosetItemIds", script)
        self.assertIn("GET /closet/items to isolate pre-existing clothing item IDs", script)
        self.assertIn("$recommendationBody.excluded_item_ids = @($existingClothingItemIds)", script)
        self.assertIn("recommendation_candidate_isolation", script)

    def test_dry_run_does_not_leak_expected_category_into_upload_title(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            categories = ["top", "bottom", "outerwear", "boots"]
            items = []
            for index, category in enumerate(categories, start=1):
                image_path = temp_dir / f"{category}_actual_{index:03d}.jpg"
                image_path.write_bytes(b"not-a-real-image-needed-for-dry-run")
                items.append({"file": str(image_path), "expected_category": category})

            manifest = temp_dir / "actual-clothing-manifest.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": items}), encoding="utf-8")

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
            )

            self.assertEqual(0, result.returncode, result.stderr or result.stdout)
            report = json.loads(output.read_text(encoding="utf-8-sig"))
            plan = report["plan"]

            self.assertFalse(plan["category_hints_sent"])
            self.assertEqual("neutral_ordinal_without_filename_or_expected_category", plan["upload_title_strategy"])
            self.assertEqual(
                "neutral_ordinal_without_source_filename_or_expected_category",
                plan["upload_filename_strategy"],
            )
            self.assertEqual(categories, plan["coverage"]["selected_categories"])
            self.assertTrue(plan["local_script_env_preflight"]["advisory_only"])
            for index, image in enumerate(plan["selected_images"], start=1):
                upload_title = image["upload_title"]
                upload_filename = image["upload_filename"]
                self.assertEqual(f"fresh_provider_smoke_item_{index:02d}", upload_title)
                self.assertEqual(f"fresh_provider_smoke_item_{index:02d}.jpg", upload_filename)
                self.assertNotIn(image["filename"], upload_title)
                self.assertNotIn(image["filename"], upload_filename)
                self.assertNotIn("expected_", upload_title)
                self.assertNotIn("expected_", upload_filename)
                self.assertNotIn(image["expected_category"], upload_title)
                self.assertNotIn(image["expected_category"], upload_filename)

    def test_dry_run_records_local_provider_preflight_without_secret_values(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            categories = ["top", "bottom", "outerwear", "boots"]
            items = []
            for index, category in enumerate(categories, start=1):
                image_path = temp_dir / f"{category}_actual_{index:03d}.jpg"
                image_path.write_bytes(b"not-a-real-image-needed-for-dry-run")
                items.append({"file": str(image_path), "expected_category": category})

            manifest = temp_dir / "actual-clothing-manifest.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": items}), encoding="utf-8")
            env = os.environ.copy()
            for key in (
                "OPENAI_API_KEY",
                "CLOTHING_ANALYSIS_OPENAI_API_KEY",
                "VIRTUAL_TRY_ON_OPENAI_API_KEY",
            ):
                env.pop(key, None)
            env["CLOTHING_ANALYSIS_PROVIDER"] = "openai"
            env["RECOMMENDATION_AI_PROVIDER"] = "openai"
            env["VIRTUAL_TRY_ON_GENERATION_PROVIDER"] = "openai"
            env["VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY"] = "standard"
            env["VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY"] = "low"

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
                env=env,
            )

            self.assertEqual(0, result.returncode, result.stderr or result.stdout)
            report_text = output.read_text(encoding="utf-8-sig")
            report = json.loads(report_text)
            preflight = report["plan"]["local_script_env_preflight"]
            warning_codes = {finding["code"] for finding in report["findings"]}

            self.assertTrue(preflight["advisory_only"])
            self.assertEqual("openai", preflight["configured_providers"]["clothing_analysis"])
            self.assertFalse(preflight["provider_keys_present"]["openai"])
            self.assertFalse(preflight["provider_keys_present"]["clothing_analysis_openai"])
            self.assertFalse(preflight["provider_keys_present"]["virtual_tryon_openai"])
            self.assertEqual("standard", preflight["openai_configuration"]["virtual_tryon_image_quality"])
            self.assertIn(
                "fresh_provider_smoke_preflight_clothing_analysis_openai_key_missing",
                warning_codes,
            )
            self.assertIn("fresh_provider_smoke_preflight_recommendation_openai_key_missing", warning_codes)
            self.assertIn("fresh_provider_smoke_preflight_virtual_tryon_openai_key_missing", warning_codes)
            self.assertIn("fresh_provider_smoke_preflight_virtual_tryon_openai_quality_not_high", warning_codes)
            self.assertNotIn("sk-", report_text)
            self.assertNotIn("secret", report_text.lower())

    def test_dry_run_warns_when_expected_paid_providers_are_not_configured(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            categories = ["top", "bottom", "outerwear", "boots"]
            items = []
            for index, category in enumerate(categories, start=1):
                image_path = temp_dir / f"{category}_actual_{index:03d}.jpg"
                image_path.write_bytes(b"not-a-real-image-needed-for-dry-run")
                items.append({"file": str(image_path), "expected_category": category})

            manifest = temp_dir / "actual-clothing-manifest.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": items}), encoding="utf-8")
            env = os.environ.copy()
            env["CLOTHING_ANALYSIS_PROVIDER"] = "local"
            env["RECOMMENDATION_AI_PROVIDER"] = "local"
            env["VIRTUAL_TRY_ON_GENERATION_PROVIDER"] = "local"

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
                env=env,
            )

            self.assertEqual(0, result.returncode, result.stderr or result.stdout)
            report = json.loads(output.read_text(encoding="utf-8-sig"))
            preflight = report["plan"]["local_script_env_preflight"]
            warning_codes = {finding["code"] for finding in report["findings"]}

            self.assertEqual("local", preflight["configured_providers"]["clothing_analysis"])
            self.assertEqual("openai", preflight["expected_providers"]["clothing_analysis"])
            self.assertIn("clothing_analysis_provider_not_openai", preflight["warnings"])
            self.assertIn("recommendation_provider_not_openai", preflight["warnings"])
            self.assertIn("virtual_tryon_provider_not_openai", preflight["warnings"])
            self.assertIn("fresh_provider_smoke_preflight_clothing_analysis_provider_not_openai", warning_codes)
            self.assertIn("fresh_provider_smoke_preflight_recommendation_provider_not_openai", warning_codes)
            self.assertIn("fresh_provider_smoke_preflight_virtual_tryon_provider_not_openai", warning_codes)

    def test_dry_run_rejects_selected_crop_blocked_image_before_paid_calls(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            categories = ["top", "bottom", "outerwear", "boots"]
            items = []
            crop_rows = []
            for index, category in enumerate(categories, start=1):
                image_path = temp_dir / f"actual_{category}_{index:03d}.jpg"
                image_path.write_bytes(b"not-a-real-image-needed-for-dry-run")
                items.append({"file": str(image_path), "expected_category": category})
                readiness = "blocked" if category == "boots" else "ready"
                crop_rows.append(
                    {
                        "filename": image_path.name,
                        "category": category,
                        "readiness": readiness,
                        "blocking_reasons": ["footwear_crop_too_shallow"] if readiness == "blocked" else [],
                        "recommended_actions": [
                            "ask_user_for_full_footwear_reference_preserving_shaft_height"
                        ]
                        if readiness == "blocked"
                        else ["send_to_provider"],
                    }
                )

            manifest = temp_dir / "actual-clothing-manifest.json"
            smoke_report = temp_dir / "actual-photo-smoke.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": items}), encoding="utf-8")
            smoke_report.write_text(
                json.dumps({"crop_readiness": {"rows": crop_rows}}),
                encoding="utf-8",
            )

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-ActualPhotoSmokeReportPath",
                    str(smoke_report),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
            )

            self.assertEqual(1, result.returncode, result.stderr or result.stdout)
            report = json.loads(output.read_text(encoding="utf-8-sig"))
            validation = report["plan"]["crop_readiness_validation"]
            finding_codes = {finding["code"] for finding in report["findings"]}

            self.assertFalse(report["passed"])
            self.assertTrue(validation["checked"])
            self.assertFalse(validation["passed"])
            self.assertEqual(1, validation["blocked_selected"])
            self.assertEqual("actual_boots_004.jpg", validation["blocked_selected_images"][0]["filename"])
            self.assertIn("fresh_provider_smoke_crop_readiness_blocked", finding_codes)

    def test_dry_run_prefers_ready_crop_candidate_over_blocked_first_manifest_item(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            item_specs = [
                ("top", "blocked_top_first.jpg", "blocked"),
                ("top", "ready_top_second.jpg", "ready"),
                ("bottom", "ready_bottom.jpg", "ready"),
                ("outerwear", "ready_outerwear.jpg", "ready"),
                ("boots", "ready_boots.jpg", "ready"),
            ]
            items = []
            crop_rows = []
            for category, filename, readiness in item_specs:
                image_path = temp_dir / filename
                image_path.write_bytes(b"not-a-real-image-needed-for-dry-run")
                items.append({"file": str(image_path), "expected_category": category})
                crop_rows.append(
                    {
                        "filename": filename,
                        "category": category,
                        "readiness": readiness,
                        "crop_area_ratio": 0.4,
                        "review_flags": [],
                        "blocking_reasons": ["crop_too_small"] if readiness == "blocked" else [],
                        "recommended_actions": ["manual_recrop_required"] if readiness == "blocked" else ["send_to_provider"],
                    }
                )

            manifest = temp_dir / "actual-clothing-manifest.json"
            smoke_report = temp_dir / "actual-photo-smoke.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": items}), encoding="utf-8")
            smoke_report.write_text(
                json.dumps({"crop_readiness": {"rows": crop_rows}}),
                encoding="utf-8",
            )

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-ActualPhotoSmokeReportPath",
                    str(smoke_report),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
            )

            self.assertEqual(0, result.returncode, result.stderr or result.stdout)
            report = json.loads(output.read_text(encoding="utf-8-sig"))
            selected = report["plan"]["selected_images"]
            crop_selected = report["plan"]["crop_readiness_validation"]["selected_images"]

            self.assertTrue(report["passed"])
            self.assertEqual("ready_top_second.jpg", selected[0]["filename"])
            self.assertEqual("ready_top_second.jpg", crop_selected[0]["filename"])
            self.assertEqual(0, report["plan"]["crop_readiness_validation"]["blocked_selected"])

    def test_dry_run_prefers_provider_dispatch_candidate_over_manual_review_candidate(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            item_specs = [
                ("top", "manual_top_first.jpg", "review", "manual_review_required"),
                ("top", "provider_top_second.jpg", "review", "send_to_provider"),
                ("bottom", "provider_bottom.jpg", "ready", "send_to_provider"),
                ("outerwear", "provider_outerwear.jpg", "ready", "send_to_provider"),
                ("boots", "provider_boots.jpg", "ready", "send_to_provider"),
            ]
            items = []
            crop_rows = []
            for category, filename, readiness, dispatch in item_specs:
                image_path = temp_dir / filename
                image_path.write_bytes(b"not-a-real-image-needed-for-dry-run")
                items.append({"file": str(image_path), "expected_category": category})
                crop_rows.append(
                    {
                        "filename": filename,
                        "category": category,
                        "readiness": readiness,
                        "provider_dispatch": dispatch,
                        "crop_area_ratio": 0.4,
                        "review_flags": ["unknown_quality_flag:manual_alignment_uncertain"]
                        if dispatch == "manual_review_required"
                        else ["low_segmentation_confidence"],
                        "blocking_reasons": [],
                        "recommended_actions": ["manual_review_required"]
                        if dispatch == "manual_review_required"
                        else ["send_to_provider"],
                    }
                )

            manifest = temp_dir / "actual-clothing-manifest.json"
            smoke_report = temp_dir / "actual-photo-smoke.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": items}), encoding="utf-8")
            smoke_report.write_text(
                json.dumps({"crop_readiness": {"rows": crop_rows}}),
                encoding="utf-8",
            )

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-ActualPhotoSmokeReportPath",
                    str(smoke_report),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
            )

            self.assertEqual(0, result.returncode, result.stderr or result.stdout)
            report = json.loads(output.read_text(encoding="utf-8-sig"))
            validation = report["plan"]["crop_readiness_validation"]

            self.assertTrue(report["passed"])
            self.assertEqual("provider_top_second.jpg", report["plan"]["selected_images"][0]["filename"])
            self.assertEqual(4, validation["send_to_provider_selected"])
            self.assertEqual(0, validation["manual_review_required_selected"])

    def test_dry_run_uses_provider_dispatch_manifest_when_provided(self) -> None:
        if os.name != "nt":
            self.skipTest("PowerShell dry-run smoke script is validated on Windows.")

        powershell = shutil.which("powershell.exe") or shutil.which("pwsh")
        if powershell is None:
            self.skipTest("PowerShell executable is not available.")

        repo_root = Path(__file__).resolve().parents[2]
        script = repo_root / "scripts" / "smoke_ai_provider_fresh.ps1"
        with tempfile.TemporaryDirectory() as temp_dir_name:
            temp_dir = Path(temp_dir_name)
            manifest_items = []
            for category in ["top", "bottom", "outerwear", "boots"]:
                image_path = temp_dir / f"manifest_{category}.jpg"
                image_path.write_bytes(b"manifest-image")
                manifest_items.append({"file": str(image_path), "expected_category": category})

            provider_ready = []
            for category in ["top", "bottom", "outerwear", "boots"]:
                image_path = temp_dir / f"dispatch_{category}.jpg"
                image_path.write_bytes(b"dispatch-image")
                provider_ready.append(
                    {
                        "filename": image_path.name,
                        "source_file": str(image_path),
                        "category": category,
                        "provider_dispatch": "send_to_provider",
                        "review_flags": ["low_segmentation_confidence"],
                        "edge_touch_count": 0,
                        "crop_area_ratio": 0.4,
                    }
                )
            worse_top = temp_dir / "dispatch_top_worse.jpg"
            worse_top.write_bytes(b"dispatch-image")
            provider_ready.insert(
                0,
                {
                    "filename": worse_top.name,
                    "source_file": str(worse_top),
                    "category": "top",
                    "provider_dispatch": "send_to_provider",
                    "review_flags": ["low_segmentation_confidence", "crop_touches_source_edge"],
                    "edge_touch_count": 2,
                    "crop_area_ratio": 0.9,
                },
            )

            manifest = temp_dir / "actual-clothing-manifest.json"
            dispatch_manifest = temp_dir / "provider-dispatch.json"
            output = temp_dir / "fresh-provider-smoke.json"
            manifest.write_text(json.dumps({"items": manifest_items}), encoding="utf-8")
            dispatch_manifest.write_text(
                json.dumps(
                    {
                        "summary": {"send_to_provider": 4, "manual_review_required": 0, "blocked": 0},
                        "provider_ready": provider_ready,
                        "manual_review_required": [],
                        "blocked": [],
                    }
                ),
                encoding="utf-8",
            )

            result = subprocess.run(
                [
                    powershell,
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(script),
                    "-ImageManifestPath",
                    str(manifest),
                    "-ProviderDispatchManifestPath",
                    str(dispatch_manifest),
                    "-IncludeVirtualTryOn",
                    "-Output",
                    str(output),
                ],
                cwd=repo_root,
                text=True,
                capture_output=True,
                timeout=30,
            )

            self.assertEqual(0, result.returncode, result.stderr or result.stdout)
            report = json.loads(output.read_text(encoding="utf-8-sig"))
            selected = report["plan"]["selected_images"]

            self.assertEqual("provider_dispatch_manifest", report["plan"]["image_selection_source"])
            self.assertEqual("dispatch_top.jpg", selected[0]["filename"])
            self.assertEqual("provider_dispatch_manifest", selected[0]["selection_source"])


if __name__ == "__main__":
    unittest.main()
