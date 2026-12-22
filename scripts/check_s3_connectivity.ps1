param(
    [string]$EnvFile = ".env.secrets",
    [switch]$WriteProbe
)

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$envPath = Join-Path $repoRoot $EnvFile

if (-not (Test-Path $envPath)) {
    throw "Env file not found: $EnvFile"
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
    "S3_BUCKET_NAME",
    "S3_REGION",
    "AWS_REGION",
    "AWS_PROFILE",
    "AWS_SHARED_CREDENTIALS_FILE",
    "AWS_CONFIG_FILE",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "AWS_ENDPOINT_URL",
    "AWS_ENDPOINT_URL_S3"
)

foreach ($name in $userOverrideNames) {
    $value = [Environment]::GetEnvironmentVariable($name, "User")
    if ($null -ne $value) {
        [Environment]::SetEnvironmentVariable($name, $value, "Process")
    }
}

$required = @(
    "S3_BUCKET_NAME",
    "S3_REGION"
)

$missing = @(
    $required | Where-Object {
        -not [Environment]::GetEnvironmentVariable($_, "Process")
    }
)

if ($missing.Count -gt 0) {
    throw "Missing required S3 environment values: $($missing -join ', ')"
}

$bucket = [Environment]::GetEnvironmentVariable("S3_BUCKET_NAME", "Process")
$region = [Environment]::GetEnvironmentVariable("S3_REGION", "Process")
$endpoint = [Environment]::GetEnvironmentVariable("AWS_ENDPOINT_URL_S3", "Process")
if (-not $endpoint) {
    $endpoint = [Environment]::GetEnvironmentVariable("AWS_ENDPOINT_URL", "Process")
}
$profile = [Environment]::GetEnvironmentVariable("AWS_PROFILE", "Process")
if (-not $profile) {
    $profile = "<default>"
}
$awsDirectory = Join-Path $HOME ".aws"
$sharedCredentialsFile = [Environment]::GetEnvironmentVariable("AWS_SHARED_CREDENTIALS_FILE", "Process")
if (-not $sharedCredentialsFile) {
    $sharedCredentialsFile = Join-Path $awsDirectory "credentials"
}
$awsConfigFile = [Environment]::GetEnvironmentVariable("AWS_CONFIG_FILE", "Process")
if (-not $awsConfigFile) {
    $awsConfigFile = Join-Path $awsDirectory "config"
}

$hasAccessKey = -not [string]::IsNullOrWhiteSpace(
    [Environment]::GetEnvironmentVariable("AWS_ACCESS_KEY_ID", "Process")
)
$hasSecretKey = -not [string]::IsNullOrWhiteSpace(
    [Environment]::GetEnvironmentVariable("AWS_SECRET_ACCESS_KEY", "Process")
)

$awsCommand = Get-Command aws -ErrorAction SilentlyContinue
if (-not $awsCommand) {
    throw "AWS CLI not found. Install AWS CLI before running this connectivity check."
}

function Invoke-Aws {
    param([string[]]$AwsArgs)

    $fullArgs = @($AwsArgs)
    if ($endpoint) {
        $fullArgs += @("--endpoint-url", $endpoint)
    }
    $fullArgs += @("--region", $region, "--no-cli-pager")

    $stdoutFile = New-TemporaryFile
    $stderrFile = New-TemporaryFile
    try {
        $process = Start-Process -FilePath $awsCommand.Source `
            -ArgumentList $fullArgs `
            -NoNewWindow `
            -Wait `
            -PassThru `
            -RedirectStandardOutput $stdoutFile `
            -RedirectStandardError $stderrFile

        [pscustomobject]@{
            ExitCode = $process.ExitCode
            StdOut = Get-Content -Raw -Path $stdoutFile
            StdErr = Get-Content -Raw -Path $stderrFile
            Args = $fullArgs
        }
    } finally {
        Remove-Item -LiteralPath $stdoutFile, $stderrFile -ErrorAction SilentlyContinue
    }
}

$identity = Invoke-Aws -AwsArgs @("sts", "get-caller-identity")
$headBucket = Invoke-Aws -AwsArgs @("s3api", "head-bucket", "--bucket", $bucket)
$bucketLocation = Invoke-Aws -AwsArgs @("s3api", "get-bucket-location", "--bucket", $bucket)

$probeResult = $null
if ($WriteProbe) {
    $probeKey = "diagnostics/s3-connectivity-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()).txt"
    $probeFile = New-TemporaryFile
    try {
        Set-Content -Encoding UTF8 -LiteralPath $probeFile -Value "wearhouse s3 connectivity probe"
        $putObject = Invoke-Aws -AwsArgs @(
            "s3api",
            "put-object",
            "--bucket",
            $bucket,
            "--key",
            $probeKey,
            "--body",
            $probeFile
        )
        $headObject = Invoke-Aws -AwsArgs @(
            "s3api",
            "head-object",
            "--bucket",
            $bucket,
            "--key",
            $probeKey
        )
        $deleteObject = Invoke-Aws -AwsArgs @(
            "s3api",
            "delete-object",
            "--bucket",
            $bucket,
            "--key",
            $probeKey
        )
        $probeResult = [pscustomobject]@{
            key = $probeKey
            put_exit_code = $putObject.ExitCode
            head_exit_code = $headObject.ExitCode
            delete_exit_code = $deleteObject.ExitCode
            put_error = $putObject.StdErr.Trim()
            head_error = $headObject.StdErr.Trim()
            delete_error = $deleteObject.StdErr.Trim()
        }
    } finally {
        Remove-Item -LiteralPath $probeFile -ErrorAction SilentlyContinue
    }
}

[pscustomobject]@{
    env_file = $EnvFile
    bucket = $bucket
    region = $region
    endpoint = if ($endpoint) { $endpoint } else { "<aws-default>" }
    profile = $profile
    access_key_present = $hasAccessKey
    secret_key_present = $hasSecretKey
    shared_credentials_file_present = Test-Path $sharedCredentialsFile
    aws_config_file_present = Test-Path $awsConfigFile
    sts_exit_code = $identity.ExitCode
    sts_error = $identity.StdErr.Trim()
    head_bucket_exit_code = $headBucket.ExitCode
    head_bucket_error = $headBucket.StdErr.Trim()
    bucket_location_exit_code = $bucketLocation.ExitCode
    bucket_location_error = $bucketLocation.StdErr.Trim()
    write_probe = $probeResult
}
