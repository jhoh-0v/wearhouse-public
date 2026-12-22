from __future__ import annotations

import unittest
from pathlib import Path


class AiQualityGateScriptTest(unittest.TestCase):
    def test_directml_backend_autoselects_local_directml_python(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        script = (repo_root / "scripts" / "check_ai_training_runtime_low_load.ps1").read_text(encoding="utf-8")

        self.assertIn('[string]$Backend = "cpu"', script)
        self.assertIn("ai\\.local_data\\directml312\\Scripts\\python.exe", script)
        self.assertIn('$Backend -eq "directml"', script)
        self.assertIn("$PythonPath = $localDirectMlPython", script)

    def test_quality_gate_defaults_to_cpu_probe_and_keeps_directml_opt_in(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        script = (repo_root / "scripts" / "evaluate_ai_quality_gates_low_load.ps1").read_text(encoding="utf-8")

        self.assertIn("[switch] $RunDirectMlProbe", script)
        self.assertIn("[switch] $RunDirectMlMatmul", script)
        self.assertIn("[switch] $BuildLocalActualPhotoVirtualTryOnArtifact", script)
        self.assertIn("training_runtime_cpu_probe_report.json", script)
        self.assertIn("training_runtime_directml_probe_report.json", script)
        self.assertIn("training_runtime_directml_low_load_matmul_report.json", script)
        self.assertIn("Writing CPU training runtime probe report", script)
        self.assertIn("Writing DirectML training runtime probe report", script)
        self.assertIn("Writing DirectML low-load matmul report", script)
        self.assertIn("-Backend cpu", script)
        self.assertIn("if ($RunDirectMlProbe -or $RunDirectMlMatmul)", script)
        self.assertIn('if (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $rocmRuntimeReport))', script)
        self.assertIn('if (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $windowsGpuVisibilityReport))', script)
        self.assertIn("$actualPhotoSmokeReportFresh = $false", script)
        self.assertIn("$actualPhotoSmokeReportFresh = $true", script)
        self.assertIn("$actualPhotoSmokeReportFresh -and (Test-Path -LiteralPath $actualPhotoSmokeReport)", script)
        self.assertIn("ai.pipelines.build_actual_photo_tryon_artifact", script)
        self.assertIn("local_actual_photo_virtual_tryon_artifact.jpg", script)
        self.assertIn("test_evaluate_actual_photo_crop_readiness.py", script)
        self.assertIn("test_build_actual_photo_tryon_artifact.py", script)
        self.assertIn("ai.pipelines.build_actual_photo_provider_dispatch_manifest", script)
        self.assertIn("actual_photo_provider_dispatch_manifest.json", script)
        self.assertIn("test_build_actual_photo_provider_dispatch_manifest.py", script)
        self.assertIn("-ProviderDispatchManifestPath $actualPhotoProviderDispatchManifest", script)
        self.assertIn("function Get-JsonReportMode", script)
        self.assertIn("function Get-NewestExistingReportPath", script)
        self.assertIn("LastWriteTimeUtc", script)
        self.assertIn(
            "$providerSmokeEvidencePath = Get-NewestExistingReportPath -Paths @($providerSmokeReport, $providerSmokeDryRunReport)",
            script,
        )
        self.assertIn('$serviceArgs += @("--provider-smoke-report", $providerSmokeEvidencePath)', script)
        self.assertIn("[switch] $BuildFashionProductActualPhotoManifest", script)
        self.assertIn("ai.pipelines.build_fashion_product_actual_photo_manifest", script)
        self.assertIn("fashion_product_actual_photo_manifest.json", script)


if __name__ == "__main__":
    unittest.main()
