param(
    [string]$PythonPath = "",
    [string]$RocmPythonPath = "ai\.local_data\rocm312\Scripts\python.exe",
    [string]$Output = "ai\.local_data\quality_gates\rocm_runtime_diagnostic_report.json",
    [string[]]$ExpectedGpuTerm = @("9070"),
    [int]$TimeoutSeconds = 30,
    [switch]$RequireExpectedGpu,
    [switch]$AllowFail
)

$ErrorActionPreference = "Stop"

if (-not $PythonPath) {
    $PythonPath = "python"
}

if (-not (Test-Path -LiteralPath $RocmPythonPath)) {
    throw "ROCm Python path not found: $RocmPythonPath"
}

$argsList = @(
    "-m", "ai.pipelines.diagnose_rocm_runtime",
    "--python-path", $RocmPythonPath,
    "--timeout-seconds", "$TimeoutSeconds",
    "--output", $Output
)

foreach ($term in $ExpectedGpuTerm) {
    $argsList += @("--expected-gpu-term", $term)
}
if ($RequireExpectedGpu) {
    $argsList += "--require-expected-gpu"
}
if ($AllowFail) {
    $argsList += "--allow-fail"
}

& $PythonPath @argsList
if ($LASTEXITCODE -ne 0) {
    throw "ROCm runtime diagnostic failed. See $Output"
}

Write-Host "ROCm runtime diagnostic completed."
Write-Host "Report: $Output"
