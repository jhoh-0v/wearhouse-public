param(
    [string]$PythonPath = "python",
    [string]$TrainingRuntimeReport = "ai\.local_data\quality_gates\training_runtime_directml_probe_report.json",
    [string]$Output = "ai\.local_data\quality_gates\windows_gpu_visibility_report.json",
    [string[]]$ExpectedGpuTerm = @("9070"),
    [int]$TimeoutSeconds = 30,
    [switch]$RequireExpectedGpu,
    [switch]$AllowFail
)

$ErrorActionPreference = "Stop"

$argsList = @(
    "-m", "ai.pipelines.diagnose_windows_gpu_visibility",
    "--timeout-seconds", "$TimeoutSeconds",
    "--output", $Output
)

foreach ($term in $ExpectedGpuTerm) {
    $argsList += @("--expected-gpu-term", $term)
}
if ($TrainingRuntimeReport -and (Test-Path -LiteralPath $TrainingRuntimeReport)) {
    $argsList += @("--training-runtime-report", $TrainingRuntimeReport)
}
if ($RequireExpectedGpu) {
    $argsList += "--require-expected-gpu"
}
if ($AllowFail) {
    $argsList += "--allow-fail"
}

& $PythonPath @argsList
if ($LASTEXITCODE -ne 0) {
    throw "Windows GPU visibility diagnostic failed. See $Output"
}

Write-Host "Windows GPU visibility diagnostic completed."
Write-Host "Report: $Output"
