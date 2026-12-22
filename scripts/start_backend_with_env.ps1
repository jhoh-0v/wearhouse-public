param(
    [string]$EnvFile = "backend/.env.local"
)

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$envPath = Join-Path $repoRoot $EnvFile

if (-not (Test-Path $envPath)) {
    $fallbackPath = Join-Path $repoRoot "backend/.env"
    if (Test-Path $fallbackPath) {
        $envPath = $fallbackPath
    } else {
        $secretsPath = Join-Path $repoRoot ".env.secrets"
        if (Test-Path $secretsPath) {
            $envPath = $secretsPath
        } else {
            throw "No env file found. Expected $EnvFile, backend/.env, or .env.secrets."
        }
    }
}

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

$userOverrideNames = @(
    "OPENAI_API_KEY",
    "CLOTHING_ANALYSIS_PROVIDER",
    "CLOTHING_ANALYSIS_OPENAI_API_KEY",
    "CLOTHING_ANALYSIS_OPENAI_MODEL",
    "CLOTHING_ANALYSIS_TIMEOUT",
    "RECOMMENDATION_AI_PROVIDER",
    "OPENAI_MODEL",
    "OPENAI_BASE_URL",
    "VIRTUAL_TRY_ON_GENERATION_PROVIDER",
    "VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL",
    "VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE",
    "VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY",
    "VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY",
    "VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT",
    "VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_ROOT",
    "VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL",
    "SPRING_PROFILES_ACTIVE",
    "STORAGE_PROVIDER",
    "S3_BUCKET_NAME",
    "S3_REGION",
    "AWS_REGION",
    "AWS_PROFILE",
    "AWS_SHARED_CREDENTIALS_FILE",
    "AWS_CONFIG_FILE",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_ENDPOINT_URL",
    "AWS_ENDPOINT_URL_S3",
    "WEATHER_KMA_SERVICE_KEY",
    "WEATHER_KMA_BASE_URL",
    "WEATHER_OPENWEATHER_API_KEY",
    "WEATHER_OPENWEATHER_BASE_URL",
    "WEATHER_OPENWEATHER_GEO_BASE_URL",
    "WEATHER_OPENMETEO_ENABLED",
    "WEATHER_OPENMETEO_BASE_URL",
    "WEATHER_OPENMETEO_GEO_BASE_URL"
)

foreach ($name in $userOverrideNames) {
    $value = [Environment]::GetEnvironmentVariable($name, "User")
    if ($null -ne $value) {
        [Environment]::SetEnvironmentVariable($name, $value, "Process")
    }
}

Push-Location (Join-Path $repoRoot "backend")
try {
    & .\gradlew.bat bootRun
} finally {
    Pop-Location
}
