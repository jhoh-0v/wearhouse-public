param(
    [string] $PythonPath = "",
    [string] $DirectMlPythonPath = "",
    [string] $OutputDir = "ai\.local_data\quality_gates",
    [string] $ActualPhotoManifestPath = "",
    [string] $ActualPhotoUploadResultsPath = "",
    [string] $ActualPhotoVirtualTryOnArtifactPath = "",
    [switch] $BuildFashionProductActualPhotoManifest,
    [switch] $BuildLocalActualPhotoUploadResults,
    [switch] $BuildLocalActualPhotoVirtualTryOnArtifact,
    [switch] $RequireActualPhotoVirtualTryOnArtifact,
    [int] $FashionProductSamplesPerCategory = 5,
    [int] $FashionProductMaxScanRows = 60000,
    [switch] $AllowFashionProductUndercoverage,
    [switch] $RunDirectMlProbe,
    [switch] $RunDirectMlMatmul,
    [int] $DirectMlMatrixSize = 64,
    [int] $DirectMlMaxMatrixSize = 128,
    [switch] $SkipPytest
)

$ErrorActionPreference = "Stop"

if (-not $PythonPath) {
    $PythonPath = "python"
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")

$env:WEARHOUSE_AI_DEVICE = "cpu"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:NUMEXPR_NUM_THREADS = "1"
$env:TOKENIZERS_PARALLELISM = "false"

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$scorecardPath = "ai\tests\fixtures\recommendation_scorecard_cases.json"
$scorecardReport = Join-Path $OutputDir "recommendation_scorecard_report.json"
$robustnessReport = Join-Path $OutputDir "recommendation_robustness_report.json"
$virtualTryOnPreparationReport = Join-Path $OutputDir "virtual_tryon_preparation_report.json"
$localClosetSmokeReport = Join-Path $OutputDir "local_closet_ai_smoke_report.json"
$fashionProductActualPhotoManifest = Join-Path $OutputDir "fashion_product_actual_photo_manifest.json"
$fashionProductActualPhotoImageRoot = Join-Path $OutputDir "fashion_product_actual_photo_images"
$localPrecisionActualPhotoUploadResults = Join-Path $OutputDir "local_precision_upload_results.json"
$localActualPhotoVirtualTryOnArtifact = Join-Path $OutputDir "local_actual_photo_virtual_tryon_artifact.jpg"
$localActualPhotoVirtualTryOnArtifactReport = Join-Path $OutputDir "local_actual_photo_virtual_tryon_artifact_report.json"
$actualPhotoSmokeReport = Join-Path $OutputDir "actual_photo_ai_smoke_report.json"
$actualPhotoProviderDispatchManifest = Join-Path $OutputDir "actual_photo_provider_dispatch_manifest.json"
$personWornReadinessReport = Join-Path $OutputDir "person_worn_combined_readiness_report.json"
$aiReadinessReport = Join-Path $OutputDir "ai_quality_readiness_report.json"
$serviceGradeReadinessReport = Join-Path $OutputDir "ai_service_grade_readiness_report.json"
$windowsGpuVisibilityReport = Join-Path $OutputDir "windows_gpu_visibility_report.json"
$trainingRuntimeCpuReport = Join-Path $OutputDir "training_runtime_cpu_probe_report.json"
$trainingRuntimeDirectmlReport = Join-Path $OutputDir "training_runtime_directml_probe_report.json"
$trainingRuntimeDirectmlMatmulReport = Join-Path $OutputDir "training_runtime_directml_low_load_matmul_report.json"
$providerSmokeReport = Join-Path $OutputDir "fresh_provider_ai_smoke_report.json"
$providerSmokeDryRunReport = Join-Path $OutputDir "fresh_provider_ai_smoke_dry_run_report.json"
$qualityGateFailed = $false
$actualPhotoSmokeReportFresh = $false

function Get-JsonReportMode {
    param([string]$Path)

    if (-not (Test-Path -LiteralPath $Path)) {
        return ""
    }
    try {
        $report = Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json
        $mode = [string]$report.mode
        if (-not $mode -and $report.PSObject.Properties.Name -contains "plan") {
            $mode = [string]$report.plan.mode
        }
        return $mode
    } catch {
        return ""
    }
}

function Get-NewestExistingReportPath {
    param([string[]]$Paths)

    $existing = @($Paths | Where-Object { Test-Path -LiteralPath $_ })
    if ($existing.Count -eq 0) {
        return ""
    }
    @($existing | Sort-Object { (Get-Item -LiteralPath $_).LastWriteTimeUtc } -Descending)[0]
}

Write-Host "Running recommendation scorecard gate..."
& $PythonPath -m ai.pipelines.evaluate_recommendation_scenarios $scorecardPath | Set-Content -Path $scorecardReport -Encoding UTF8
if ($LASTEXITCODE -ne 0) {
    throw "Recommendation scorecard gate failed. See $scorecardReport"
}

Write-Host "Running recommendation robustness report..."
& $PythonPath -m ai.pipelines.evaluate_recommendation_robustness $scorecardPath | Set-Content -Path $robustnessReport -Encoding UTF8
if ($LASTEXITCODE -ne 0) {
    throw "Recommendation robustness report failed. See $robustnessReport"
}

Write-Host "Running virtual try-on preparation readiness report..."
& $PythonPath -m ai.pipelines.evaluate_virtual_tryon_preparation_quality --output $virtualTryOnPreparationReport | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "Virtual try-on preparation report failed. See $virtualTryOnPreparationReport"
}

Write-Host "Running local closet-shaped AI smoke report..."
& $PythonPath -m ai.pipelines.evaluate_local_closet_ai_smoke --output $localClosetSmokeReport | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "Local closet-shaped AI smoke report failed. See $localClosetSmokeReport"
}

if (-not $ActualPhotoManifestPath) {
    $ActualPhotoManifestPath = $env:WEARHOUSE_ACTUAL_PHOTO_MANIFEST
}
if (-not $ActualPhotoUploadResultsPath) {
    $ActualPhotoUploadResultsPath = $env:WEARHOUSE_ACTUAL_PHOTO_UPLOAD_RESULTS
}
if (-not $ActualPhotoVirtualTryOnArtifactPath) {
    $ActualPhotoVirtualTryOnArtifactPath = $env:WEARHOUSE_ACTUAL_PHOTO_VIRTUAL_TRYON_ARTIFACT
}

if ($BuildFashionProductActualPhotoManifest -and -not $ActualPhotoManifestPath) {
    Write-Host "Building fashion-product actual-photo manifest..."
    $manifestArgs = @(
        "-m", "ai.pipelines.build_fashion_product_actual_photo_manifest",
        "--output", $fashionProductActualPhotoManifest,
        "--image-root", $fashionProductActualPhotoImageRoot,
        "--samples-per-category", $FashionProductSamplesPerCategory,
        "--max-scan-rows", $FashionProductMaxScanRows
    )
    if ($AllowFashionProductUndercoverage) {
        $manifestArgs += "--allow-undercoverage"
    }
    & $PythonPath @manifestArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Fashion-product actual-photo manifest generation failed. See $fashionProductActualPhotoManifest"
    }
    $ActualPhotoManifestPath = $fashionProductActualPhotoManifest
}

if ($BuildLocalActualPhotoUploadResults -and $ActualPhotoManifestPath) {
    if (-not (Test-Path -LiteralPath $ActualPhotoManifestPath)) {
        throw "Actual-photo manifest does not exist: $ActualPhotoManifestPath"
    }
    Write-Host "Building local precision actual-photo upload-results report..."
    & $PythonPath -m ai.pipelines.build_actual_photo_local_upload_results `
        --manifest $ActualPhotoManifestPath `
        --output $localPrecisionActualPhotoUploadResults | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Local precision actual-photo upload-results generation failed. See $localPrecisionActualPhotoUploadResults"
    }
    $ActualPhotoUploadResultsPath = $localPrecisionActualPhotoUploadResults
}

if ($BuildLocalActualPhotoVirtualTryOnArtifact -and $ActualPhotoManifestPath -and $ActualPhotoUploadResultsPath) {
    Write-Host "Building local actual-photo virtual try-on QA artifact..."
    & $PythonPath -m ai.pipelines.build_actual_photo_tryon_artifact `
        --manifest $ActualPhotoManifestPath `
        --upload-results $ActualPhotoUploadResultsPath `
        --output $localActualPhotoVirtualTryOnArtifact `
        --report $localActualPhotoVirtualTryOnArtifactReport | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Local actual-photo virtual try-on QA artifact build failed. See $localActualPhotoVirtualTryOnArtifactReport"
    }
    $ActualPhotoVirtualTryOnArtifactPath = $localActualPhotoVirtualTryOnArtifact
    $RequireActualPhotoVirtualTryOnArtifact = $true
}

$hasActualPhotoInputs = $ActualPhotoManifestPath `
    -and $ActualPhotoUploadResultsPath `
    -and (Test-Path -LiteralPath $ActualPhotoManifestPath) `
    -and (Test-Path -LiteralPath $ActualPhotoUploadResultsPath)
if ($hasActualPhotoInputs) {
    Write-Host "Running actual-photo AI smoke report..."
    $actualPhotoArgs = @(
        "-m", "ai.pipelines.evaluate_actual_photo_ai_smoke",
        "--manifest", $ActualPhotoManifestPath,
        "--upload-results", $ActualPhotoUploadResultsPath,
        "--output", $actualPhotoSmokeReport
    )
    if ($ActualPhotoVirtualTryOnArtifactPath) {
        $actualPhotoArgs += @("--virtual-tryon-artifact", $ActualPhotoVirtualTryOnArtifactPath)
    }
    if ($RequireActualPhotoVirtualTryOnArtifact) {
        $actualPhotoArgs += "--require-virtual-tryon-artifact"
    }
    $actualPhotoArgs += "--allow-fail"
    & $PythonPath @actualPhotoArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Actual-photo AI smoke report failed to run. See $actualPhotoSmokeReport"
    }
    $actualPhotoSmokeReportFresh = $true

    Write-Host "Writing actual-photo provider dispatch manifest..."
    & $PythonPath -m ai.pipelines.build_actual_photo_provider_dispatch_manifest `
        --actual-photo-smoke-report $actualPhotoSmokeReport `
        --source-manifest $ActualPhotoManifestPath `
        --output $actualPhotoProviderDispatchManifest `
        --allow-fail | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Actual-photo provider dispatch manifest failed to run. See $actualPhotoProviderDispatchManifest"
    }
}

if (-not $SkipPytest) {
    Write-Host "Running focused AI quality tests..."
    & $PythonPath -m pytest `
        ai/tests/test_evaluate_recommendation_scenarios.py `
        ai/tests/test_evaluate_recommendation_robustness.py `
        ai/tests/test_recommendation_scorecard_fixture.py `
        ai/tests/test_virtual_tryon_garment_extraction.py `
        ai/tests/test_garment_preparation.py `
        ai/tests/test_evaluate_virtual_tryon_preparation_quality.py `
        ai/tests/test_evaluate_local_closet_ai_smoke.py `
        ai/tests/test_evaluate_actual_photo_ai_smoke.py `
        ai/tests/test_evaluate_actual_photo_crop_readiness.py `
        ai/tests/test_build_actual_photo_local_upload_results.py `
        ai/tests/test_build_actual_photo_tryon_artifact.py `
        ai/tests/test_build_actual_photo_provider_dispatch_manifest.py `
        ai/tests/test_precision_clothing_analysis.py `
        ai/tests/test_collect_open_images_boots_candidates.py `
        ai/tests/test_check_training_device.py `
        ai/tests/test_diagnose_rocm_runtime.py `
        ai/tests/test_diagnose_windows_gpu_visibility.py `
        ai/tests/test_ai_quality_gate_scripts.py `
        ai/tests/test_summarize_person_worn_readiness.py `
        ai/tests/test_summarize_ai_quality_readiness.py `
        ai/tests/test_summarize_ai_service_grade_readiness.py `
        ai/tests/test_smoke_ai_provider_fresh_script.py
    if ($LASTEXITCODE -ne 0) {
        throw "Focused AI quality tests failed."
    }
}

$fashionpediaPersonWornReport = "ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_release_gate_cpu_tuned_diagnostic_report.json"
$legacyFashionpediaPersonWornReport = "ai\.local_data\fashionpedia\fashionpedia_person_worn_detection_release_gate_cpu_tuned_report.json"
$openImagesBootsValidationReport = "ai\.local_data\open_images\open_images_boots_person_worn_detection_crop_refined_multiscale_diagnostic_report.json"
$legacyOpenImagesBootsValidationReport = "ai\.local_data\open_images\open_images_boots_person_worn_detection_crop_refined_multiscale_report.json"
$openImagesBootsTestReport = "ai\.local_data\open_images\test-boots-person-worn-detection-crop-refined-diagnostic-report.json"
$legacyOpenImagesBootsTestReport = "ai\.local_data\open_images\test-boots-person-worn-detection-crop-refined-report.json"
if ((-not (Test-Path -LiteralPath $fashionpediaPersonWornReport)) -and (Test-Path -LiteralPath $legacyFashionpediaPersonWornReport)) {
    $fashionpediaPersonWornReport = $legacyFashionpediaPersonWornReport
}
if ((-not (Test-Path -LiteralPath $openImagesBootsValidationReport)) -and (Test-Path -LiteralPath $legacyOpenImagesBootsValidationReport)) {
    $openImagesBootsValidationReport = $legacyOpenImagesBootsValidationReport
}
if ((-not (Test-Path -LiteralPath $openImagesBootsTestReport)) -and (Test-Path -LiteralPath $legacyOpenImagesBootsTestReport)) {
    $openImagesBootsTestReport = $legacyOpenImagesBootsTestReport
}
if ((Test-Path -LiteralPath $fashionpediaPersonWornReport) -and (Test-Path -LiteralPath $openImagesBootsValidationReport)) {
    Write-Host "Writing combined person-worn readiness report..."
    $summaryArgs = @(
        "-m", "ai.pipelines.summarize_person_worn_readiness",
        "--report", "fashionpedia=$fashionpediaPersonWornReport",
        "--report", "open_images_boots_validation=$openImagesBootsValidationReport",
        "--output", $personWornReadinessReport,
        "--allow-fail"
    )
    if (Test-Path -LiteralPath $openImagesBootsTestReport) {
        $summaryArgs += @("--report", "open_images_boots_test=$openImagesBootsTestReport")
    }
    & $PythonPath @summaryArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Combined person-worn readiness summary failed. See $personWornReadinessReport"
    }
}

if ((Test-Path -LiteralPath $personWornReadinessReport) `
    -and (Test-Path -LiteralPath $scorecardReport) `
    -and (Test-Path -LiteralPath $robustnessReport) `
    -and (Test-Path -LiteralPath $virtualTryOnPreparationReport) `
    -and (Test-Path -LiteralPath $localClosetSmokeReport)) {
    Write-Host "Writing combined AI quality readiness report..."
    $summaryArgs = @(
        "-m", "ai.pipelines.summarize_ai_quality_readiness",
        "--person-worn-report", $personWornReadinessReport,
        "--recommendation-scorecard-report", $scorecardReport,
        "--recommendation-robustness-report", $robustnessReport,
        "--virtual-tryon-preparation-report", $virtualTryOnPreparationReport,
        "--local-closet-smoke-report", $localClosetSmokeReport,
        "--output", $aiReadinessReport
    )
    if ($actualPhotoSmokeReportFresh -and (Test-Path -LiteralPath $actualPhotoSmokeReport)) {
        $summaryArgs += @("--actual-photo-smoke-report", $actualPhotoSmokeReport)
    }
    $summaryArgs += "--allow-fail"
    & $PythonPath @summaryArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Combined AI quality readiness summary failed to run. See $aiReadinessReport"
    }
    $aiReadiness = Get-Content -LiteralPath $aiReadinessReport -Raw | ConvertFrom-Json
    if (-not [bool]$aiReadiness.passed) {
        $qualityGateFailed = $true
    }
}

if ($ActualPhotoManifestPath -and (Test-Path -LiteralPath $ActualPhotoManifestPath)) {
    Write-Host "Writing fresh provider smoke dry-run plan..."
    $smokeScript = Join-Path $repoRoot "scripts\smoke_ai_provider_fresh.ps1"
    $powerShellExecutable = if ($PSVersionTable.PSEdition -eq "Core") { "pwsh" } else { "powershell.exe" }
    & $powerShellExecutable -NoProfile -ExecutionPolicy Bypass -File $smokeScript `
        -ImageManifestPath $ActualPhotoManifestPath `
        -ProviderDispatchManifestPath $actualPhotoProviderDispatchManifest `
        -MaxUploadItems 4 `
        -IncludeVirtualTryOn `
        -Output $providerSmokeDryRunReport | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Fresh provider smoke dry-run plan failed. See $providerSmokeDryRunReport"
    }
}

if (Test-Path -LiteralPath $aiReadinessReport) {
    $trainingProbeScript = Join-Path $repoRoot "scripts\check_ai_training_runtime_low_load.ps1"

    Write-Host "Writing CPU training runtime probe report..."
    & $trainingProbeScript `
        -PythonPath $PythonPath `
        -Backend cpu `
        -Output $trainingRuntimeCpuReport `
        -AllowProbeFailure | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "CPU training runtime probe failed to run. See $trainingRuntimeCpuReport"
    }

    if ($RunDirectMlProbe -or $RunDirectMlMatmul) {
        if (-not $DirectMlPythonPath) {
            $localDirectMlPython = Join-Path $repoRoot "ai\.local_data\directml312\Scripts\python.exe"
            if (Test-Path -LiteralPath $localDirectMlPython) {
                $DirectMlPythonPath = $localDirectMlPython
            } else {
                $DirectMlPythonPath = $PythonPath
            }
        }

        Write-Host "Writing DirectML training runtime probe report..."
        & $trainingProbeScript `
            -PythonPath $DirectMlPythonPath `
            -Backend directml `
            -Output $trainingRuntimeDirectmlReport `
            -AllowProbeFailure | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "DirectML training runtime probe failed to run. See $trainingRuntimeDirectmlReport"
        }

        if ($RunDirectMlMatmul) {
            Write-Host "Writing DirectML low-load matmul report..."
            & $trainingProbeScript `
                -PythonPath $DirectMlPythonPath `
                -Backend directml `
                -RunMatmul `
                -MatrixSize $DirectMlMatrixSize `
                -MaxMatrixSize $DirectMlMaxMatrixSize `
                -Output $trainingRuntimeDirectmlMatmulReport `
                -AllowProbeFailure | Out-Null
            if ($LASTEXITCODE -ne 0) {
                throw "DirectML low-load matmul probe failed to run. See $trainingRuntimeDirectmlMatmulReport"
            }
        }

        if (Test-Path -LiteralPath $trainingRuntimeDirectmlReport) {
            Write-Host "Writing Windows GPU visibility report..."
            & $PythonPath -m ai.pipelines.diagnose_windows_gpu_visibility `
                --training-runtime-report $trainingRuntimeDirectmlReport `
                --output $windowsGpuVisibilityReport `
                --allow-fail | Out-Null
        }
        if ($LASTEXITCODE -ne 0) {
            throw "Windows GPU visibility diagnostic failed to run. See $windowsGpuVisibilityReport"
        }
    }

    Write-Host "Writing service-grade AI readiness report..."
    $rocmRuntimeReport = Join-Path $OutputDir "rocm_runtime_diagnostic_report.json"
    $serviceArgs = @(
        "-m", "ai.pipelines.summarize_ai_service_grade_readiness",
        "--ai-quality-report", $aiReadinessReport,
        "--output", $serviceGradeReadinessReport,
        "--allow-fail"
    )
    $providerSmokeEvidencePath = Get-NewestExistingReportPath -Paths @($providerSmokeReport, $providerSmokeDryRunReport)
    if ($providerSmokeEvidencePath) {
        $serviceArgs += @("--provider-smoke-report", $providerSmokeEvidencePath)
    }
    if ($RunDirectMlMatmul -and (Test-Path -LiteralPath $trainingRuntimeDirectmlMatmulReport)) {
        $serviceArgs += @("--training-runtime-report", $trainingRuntimeDirectmlMatmulReport)
    } elseif (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $trainingRuntimeDirectmlReport)) {
        $serviceArgs += @("--training-runtime-report", $trainingRuntimeDirectmlReport)
    } elseif (Test-Path -LiteralPath $trainingRuntimeCpuReport) {
        $serviceArgs += @("--training-runtime-report", $trainingRuntimeCpuReport)
    }
    if (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $rocmRuntimeReport)) {
        $serviceArgs += @("--rocm-runtime-report", $rocmRuntimeReport)
    }
    if (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $windowsGpuVisibilityReport)) {
        $serviceArgs += @("--windows-gpu-visibility-report", $windowsGpuVisibilityReport)
    }
    & $PythonPath @serviceArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Service-grade AI readiness summary failed to run. See $serviceGradeReadinessReport"
    }
}

Write-Host "AI quality gate reports written."
Write-Host "Scorecard report: $scorecardReport"
Write-Host "Robustness report: $robustnessReport"
Write-Host "Virtual try-on preparation report: $virtualTryOnPreparationReport"
Write-Host "Local closet-shaped AI smoke report: $localClosetSmokeReport"
if ($actualPhotoSmokeReportFresh -and (Test-Path -LiteralPath $actualPhotoSmokeReport)) {
    Write-Host "Actual-photo AI smoke report: $actualPhotoSmokeReport"
}
if ($actualPhotoSmokeReportFresh -and (Test-Path -LiteralPath $actualPhotoProviderDispatchManifest)) {
    Write-Host "Actual-photo provider dispatch manifest: $actualPhotoProviderDispatchManifest"
}
if (Test-Path -LiteralPath $localPrecisionActualPhotoUploadResults) {
    Write-Host "Local precision actual-photo upload-results report: $localPrecisionActualPhotoUploadResults"
}
if ($BuildLocalActualPhotoVirtualTryOnArtifact -and (Test-Path -LiteralPath $localActualPhotoVirtualTryOnArtifact)) {
    Write-Host "Local actual-photo virtual try-on QA artifact: $localActualPhotoVirtualTryOnArtifact"
}
if ($BuildLocalActualPhotoVirtualTryOnArtifact -and (Test-Path -LiteralPath $localActualPhotoVirtualTryOnArtifactReport)) {
    Write-Host "Local actual-photo virtual try-on QA artifact report: $localActualPhotoVirtualTryOnArtifactReport"
}
if (Test-Path -LiteralPath $personWornReadinessReport) {
    Write-Host "Person-worn readiness report: $personWornReadinessReport"
}
if (Test-Path -LiteralPath $aiReadinessReport) {
    Write-Host "AI quality readiness report: $aiReadinessReport"
}
if (Test-Path -LiteralPath $serviceGradeReadinessReport) {
    Write-Host "Service-grade AI readiness report: $serviceGradeReadinessReport"
}
if (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $windowsGpuVisibilityReport)) {
    Write-Host "Windows GPU visibility report: $windowsGpuVisibilityReport"
}
if (($RunDirectMlProbe -or $RunDirectMlMatmul) -and (Test-Path -LiteralPath $trainingRuntimeDirectmlReport)) {
    Write-Host "DirectML training runtime probe report: $trainingRuntimeDirectmlReport"
}
if ($RunDirectMlMatmul -and (Test-Path -LiteralPath $trainingRuntimeDirectmlMatmulReport)) {
    Write-Host "DirectML low-load matmul report: $trainingRuntimeDirectmlMatmulReport"
}
if (Test-Path -LiteralPath $providerSmokeDryRunReport) {
    Write-Host "Fresh provider smoke dry-run report: $providerSmokeDryRunReport"
}
if ($qualityGateFailed) {
    throw "AI quality readiness report did not pass. See $aiReadinessReport"
}
Write-Host "AI quality gates completed."
