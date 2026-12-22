param(
    [string]$Region = "ap-northeast-1",
    [string]$StackName = "wearhouse-staging-realtime-chat",
    [string]$RepoName = "wearhouse-backend-staging",
    [string]$ImageTag = "",
    [string]$BackendPublicDomainName = "",
    [string]$CertificateArn = "",
    [int]$DesiredTaskCount = 2,
    [switch]$Apply
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$aws = (Get-Command aws -ErrorAction Stop).Source
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$templatePath = Join-Path $repoRoot "infrastructure/aws/cloudformation/realtime-chat-ecs-staging.yml"
$secretPrefix = "wearhouse/staging/"
$mediaBucketName = "wearhouse-staging-media-example"
$rdsSecurityGroupName = "wearhouse-staging-rds-sg"
$privateSubnetNames = @(
    "wearhouse-staging-private-subnet-a",
    "wearhouse-staging-private-subnet-b",
    "wearhouse-staging-private-subnet-c"
)

function Test-IsBlank {
    param([string]$Value)

    [string]::IsNullOrWhiteSpace($Value)
}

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

function Invoke-AwsText {
    param([string[]]$ArgList)

    $result = Invoke-AwsProc -ArgList ($ArgList + @("--region", $Region, "--output", "text", "--no-cli-pager"))
    ($result.StdOut | Out-String).Trim()
}

function Get-SecretArn {
    param([string]$Name)

    Invoke-AwsText -ArgList @(
        "secretsmanager", "describe-secret",
        "--secret-id", "$secretPrefix$Name",
        "--query", "ARN"
    )
}

function Ensure-EcsServiceLinkedRole {
    $roleName = "AWSServiceRoleForECS"
    $existingRole = Invoke-AwsProc -AllowFailure -ArgList @(
        "iam", "get-role",
        "--role-name", $roleName,
        "--output", "json",
        "--no-cli-pager"
    )

    if ($existingRole.ExitCode -eq 0) {
        return ($existingRole.StdOut | ConvertFrom-Json).Role.Arn
    }

    $createResult = Invoke-AwsProc -AllowFailure -ArgList @(
        "iam", "create-service-linked-role",
        "--aws-service-name", "ecs.amazonaws.com",
        "--output", "json",
        "--no-cli-pager"
    )

    if ($createResult.ExitCode -ne 0 -and $createResult.StdErr -notmatch "AWSServiceRoleForECS has been taken") {
        throw "Unable to create ECS service-linked role.`n$($createResult.StdErr)"
    }

    Start-Sleep -Seconds 20
    $role = Invoke-AwsProc -ArgList @(
        "iam", "get-role",
        "--role-name", $roleName,
        "--output", "json",
        "--no-cli-pager"
    )
    ($role.StdOut | ConvertFrom-Json).Role.Arn
}

if (-not (Test-Path $templatePath)) {
    throw "CloudFormation template not found: $templatePath"
}

if (-not (Test-IsBlank $BackendPublicDomainName) -and $BackendPublicDomainName -match "^(https?://)|/|\s") {
    throw "BackendPublicDomainName must be a DNS host only, for example: api-staging.example.com"
}

if (-not (Test-IsBlank $CertificateArn) -and -not $CertificateArn.StartsWith("arn:aws:acm:${Region}:")) {
    throw "CertificateArn must be an ACM certificate ARN in $Region."
}

if ($Apply -and ((Test-IsBlank $BackendPublicDomainName) -or (Test-IsBlank $CertificateArn))) {
    throw "BackendPublicDomainName and CertificateArn are required when -Apply is used."
}

$accountId = Invoke-AwsText -ArgList @("sts", "get-caller-identity", "--query", "Account")
$ecsServiceLinkedRoleArn = Ensure-EcsServiceLinkedRole
$vpcId = (Invoke-AwsJson -ArgList @("ec2", "describe-vpcs", "--filters", "Name=isDefault,Values=true")).Vpcs[0].VpcId
$subnets = (Invoke-AwsJson -ArgList @("ec2", "describe-subnets", "--filters", "Name=vpc-id,Values=$vpcId")).Subnets
$publicSubnets = @($subnets | Where-Object { $_.MapPublicIpOnLaunch } | Sort-Object AvailabilityZone)
$publicSubnetIds = @($publicSubnets | ForEach-Object { $_.SubnetId })
if ($publicSubnetIds.Count -lt 2) {
    throw "At least two public subnets are required for the Application Load Balancer."
}
$publicSubnetAzs = @($publicSubnets | Select-Object -ExpandProperty AvailabilityZone -Unique)
if ($publicSubnetAzs.Count -lt 2) {
    throw "Application Load Balancer public subnets must span at least two Availability Zones."
}

$privateSubnetIds = @()
$privateSubnetAzs = @()
foreach ($name in $privateSubnetNames) {
    $match = $subnets | Where-Object {
        $_.PSObject.Properties.Name -contains "Tags" -and ($_.Tags | Where-Object { $_.Key -eq "Name" -and $_.Value -eq $name })
    } | Select-Object -First 1
    if (-not $match) {
        throw "Private subnet not found by Name tag: $name. Run the existing Tokyo staging infrastructure setup first."
    }
    $privateSubnetIds += $match.SubnetId
    $privateSubnetAzs += $match.AvailabilityZone
}
if (($privateSubnetAzs | Select-Object -Unique).Count -lt 2) {
    throw "Private subnets for ECS tasks and Redis must span at least two Availability Zones."
}

$rdsSecurityGroupId = Invoke-AwsText -ArgList @(
    "ec2", "describe-security-groups",
    "--filters", "Name=group-name,Values=$rdsSecurityGroupName", "Name=vpc-id,Values=$vpcId",
    "--query", "SecurityGroups[0].GroupId"
)
if ([string]::IsNullOrWhiteSpace($rdsSecurityGroupId) -or $rdsSecurityGroupId -eq "None") {
    throw "RDS security group not found: $rdsSecurityGroupName"
}

$repoUri = Invoke-AwsText -ArgList @("ecr", "describe-repositories", "--repository-names", $RepoName, "--query", "repositories[0].repositoryUri")
if ([string]::IsNullOrWhiteSpace($ImageTag)) {
    $gitSha = (& git -C $repoRoot rev-parse --short HEAD).Trim()
    $timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddHHmmss")
    $ImageTag = "$gitSha-rt-$timestamp"
}
$backendImageUri = "${repoUri}:$ImageTag"

$parameterOverrides = @(
    "VpcId=$vpcId",
    "PublicSubnetIds=$($publicSubnetIds -join ',')",
    "PrivateSubnetIds=$($privateSubnetIds -join ',')",
    "RdsSecurityGroupId=$rdsSecurityGroupId",
    "BackendImageUri=$backendImageUri",
    "BackendPublicDomainName=$BackendPublicDomainName",
    "CertificateArn=$CertificateArn",
    "MediaBucketName=$mediaBucketName",
    "DatabaseUrlSecretArn=$(Get-SecretArn 'DATABASE_URL')",
    "DbUserSecretArn=$(Get-SecretArn 'DB_USER')",
    "DbPasswordSecretArn=$(Get-SecretArn 'DB_PASSWORD')",
    "JwtSecretArn=$(Get-SecretArn 'JWT_SECRET')",
    "OpenAiApiKeySecretArn=$(Get-SecretArn 'OPENAI_API_KEY')",
    "WeatherKmaServiceKeySecretArn=$(Get-SecretArn 'WEATHER_KMA_SERVICE_KEY')",
    "DesiredTaskCount=$DesiredTaskCount"
)

$deployArgs = @(
    "cloudformation", "deploy",
    "--template-file", $templatePath,
    "--stack-name", $StackName,
    "--capabilities", "CAPABILITY_NAMED_IAM",
    "--parameter-overrides"
) + $parameterOverrides

if (-not $Apply) {
    $missingApplyInputs = @()
    if (Test-IsBlank $BackendPublicDomainName) {
        $missingApplyInputs += "BackendPublicDomainName"
    }
    if (Test-IsBlank $CertificateArn) {
        $missingApplyInputs += "CertificateArn"
    }
    $apiBaseUrl = if (Test-IsBlank $BackendPublicDomainName) {
        "https://<realtime-chat-backend-domain>/api"
    } else {
        "https://$BackendPublicDomainName/api"
    }
    $dnsHost = if (Test-IsBlank $BackendPublicDomainName) {
        "<realtime-chat-backend-domain>"
    } else {
        $BackendPublicDomainName
    }

    [pscustomobject]@{
        mode = "dry_run"
        region = $Region
        stack_name = $StackName
        account_id = $accountId
        backend_image_uri = $backendImageUri
        vpc_id = $vpcId
        public_subnet_ids = $publicSubnetIds
        private_subnet_ids = $privateSubnetIds
        rds_security_group_id = $rdsSecurityGroupId
        ecs_service_linked_role_arn = $ecsServiceLinkedRoleArn
        missing_apply_inputs = $missingApplyInputs
        required_dns_cname = "Point $dnsHost to the stack output BackendLoadBalancerDnsName after deployment."
        mobile_env = "EXPO_PUBLIC_API_BASE_URL=$apiBaseUrl"
        smoke_command = ".\scripts\smoke_realtime_chat_websocket.ps1 -BaseUrl `"$apiBaseUrl`""
        deploy_command = "aws " + (($deployArgs + @("--region", $Region, "--no-cli-pager")) -join " ")
    } | ConvertTo-Json -Depth 8
    return
}

$dockerConfigDir = Join-Path $env:TEMP "wearhouse-docker-config-realtime"
New-Item -ItemType Directory -Force -Path $dockerConfigDir | Out-Null
$env:DOCKER_CONFIG = $dockerConfigDir

$loginPassword = (& $aws ecr get-login-password --region $Region --no-cli-pager).Trim()
$loginPassword | docker login --username AWS --password-stdin "$accountId.dkr.ecr.$Region.amazonaws.com"
if ($LASTEXITCODE -ne 0) {
    throw "Docker ECR login failed."
}

docker build -f (Join-Path $repoRoot "backend/Dockerfile") -t $backendImageUri $repoRoot
if ($LASTEXITCODE -ne 0) {
    throw "Docker build failed."
}

docker push $backendImageUri
if ($LASTEXITCODE -ne 0) {
    throw "Docker push failed."
}

Invoke-AwsProc -ArgList ($deployArgs + @("--region", $Region, "--no-cli-pager")) | Out-Null

$outputs = Invoke-AwsJson -ArgList @(
    "cloudformation", "describe-stacks",
    "--stack-name", $StackName,
    "--query", "Stacks[0].Outputs"
)

[pscustomobject]@{
    mode = "applied"
    stack_name = $StackName
    backend_image_uri = $backendImageUri
    outputs = $outputs
    next_steps = @{
        dns = "Point $BackendPublicDomainName to the BackendLoadBalancerDnsName output."
        mobile_env = "EXPO_PUBLIC_API_BASE_URL=https://$BackendPublicDomainName/api"
        smoke_command = ".\scripts\smoke_realtime_chat_websocket.ps1 -BaseUrl `"https://$BackendPublicDomainName/api`""
    }
} | ConvertTo-Json -Depth 8
