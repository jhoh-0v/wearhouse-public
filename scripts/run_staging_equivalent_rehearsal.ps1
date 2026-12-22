param(
    [string]$EnvFile = "infrastructure/env/staging-equivalent.env",
    [string]$ComposeFile = "infrastructure/docker-compose.staging-equivalent.yml",
    [switch]$Rebuild
)

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$composePath = Join-Path $repoRoot $ComposeFile
$envPath = Join-Path $repoRoot $EnvFile
$dockerConfigDir = Join-Path $repoRoot ".docker-temp"

if (-not (Test-Path $composePath)) {
    throw "Compose file not found: $ComposeFile"
}

if (-not (Test-Path $dockerConfigDir)) {
    New-Item -ItemType Directory -Path $dockerConfigDir | Out-Null
}

[Environment]::SetEnvironmentVariable("DOCKER_CONFIG", $dockerConfigDir, "Process")

if (Test-Path $envPath) {
    Get-Content $envPath | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith("#")) {
            return
        }

        $separatorIndex = $line.IndexOf("=")
        if ($separatorIndex -lt 1) {
            return
        }

        $name = $line.Substring(0, $separatorIndex).Trim()
        $value = $line.Substring($separatorIndex + 1).Trim()

        if (
            ($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))
        ) {
            $value = $value.Substring(1, $value.Length - 2)
        }

        [Environment]::SetEnvironmentVariable($name, $value, "Process")
    }
}

$required = @(
    "STAGING_DB_PASSWORD",
    "JWT_SECRET",
    "STAGING_STORAGE_ACCESS_KEY",
    "STAGING_STORAGE_SECRET_KEY",
    "MINIO_ROOT_USER",
    "MINIO_ROOT_PASSWORD"
)

$missing = @(
    $required | Where-Object {
        -not [Environment]::GetEnvironmentVariable($_, "Process")
    }
)
if ($missing.Count -gt 0) {
    throw "Missing required environment values: $($missing -join ', ')"
}

$composeArgs = @("compose", "--env-file", $envPath, "-f", $composePath, "up", "-d")
if ($Rebuild) {
    $composeArgs += "--build"
}

& docker @composeArgs
if ($LASTEXITCODE -ne 0) {
    throw "docker compose up failed."
}

Write-Host "Staging-equivalent runtime is starting."
Write-Host "Backend target: http://localhost:18080/api"
Write-Host "PostgreSQL target: localhost:15432 / $($env:STAGING_DB_NAME)"
Write-Host "MinIO target: http://localhost:19000"
