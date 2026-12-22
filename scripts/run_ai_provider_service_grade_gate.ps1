param(
    [string]$PythonPath = "python",
    [string]$BaseUrl = "https://api.staging.example.invalid/api",
    [string]$Identifier = "",
    [string]$Email = "",
    [string]$Password = "",
    [string]$OutputDir = "ai\.local_data\quality_gates",
    [string]$ImageManifestPath = "",
    [string]$ProviderDispatchManifestPath = "",
    [string]$AiQualityReportPath = "",
    [string]$TrainingRuntimeReportPath = "",
    [int]$MaxUploadItems = 4,
    [switch]$IncludeVirtualTryOn,
    [switch]$AllowPaidProviderCalls
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")

$env:WEARHOUSE_AI_DEVICE = "cpu"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:NUMEXPR_NUM_THREADS = "1"
$env:TOKENIZERS_PARALLELISM = "false"

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

if (-not $ImageManifestPath) {
    $ImageManifestPath = Join-Path $OutputDir "fashion_product_actual_photo_manifest_5x.json"
}
if (-not $ProviderDispatchManifestPath) {
    $ProviderDispatchManifestPath = Join-Path $OutputDir "actual_photo_provider_dispatch_manifest.json"
}
if (-not $AiQualityReportPath) {
    $AiQualityReportPath = Join-Path $OutputDir "ai_quality_readiness_report.json"
}
if (-not $TrainingRuntimeReportPath) {
    $TrainingRuntimeReportPath = Join-Path $OutputDir "training_runtime_cpu_probe_report.json"
}

$providerSmokeReport = Join-Path $OutputDir "fresh_provider_ai_smoke_report.json"
$providerSmokeDryRunReport = Join-Path $OutputDir "fresh_provider_ai_smoke_dry_run_report.json"
$serviceGradeReadinessReport = Join-Path $OutputDir "ai_service_grade_readiness_report.json"
$smokeScript = Join-Path $repoRoot "scripts\smoke_ai_provider_fresh.ps1"
$powerShellExecutable = if ($PSVersionTable.PSEdition -eq "Core") { "pwsh" } else { "powershell.exe" }

if (-not (Test-Path -LiteralPath $ImageManifestPath)) {
    throw "Image manifest does not exist: $ImageManifestPath"
}
if (-not (Test-Path -LiteralPath $ProviderDispatchManifestPath)) {
    throw "Provider dispatch manifest does not exist: $ProviderDispatchManifestPath"
}
if (-not (Test-Path -LiteralPath $AiQualityReportPath)) {
    throw "AI quality report does not exist: $AiQualityReportPath"
}
if (-not (Test-Path -LiteralPath $TrainingRuntimeReportPath)) {
    throw "Training runtime report does not exist: $TrainingRuntimeReportPath"
}

$smokeOutput = if ($AllowPaidProviderCalls) { $providerSmokeReport } else { $providerSmokeDryRunReport }
$smokeArgs = @(
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    $smokeScript,
    "-BaseUrl",
    $BaseUrl,
    "-ImageManifestPath",
    $ImageManifestPath,
    "-ProviderDispatchManifestPath",
    $ProviderDispatchManifestPath,
    "-MaxUploadItems",
    "$MaxUploadItems",
    "-Output",
    $smokeOutput
)
if ($Identifier) {
    $smokeArgs += @("-Identifier", $Identifier)
}
if ($Email) {
    $smokeArgs += @("-Email", $Email)
}
if ($Password) {
    $smokeArgs += @("-Password", $Password)
}
if ($IncludeVirtualTryOn) {
    $smokeArgs += "-IncludeVirtualTryOn"
}
if ($AllowPaidProviderCalls) {
    $smokeArgs += "-AllowPaidProviderCalls"
}

Write-Host "Running fresh provider smoke gate..."
& $powerShellExecutable @smokeArgs
if ($LASTEXITCODE -ne 0 -and $AllowPaidProviderCalls) {
    Write-Warning "Paid provider smoke failed. Service-grade summary will still be regenerated from the failed report."
} elseif ($LASTEXITCODE -ne 0) {
    throw "Fresh provider smoke dry-run failed. See $smokeOutput"
}

$serviceArgs = @(
    "-m",
    "ai.pipelines.summarize_ai_service_grade_readiness",
    "--ai-quality-report",
    $AiQualityReportPath,
    "--provider-smoke-report",
    $smokeOutput,
    "--training-runtime-report",
    $TrainingRuntimeReportPath,
    "--output",
    $serviceGradeReadinessReport,
    "--allow-fail"
)

Write-Host "Writing service-grade AI readiness report..."
& $PythonPath @serviceArgs
if ($LASTEXITCODE -ne 0) {
    throw "Service-grade AI readiness summary failed. See $serviceGradeReadinessReport"
}

$serviceGrade = Get-Content -LiteralPath $serviceGradeReadinessReport -Raw | ConvertFrom-Json

[ordered]@{
    passed = [bool]$serviceGrade.passed
    mode = $(if ($AllowPaidProviderCalls) { "paid_provider_smoke" } else { "dry_run" })
    provider_smoke_report = $smokeOutput
    service_grade_readiness_report = $serviceGradeReadinessReport
    next_actions = @($serviceGrade.next_actions)
} | ConvertTo-Json -Depth 8

if ($AllowPaidProviderCalls -and -not [bool]$serviceGrade.passed) {
    exit 1
}
