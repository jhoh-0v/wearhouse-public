param(
    [string]$Region = "ap-northeast-1",
    [string]$TopicName = "wearhouse-discord-alerts",
    [string]$AppRunnerServiceName = "wearhouse-staging-backend",
    [string]$AppRunnerServiceId = "00000000000000000000000000000001",
    [string]$AppRunnerServiceArn = "arn:aws:apprunner:ap-northeast-1:000000000000:service/wearhouse-staging-backend/00000000000000000000000000000001",
    [string]$RdsInstanceIdentifier = "wearhouse-staging-postgres",
    [string]$DiscordLambdaArn = ""
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$aws = (Get-Command aws -ErrorAction Stop).Source

function Invoke-AwsProc {
    param([string[]]$ArgList)

    & $aws @ArgList --region $Region --no-cli-pager
    if ($LASTEXITCODE -ne 0) {
        throw "AWS command failed: $($ArgList -join ' ')"
    }
}

function Invoke-AwsJson {
    param([string[]]$ArgList)

    $output = & $aws @ArgList --region $Region --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) {
        throw "AWS command failed: $($ArgList -join ' ')"
    }
    if ([string]::IsNullOrWhiteSpace($output)) {
        return $null
    }
    $output | ConvertFrom-Json
}

function Put-MetricAlarm {
    param(
        [string]$AlarmName,
        [string]$Namespace,
        [string]$MetricName,
        [string]$Statistic,
        [int]$Period,
        [int]$EvaluationPeriods,
        [double]$Threshold,
        [string]$ComparisonOperator,
        [string]$Unit,
        [string[]]$Dimensions,
        [string]$Description
    )

    $args = @(
        "cloudwatch", "put-metric-alarm",
        "--alarm-name", $AlarmName,
        "--alarm-description", $Description,
        "--namespace", $Namespace,
        "--metric-name", $MetricName,
        "--statistic", $Statistic,
        "--period", $Period.ToString(),
        "--evaluation-periods", $EvaluationPeriods.ToString(),
        "--threshold", $Threshold.ToString(),
        "--comparison-operator", $ComparisonOperator,
        "--alarm-actions", $topicArn,
        "--treat-missing-data", "notBreaching"
    )

    if ($Unit) {
        $args += @("--unit", $Unit)
    }
    if ($Dimensions.Count -gt 0) {
        $args += @("--dimensions")
        $args += $Dimensions
    }

    Invoke-AwsProc -ArgList $args
}

$topic = Invoke-AwsJson -ArgList @("sns", "create-topic", "--name", $TopicName)
$topicArn = $topic.TopicArn

if (-not [string]::IsNullOrWhiteSpace($DiscordLambdaArn)) {
    $subscription = Invoke-AwsJson -ArgList @(
        "sns", "subscribe",
        "--topic-arn", $topicArn,
        "--protocol", "lambda",
        "--notification-endpoint", $DiscordLambdaArn
    )

    $permissionStatementId = "wearhouse-discord-alerts-sns"
    $accountId = (& $aws sts get-caller-identity --query Account --output text --region $Region --no-cli-pager).Trim()

    try {
        Invoke-AwsProc -ArgList @(
            "lambda", "add-permission",
            "--function-name", $DiscordLambdaArn,
            "--statement-id", $permissionStatementId,
            "--action", "lambda:InvokeFunction",
            "--principal", "sns.amazonaws.com",
            "--source-arn", $topicArn,
            "--source-account", $accountId
        )
    } catch {
        Write-Host "Lambda permission may already exist. Continuing."
    }
}

$appRunnerDimensions = @(
    "Name=ServiceName,Value=$AppRunnerServiceName",
    "Name=ServiceId,Value=$AppRunnerServiceId"
)

Put-MetricAlarm `
    -AlarmName "wearhouse-staging-apprunner-5xx-critical" `
    -Namespace "AWS/AppRunner" `
    -MetricName "5xxStatusResponses" `
    -Statistic "Sum" `
    -Period 300 `
    -EvaluationPeriods 1 `
    -Threshold 10 `
    -ComparisonOperator "GreaterThanOrEqualToThreshold" `
    -Unit "Count" `
    -Dimensions $appRunnerDimensions `
    -Description "Critical: App Runner 5xxStatusResponses is 10 or more within 5 minutes."

Put-MetricAlarm `
    -AlarmName "wearhouse-staging-apprunner-cpu-warning" `
    -Namespace "AWS/AppRunner" `
    -MetricName "CPUUtilization" `
    -Statistic "Average" `
    -Period 300 `
    -EvaluationPeriods 2 `
    -Threshold 80 `
    -ComparisonOperator "GreaterThanThreshold" `
    -Unit "Percent" `
    -Dimensions $appRunnerDimensions `
    -Description "Warning: App Runner CPUUtilization exceeds 80 percent for 10 minutes."

$fourGiB = 4GB
Put-MetricAlarm `
    -AlarmName "wearhouse-staging-rds-free-storage-warning" `
    -Namespace "AWS/RDS" `
    -MetricName "FreeStorageSpace" `
    -Statistic "Average" `
    -Period 300 `
    -EvaluationPeriods 1 `
    -Threshold $fourGiB `
    -ComparisonOperator "LessThanOrEqualToThreshold" `
    -Unit "Bytes" `
    -Dimensions @("Name=DBInstanceIdentifier,Value=$RdsInstanceIdentifier") `
    -Description "Warning: RDS FreeStorageSpace is 4 GiB or less."

$serviceStatusPattern = @{
    source = @("aws.apprunner")
    "detail-type" = @("AppRunner Service Status Change")
    resources = @($AppRunnerServiceArn)
    detail = @{
        currentServiceStatus = @(
            "CREATE_FAILED",
            "DELETE_FAILED",
            "PAUSED"
        )
    }
} | ConvertTo-Json -Depth 10 -Compress

$operationStatusPattern = @{
    source = @("aws.apprunner")
    "detail-type" = @("AppRunner Service Operation Status Change")
    resources = @($AppRunnerServiceArn)
    detail = @{
        operationStatus = @(
            "CreateServiceFailed",
            "DeleteServiceFailed",
            "UpdateServiceFailed",
            "DeploymentFailed",
            "PauseServiceFailed",
            "ResumeServiceFailed"
        )
    }
} | ConvertTo-Json -Depth 10 -Compress

$serviceStatusPatternFile = Join-Path $env:TEMP "wearhouse-apprunner-service-status-pattern.json"
$operationStatusPatternFile = Join-Path $env:TEMP "wearhouse-apprunner-operation-status-pattern.json"
Set-Content -Path $serviceStatusPatternFile -Value $serviceStatusPattern -NoNewline -Encoding Ascii
Set-Content -Path $operationStatusPatternFile -Value $operationStatusPattern -NoNewline -Encoding Ascii

$targetObjectJson = (@{
    Id = "sns-target"
    Arn = $topicArn
} | ConvertTo-Json -Depth 5 -Compress)
$serviceStatusTargets = "[$targetObjectJson]"
$operationStatusTargets = "[$targetObjectJson]"

$serviceStatusTargetsFile = Join-Path $env:TEMP "wearhouse-apprunner-service-status-targets.json"
$operationStatusTargetsFile = Join-Path $env:TEMP "wearhouse-apprunner-operation-status-targets.json"
Set-Content -Path $serviceStatusTargetsFile -Value $serviceStatusTargets -NoNewline -Encoding Ascii
Set-Content -Path $operationStatusTargetsFile -Value $operationStatusTargets -NoNewline -Encoding Ascii

$serviceStatusRuleName = "wearhouse-staging-apprunner-critical-service-status"
$operationStatusRuleName = "wearhouse-staging-apprunner-critical-operation-status"
Invoke-AwsProc -ArgList @(
    "events", "put-rule",
    "--name", $serviceStatusRuleName,
    "--description", "Critical App Runner service status failures for WearHouse staging.",
    "--event-pattern", "file://$serviceStatusPatternFile",
    "--state", "ENABLED"
)

Invoke-AwsProc -ArgList @(
    "events", "put-targets",
    "--rule", $serviceStatusRuleName,
    "--targets", "file://$serviceStatusTargetsFile"
)

Invoke-AwsProc -ArgList @(
    "events", "put-rule",
    "--name", $operationStatusRuleName,
    "--description", "Critical App Runner operation status failures for WearHouse staging.",
    "--event-pattern", "file://$operationStatusPatternFile",
    "--state", "ENABLED"
)

Invoke-AwsProc -ArgList @(
    "events", "put-targets",
    "--rule", $operationStatusRuleName,
    "--targets", "file://$operationStatusTargetsFile"
)

[pscustomobject]@{
    topic_arn = $topicArn
    service_status_event_rule = $serviceStatusRuleName
    operation_status_event_rule = $operationStatusRuleName
    app_runner_5xx_alarm = "wearhouse-staging-apprunner-5xx-critical"
    app_runner_cpu_alarm = "wearhouse-staging-apprunner-cpu-warning"
    rds_free_storage_alarm = "wearhouse-staging-rds-free-storage-warning"
} | ConvertTo-Json -Depth 5
