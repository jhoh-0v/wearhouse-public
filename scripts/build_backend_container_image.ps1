param(
    [string]$ImageRepository = "wearhouse-backend",
    [string]$RcTag = "rc",
    [switch]$Push
)

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$dockerfilePath = Join-Path $repoRoot "backend/Dockerfile"
$dockerConfigDir = Join-Path $repoRoot ".docker-temp"

if (-not (Test-Path $dockerfilePath)) {
    throw "Dockerfile not found: backend/Dockerfile"
}

if (-not (Test-Path $dockerConfigDir)) {
    New-Item -ItemType Directory -Path $dockerConfigDir | Out-Null
}

[Environment]::SetEnvironmentVariable("DOCKER_CONFIG", $dockerConfigDir, "Process")

$gitSha = (& git rev-parse --short HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($gitSha)) {
    throw "Could not resolve the current git SHA."
}

$imageTag = "${ImageRepository}:$gitSha-$RcTag"

Write-Host "Building backend container image: $imageTag"
& docker build -f $dockerfilePath -t $imageTag $repoRoot
if ($LASTEXITCODE -ne 0) {
    throw "docker build failed."
}

if ($Push) {
    Write-Host "Pushing backend container image: $imageTag"
    & docker push $imageTag
    if ($LASTEXITCODE -ne 0) {
        throw "docker push failed."
    }
}

Write-Host "Built image: $imageTag"
