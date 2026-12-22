param(
    [string]$Region = "ap-northeast-1",
    [string]$ServiceName = "wearhouse-staging-backend",
    [string]$ServiceArn = "",
    [string]$ClothingAnalysisProvider = "openai",
    [string]$ClothingAnalysisModel = "gpt-4.1-mini",
    [string]$RecommendationProvider = "openai",
    [string]$VirtualTryOnProvider = "openai",
    [switch]$Apply,
    [switch]$Wait
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$aws = (Get-Command aws -ErrorAction Stop).Source

function Invoke-AwsProc {
    param(
        [string[]]$ArgList,
        [switch]$AllowFailure
    )

    $stdoutFile = Join-Path $env:TEMP ([guid]::NewGuid().ToString() + ".out")
    $stderrFile = Join-Path $env:TEMP ([guid]::NewGuid().ToString() + ".err")

    try {
        $process = Start-Process -FilePath $aws -ArgumentList $ArgList -NoNewWindow -PassThru -Wait `
            -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile
        $stdout = if (Test-Path $stdoutFile) { Get-Content $stdoutFile -Raw } else { "" }
        $stderr = if (Test-Path $stderrFile) { Get-Content $stderrFile -Raw } else { "" }

        if (-not $AllowFailure -and $process.ExitCode -ne 0) {
            throw "AWS command failed ($($process.ExitCode)): $($ArgList -join ' ')`n$stderr"
        }

        [pscustomobject]@{
            ExitCode = $process.ExitCode
            StdOut = $stdout
            StdErr = $stderr
        }
    } finally {
        Remove-Item $stdoutFile, $stderrFile -ErrorAction SilentlyContinue
    }
}

function Invoke-AwsJson {
    param([string[]]$ArgList)

    $result = Invoke-AwsProc -ArgList ($ArgList + @("--region", $Region, "--output", "json", "--no-cli-pager"))
    if ([string]::IsNullOrWhiteSpace($result.StdOut)) {
        return $null
    }
    $result.StdOut | ConvertFrom-Json
}

function Convert-ToHashtable {
    param([object]$Value)

    $result = @{}
    if ($null -eq $Value) {
        return $result
    }
    foreach ($property in $Value.PSObject.Properties) {
        $result[$property.Name] = [string]$property.Value
    }
    $result
}

function Convert-ToOrderedMap {
    param([hashtable]$Map)

    $ordered = [ordered]@{}
    foreach ($key in ($Map.Keys | Sort-Object)) {
        $ordered[$key] = $Map[$key]
    }
    $ordered
}

if (-not $ServiceArn) {
    $services = (Invoke-AwsJson -ArgList @("apprunner", "list-services")).ServiceSummaryList
    $serviceSummary = $services | Where-Object { $_.ServiceName -eq $ServiceName } | Select-Object -First 1
    if (-not $serviceSummary) {
        throw "App Runner service not found: $ServiceName"
    }
    $ServiceArn = $serviceSummary.ServiceArn
}

$service = (Invoke-AwsJson -ArgList @("apprunner", "describe-service", "--service-arn", $ServiceArn)).Service
$sourceConfiguration = $service.SourceConfiguration
$imageRepository = $sourceConfiguration.ImageRepository
$imageConfiguration = $imageRepository.ImageConfiguration

$runtimeVariables = Convert-ToHashtable -Value $imageConfiguration.RuntimeEnvironmentVariables
$runtimeSecrets = Convert-ToHashtable -Value $imageConfiguration.RuntimeEnvironmentSecrets

$runtimeVariables["CLOTHING_ANALYSIS_PROVIDER"] = $ClothingAnalysisProvider
$runtimeVariables["CLOTHING_ANALYSIS_OPENAI_MODEL"] = $ClothingAnalysisModel
$runtimeVariables["RECOMMENDATION_AI_PROVIDER"] = $RecommendationProvider
$runtimeVariables["VIRTUAL_TRY_ON_GENERATION_PROVIDER"] = $VirtualTryOnProvider

$updatedImageConfiguration = [ordered]@{
    Port = [string]$imageConfiguration.Port
    RuntimeEnvironmentVariables = Convert-ToOrderedMap -Map $runtimeVariables
    RuntimeEnvironmentSecrets = Convert-ToOrderedMap -Map $runtimeSecrets
}

$updateConfig = [ordered]@{
    SourceConfiguration = [ordered]@{
        AuthenticationConfiguration = $sourceConfiguration.AuthenticationConfiguration
        AutoDeploymentsEnabled = [bool]$sourceConfiguration.AutoDeploymentsEnabled
        ImageRepository = [ordered]@{
            ImageIdentifier = [string]$imageRepository.ImageIdentifier
            ImageRepositoryType = [string]$imageRepository.ImageRepositoryType
            ImageConfiguration = $updatedImageConfiguration
        }
    }
}

$summary = [ordered]@{
    service_name = $service.ServiceName
    service_arn = $ServiceArn
    region = $Region
    mode = $(if ($Apply) { "apply" } else { "dry_run" })
    applied_runtime_variables = [ordered]@{
        CLOTHING_ANALYSIS_PROVIDER = $runtimeVariables["CLOTHING_ANALYSIS_PROVIDER"]
        CLOTHING_ANALYSIS_OPENAI_MODEL = $runtimeVariables["CLOTHING_ANALYSIS_OPENAI_MODEL"]
        RECOMMENDATION_AI_PROVIDER = $runtimeVariables["RECOMMENDATION_AI_PROVIDER"]
        VIRTUAL_TRY_ON_GENERATION_PROVIDER = $runtimeVariables["VIRTUAL_TRY_ON_GENERATION_PROVIDER"]
    }
    preserved_secret_keys = @($runtimeSecrets.Keys | Sort-Object)
    image_identifier = [string]$imageRepository.ImageIdentifier
}

if (-not $Apply) {
    $summary | ConvertTo-Json -Depth 10
    Write-Host "Dry run only. Re-run with -Apply to update App Runner."
    exit 0
}

$updateFile = Join-Path $env:TEMP "wearhouse-apprunner-ai-provider-env-update.json"
try {
    $updateConfig | ConvertTo-Json -Depth 20 | Set-Content -Path $updateFile -NoNewline
    $updatedService = (Invoke-AwsJson -ArgList @("apprunner", "update-service", "--service-arn", $ServiceArn, "--cli-input-json", "file://$updateFile")).Service
    $summary["operation_id"] = $updatedService.LatestOperationId
    $summary["status"] = $updatedService.Status
} finally {
    Remove-Item $updateFile -ErrorAction SilentlyContinue
}

if ($Wait) {
    for ($i = 0; $i -lt 90; $i++) {
        $serviceDesc = Invoke-AwsJson -ArgList @("apprunner", "describe-service", "--service-arn", $ServiceArn)
        $status = $serviceDesc.Service.Status
        if ($status -eq "RUNNING") {
            $summary["status"] = $status
            break
        }
        if ($status -eq "CREATE_FAILED" -or $status -eq "DELETE_FAILED" -or $status -eq "PAUSED") {
            throw "App Runner service entered unexpected status: $status"
        }
        Start-Sleep -Seconds 10
        if ($i -eq 89) {
            throw "App Runner service did not reach RUNNING."
        }
    }
}

$summary | ConvertTo-Json -Depth 10
