param(
    [string]$PythonPath = "",
    [string]$Output = "ai\.local_data\quality_gates\training_runtime_probe_report.json",
    [int]$MatrixSize = 128,
    [int]$MaxMatrixSize = 512,
    [double]$MaxGpuMemoryFraction = 0.20,
    [int]$DirectMlDeviceIndex = -1,
    [string]$DirectMlDeviceNameContains = "",
    [ValidateSet("auto", "cpu", "cuda", "directml")]
    [string]$Backend = "cpu",
    [switch]$UseRocmPython,
    [switch]$RunMatmul,
    [switch]$RequireGpu,
    [switch]$AllowProbeFailure
)

$ErrorActionPreference = "Stop"

if (-not $PythonPath) {
    $localPython = Join-Path (Get-Location) "ai\.local_data\rocm312\Scripts\python.exe"
    $localDirectMlPython = Join-Path (Get-Location) "ai\.local_data\directml312\Scripts\python.exe"
    if ($UseRocmPython -and (Test-Path -LiteralPath $localPython)) {
        $PythonPath = $localPython
    } elseif ($Backend -eq "directml" -and (Test-Path -LiteralPath $localDirectMlPython)) {
        $PythonPath = $localDirectMlPython
    } else {
        $PythonPath = "python"
    }
}

$outputParent = Split-Path -Parent $Output
if ($outputParent) {
    New-Item -ItemType Directory -Force -Path $outputParent | Out-Null
}

$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:NUMEXPR_NUM_THREADS = "1"
$env:TOKENIZERS_PARALLELISM = "false"

$argsList = @(
    "-m", "ai.pipelines.check_training_device",
    "--matrix-size", "$MatrixSize",
    "--max-matrix-size", "$MaxMatrixSize",
    "--max-gpu-memory-fraction", "$MaxGpuMemoryFraction",
    "--backend", $Backend,
    "--output", $Output
)

if ($Backend -eq "directml") {
    if ($DirectMlDeviceIndex -ge 0) {
        $argsList += @("--directml-device-index", "$DirectMlDeviceIndex")
    } else {
        if (-not $DirectMlDeviceNameContains) {
            $DirectMlDeviceNameContains = $env:WEARHOUSE_EXPECTED_GPU_TERMS
        }
        if (-not $DirectMlDeviceNameContains) {
            $DirectMlDeviceNameContains = "9070"
        }
        $argsList += @("--directml-device-name-contains", $DirectMlDeviceNameContains)
    }
}

if ($RunMatmul) {
    $argsList += "--run-matmul"
}
if ($RequireGpu) {
    $argsList += "--require-gpu"
}

& $PythonPath @argsList
if ($LASTEXITCODE -ne 0) {
    $failureReport = [ordered]@{
        torch_available = $false
        mode = "process_failed"
        python_path = $PythonPath
        exit_code = $LASTEXITCODE
        backend = $Backend
        run_matmul = [bool]$RunMatmul
        require_gpu = [bool]$RequireGpu
        use_rocm_python = [bool]$UseRocmPython
        error = "Training runtime probe process exited before producing a successful report."
    }
    $failureReport | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $Output -Encoding UTF8
    if ($AllowProbeFailure) {
        Write-Warning "AI training runtime low-load probe failed but was recorded. See $Output"
        exit 0
    }
    throw "AI training runtime low-load probe failed. See $Output"
}

Write-Host "AI training runtime low-load probe completed."
Write-Host "Report: $Output"
