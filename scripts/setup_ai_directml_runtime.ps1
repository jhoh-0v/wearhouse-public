param(
    [string]$PythonLauncher = "py",
    [string]$PythonVersion = "3.12",
    [string]$VenvPath = "ai\.local_data\directml312",
    [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"

$pythonExe = Join-Path $VenvPath "Scripts\python.exe"
if (-not (Test-Path -LiteralPath $pythonExe)) {
    & $PythonLauncher "-$PythonVersion" -m venv $VenvPath
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to create DirectML Python environment at $VenvPath"
    }
}

if (-not $SkipInstall) {
    & $pythonExe -m pip install --upgrade pip wheel setuptools
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to upgrade packaging tools in $VenvPath"
    }

    & $pythonExe -m pip install --no-cache-dir torch-directml
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to install torch-directml in $VenvPath"
    }
}

Write-Host "DirectML runtime environment is ready."
Write-Host "Python: $pythonExe"
Write-Host "Probe without GPU compute:"
Write-Host ".\scripts\check_ai_training_runtime_low_load.ps1 -PythonPath $pythonExe -Backend directml"
