param()

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$aws = (Get-Command aws -ErrorAction Stop).Source
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$region = "ap-northeast-1"
$repoName = "wearhouse-backend-staging"
$bucketName = "wearhouse-staging-media-example"
$dbIdentifier = "wearhouse-staging-postgres"
$dbName = "wearhouse_staging"
$dbSubnetGroup = "wearhouse-staging-db-subnet-group"
$natName = "wearhouse-staging-nat-example"
$privateRouteTableName = "wearhouse-staging-private-rt"
$appRunnerSgName = "wearhouse-staging-apprunner-vpc-sg"
$rdsSgName = "wearhouse-staging-rds-sg"
$vpcConnectorName = "wearhouse-staging-vpc-connector"
$accessRoleName = "wearhouse-staging-apprunner-access-role"
$instanceRoleName = "wearhouse-staging-apprunner-instance-role"
$secretPrefix = "wearhouse/staging/"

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

    $result = Invoke-AwsProc -ArgList ($ArgList + @("--region", $region, "--output", "json", "--no-cli-pager"))
    if ([string]::IsNullOrWhiteSpace($result.StdOut)) {
        return $null
    }

    $result.StdOut | ConvertFrom-Json
}

function Invoke-AwsText {
    param([string[]]$ArgList)

    $result = Invoke-AwsProc -ArgList ($ArgList + @("--region", $region, "--output", "text", "--no-cli-pager"))
    ($result.StdOut | Out-String).Trim()
}

function Invoke-AwsTry {
    param([string[]]$ArgList)

    Invoke-AwsProc -ArgList ($ArgList + @("--region", $region, "--output", "json", "--no-cli-pager")) -AllowFailure
}

function Get-SecretMap {
    param([string]$Path)

    $map = @{}
    Get-Content $Path | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith("#")) {
            return
        }

        $idx = $line.IndexOf("=")
        if ($idx -lt 1) {
            return
        }

        $map[$line.Substring(0, $idx)] = $line.Substring($idx + 1)
    }

    $map
}

$secretMap = Get-SecretMap -Path (Join-Path $repoRoot ".env.secrets")
$accountId = Invoke-AwsText -ArgList @("sts", "get-caller-identity", "--query", "Account")

$vpcId = (Invoke-AwsJson -ArgList @("ec2", "describe-vpcs", "--filters", "Name=isDefault,Values=true")).Vpcs[0].VpcId
$subnets = (Invoke-AwsJson -ArgList @("ec2", "describe-subnets", "--filters", "Name=vpc-id,Values=$vpcId")).Subnets
$publicSubnets = @($subnets | Where-Object { $_.MapPublicIpOnLaunch } | Sort-Object AvailabilityZone)

$privateSubnetSpecs = @(
    @{ Name = "wearhouse-staging-private-subnet-a"; Cidr = "172.31.64.0/24"; Az = "ap-northeast-1a" },
    @{ Name = "wearhouse-staging-private-subnet-b"; Cidr = "172.31.65.0/24"; Az = "ap-northeast-1c" },
    @{ Name = "wearhouse-staging-private-subnet-c"; Cidr = "172.31.66.0/24"; Az = "ap-northeast-1d" }
)

$privateSubnetIds = @()
foreach ($spec in $privateSubnetSpecs) {
    $existing = $subnets | Where-Object {
        $_.PSObject.Properties.Name -contains "Tags" -and ($_.Tags | Where-Object { $_.Key -eq "Name" -and $_.Value -eq $spec.Name })
    } | Select-Object -First 1

    if ($existing) {
        $privateSubnetIds += $existing.SubnetId
        continue
    }

    $created = Invoke-AwsJson -ArgList @(
        "ec2", "create-subnet",
        "--vpc-id", $vpcId,
        "--cidr-block", $spec.Cidr,
        "--availability-zone", $spec.Az,
        "--tag-specifications", "ResourceType=subnet,Tags=[{Key=Name,Value=$($spec.Name)},{Key=Project,Value=WearHouse},{Key=Environment,Value=staging}]"
    )
    $subnetId = $created.Subnet.SubnetId
    Invoke-AwsProc -ArgList @("ec2", "modify-subnet-attribute", "--subnet-id", $subnetId, "--no-map-public-ip-on-launch", "--region", $region, "--no-cli-pager") | Out-Null
    $privateSubnetIds += $subnetId
}

$natGateways = (Invoke-AwsJson -ArgList @("ec2", "describe-nat-gateways", "--filter", "Name=tag:Name,Values=$natName", "Name=state,Values=available,pending")).NatGateways
$natGateway = $natGateways | Select-Object -First 1
if (-not $natGateway) {
    $allocationId = Invoke-AwsText -ArgList @(
        "ec2", "allocate-address",
        "--domain", "vpc",
        "--tag-specifications", "ResourceType=elastic-ip,Tags=[{Key=Name,Value=wearhouse-staging-nat-eip},{Key=Project,Value=WearHouse},{Key=Environment,Value=staging}]",
        "--query", "AllocationId"
    )
    $natGatewayId = Invoke-AwsText -ArgList @(
        "ec2", "create-nat-gateway",
        "--subnet-id", $publicSubnets[0].SubnetId,
        "--allocation-id", $allocationId,
        "--tag-specifications", "ResourceType=natgateway,Tags=[{Key=Name,Value=$natName},{Key=Project,Value=WearHouse},{Key=Environment,Value=staging}]",
        "--query", "NatGateway.NatGatewayId"
    )
} else {
    $natGatewayId = $natGateway.NatGatewayId
}

Invoke-AwsProc -ArgList @("ec2", "wait", "nat-gateway-available", "--nat-gateway-ids", $natGatewayId, "--region", $region, "--no-cli-pager") | Out-Null

$routeTables = (Invoke-AwsJson -ArgList @("ec2", "describe-route-tables", "--filters", "Name=vpc-id,Values=$vpcId")).RouteTables
$privateRouteTable = $routeTables | Where-Object {
    $_.PSObject.Properties.Name -contains "Tags" -and ($_.Tags | Where-Object { $_.Key -eq "Name" -and $_.Value -eq $privateRouteTableName })
} | Select-Object -First 1

if (-not $privateRouteTable) {
    $privateRouteTableId = Invoke-AwsText -ArgList @(
        "ec2", "create-route-table",
        "--vpc-id", $vpcId,
        "--tag-specifications", "ResourceType=route-table,Tags=[{Key=Name,Value=$privateRouteTableName},{Key=Project,Value=WearHouse},{Key=Environment,Value=staging}]",
        "--query", "RouteTable.RouteTableId"
    )
    Invoke-AwsProc -ArgList @("ec2", "create-route", "--route-table-id", $privateRouteTableId, "--destination-cidr-block", "0.0.0.0/0", "--nat-gateway-id", $natGatewayId, "--region", $region, "--no-cli-pager") | Out-Null
} else {
    $privateRouteTableId = $privateRouteTable.RouteTableId
}

foreach ($subnetId in $privateSubnetIds) {
    $table = (Invoke-AwsJson -ArgList @("ec2", "describe-route-tables", "--route-table-ids", $privateRouteTableId)).RouteTables[0]
    $assoc = $table.Associations | Where-Object { $_.SubnetId -eq $subnetId }
    if (-not $assoc) {
        Invoke-AwsProc -ArgList @("ec2", "associate-route-table", "--route-table-id", $privateRouteTableId, "--subnet-id", $subnetId, "--region", $region, "--no-cli-pager") | Out-Null
    }
}

$securityGroups = (Invoke-AwsJson -ArgList @("ec2", "describe-security-groups", "--filters", "Name=vpc-id,Values=$vpcId")).SecurityGroups
$appRunnerSg = $securityGroups | Where-Object { $_.GroupName -eq $appRunnerSgName } | Select-Object -First 1
if (-not $appRunnerSg) {
    $appRunnerSgId = Invoke-AwsText -ArgList @(
        "ec2", "create-security-group",
        "--group-name", $appRunnerSgName,
        "--description", "WearHouse-staging-AppRunner-VPC-connector-SG",
        "--vpc-id", $vpcId,
        "--tag-specifications", "ResourceType=security-group,Tags=[{Key=Name,Value=$appRunnerSgName},{Key=Project,Value=WearHouse},{Key=Environment,Value=staging}]",
        "--query", "GroupId"
    )
} else {
    $appRunnerSgId = $appRunnerSg.GroupId
}

$rdsSg = $securityGroups | Where-Object { $_.GroupName -eq $rdsSgName } | Select-Object -First 1
if (-not $rdsSg) {
    $rdsSgId = Invoke-AwsText -ArgList @(
        "ec2", "create-security-group",
        "--group-name", $rdsSgName,
        "--description", "WearHouse-staging-RDS-SG",
        "--vpc-id", $vpcId,
        "--tag-specifications", "ResourceType=security-group,Tags=[{Key=Name,Value=$rdsSgName},{Key=Project,Value=WearHouse},{Key=Environment,Value=staging}]",
        "--query", "GroupId"
    )
} else {
    $rdsSgId = $rdsSg.GroupId
}

$rdsSgDetail = (Invoke-AwsJson -ArgList @("ec2", "describe-security-groups", "--group-ids", $rdsSgId)).SecurityGroups[0]
$hasIngress = $false
foreach ($perm in $rdsSgDetail.IpPermissions) {
    if ($perm.FromPort -eq 5432 -and $perm.ToPort -eq 5432) {
        foreach ($pair in $perm.UserIdGroupPairs) {
            if ($pair.GroupId -eq $appRunnerSgId) {
                $hasIngress = $true
            }
        }
    }
}
if (-not $hasIngress) {
    Invoke-AwsProc -ArgList @("ec2", "authorize-security-group-ingress", "--group-id", $rdsSgId, "--ip-permissions", "IpProtocol=tcp,FromPort=5432,ToPort=5432,UserIdGroupPairs=[{GroupId=$appRunnerSgId}]", "--region", $region, "--no-cli-pager") | Out-Null
}

$dbSubnetGroups = (Invoke-AwsJson -ArgList @("rds", "describe-db-subnet-groups")).DBSubnetGroups
$existingDbSubnetGroup = $dbSubnetGroups | Where-Object { $_.DBSubnetGroupName -eq $dbSubnetGroup } | Select-Object -First 1
if (-not $existingDbSubnetGroup) {
    Invoke-AwsProc -ArgList @("rds", "create-db-subnet-group", "--db-subnet-group-name", $dbSubnetGroup, "--db-subnet-group-description", "WearHouse-staging-private-subnet-group", "--subnet-ids", $privateSubnetIds[0], $privateSubnetIds[1], $privateSubnetIds[2], "--tags", "Key=Project,Value=WearHouse", "Key=Environment,Value=staging", "Key=Name,Value=$dbSubnetGroup", "--region", $region, "--no-cli-pager") | Out-Null
}

$dbs = (Invoke-AwsJson -ArgList @("rds", "describe-db-instances")).DBInstances
$db = $dbs | Where-Object { $_.DBInstanceIdentifier -eq $dbIdentifier } | Select-Object -First 1
$retentionApplied = "existing"
if (-not $db) {
    $engineVersion = Invoke-AwsText -ArgList @("rds", "describe-db-engine-versions", "--engine", "postgres", "--engine-version", "16", "--default-only", "--query", "DBEngineVersions[0].EngineVersion")
    $orderable = Invoke-AwsText -ArgList @("rds", "describe-orderable-db-instance-options", "--engine", "postgres", "--engine-version", $engineVersion, "--query", "OrderableDBInstanceOptions[?DBInstanceClass=='db.t4g.micro'][0].DBInstanceClass")
    $dbClass = if ($orderable -and $orderable -ne "None") { "db.t4g.micro" } else { "db.t3.micro" }
    $lastError = ""
    foreach ($retention in @("1", "0")) {
        $createResult = Invoke-AwsTry -ArgList @(
            "rds", "create-db-instance",
            "--db-instance-identifier", $dbIdentifier,
            "--engine", "postgres",
            "--engine-version", $engineVersion,
            "--db-instance-class", $dbClass,
            "--allocated-storage", "20",
            "--storage-type", "gp3",
            "--storage-encrypted",
            "--master-username", $secretMap["DB_USER"],
            "--master-user-password", $secretMap["DB_PASSWORD"],
            "--db-name", $dbName,
            "--backup-retention-period", $retention,
            "--vpc-security-group-ids", $rdsSgId,
            "--db-subnet-group-name", $dbSubnetGroup,
            "--no-publicly-accessible",
            "--tags", "Key=Project,Value=WearHouse", "Key=Environment,Value=staging", "Key=Name,Value=$dbIdentifier"
        )
        if ($createResult.ExitCode -eq 0) {
            $retentionApplied = $retention
            break
        }
        $lastError = $createResult.StdErr
    }
    if ($retentionApplied -eq "existing") {
        throw "Failed to create RDS instance.`n$lastError"
    }
}

Invoke-AwsProc -ArgList @("rds", "wait", "db-instance-available", "--db-instance-identifier", $dbIdentifier, "--region", $region, "--no-cli-pager") | Out-Null
$dbInfo = Invoke-AwsJson -ArgList @("rds", "describe-db-instances", "--db-instance-identifier", $dbIdentifier)
$databaseUrl = "jdbc:postgresql://$($dbInfo.DBInstances[0].Endpoint.Address):$($dbInfo.DBInstances[0].Endpoint.Port)/$dbName"

$repos = (Invoke-AwsJson -ArgList @("ecr", "describe-repositories")).repositories
$repo = $repos | Where-Object { $_.repositoryName -eq $repoName } | Select-Object -First 1
if (-not $repo) {
    $repo = (Invoke-AwsJson -ArgList @("ecr", "create-repository", "--repository-name", $repoName, "--image-scanning-configuration", "scanOnPush=true", "--image-tag-mutability", "IMMUTABLE", "--tags", "Key=Project,Value=WearHouse", "Key=Environment,Value=staging")).repository
} elseif ($repo.imageTagMutability -ne "IMMUTABLE") {
    Invoke-AwsProc -ArgList @("ecr", "put-image-tag-mutability", "--repository-name", $repoName, "--image-tag-mutability", "IMMUTABLE", "--region", $region, "--no-cli-pager") | Out-Null
}

$bucketHead = Invoke-AwsTry -ArgList @("s3api", "head-bucket", "--bucket", $bucketName)
if ($bucketHead.ExitCode -ne 0) {
    $bucketCreate = Invoke-AwsTry -ArgList @("s3api", "create-bucket", "--bucket", $bucketName, "--create-bucket-configuration", "LocationConstraint=$region")
    if ($bucketCreate.ExitCode -ne 0 -and $bucketCreate.StdErr -notmatch "BucketAlreadyOwnedByYou") {
        throw "Failed to create bucket.`n$($bucketCreate.StdErr)"
    }
}
Invoke-AwsProc -ArgList @("s3api", "put-public-access-block", "--bucket", $bucketName, "--public-access-block-configuration", "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true", "--region", $region, "--no-cli-pager") | Out-Null

$accessTrustFile = Join-Path $env:TEMP "wearhouse-access-trust.json"
$instanceTrustFile = Join-Path $env:TEMP "wearhouse-instance-trust.json"
Set-Content -Path $accessTrustFile -Value '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"build.apprunner.amazonaws.com"},"Action":"sts:AssumeRole"}]}' -NoNewline
Set-Content -Path $instanceTrustFile -Value '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"tasks.apprunner.amazonaws.com"},"Action":"sts:AssumeRole"}]}' -NoNewline

$roles = (Invoke-AwsJson -ArgList @("iam", "list-roles")).Roles
$accessRole = $roles | Where-Object { $_.RoleName -eq $accessRoleName } | Select-Object -First 1
if (-not $accessRole) {
    $accessRole = (Invoke-AwsJson -ArgList @("iam", "create-role", "--role-name", $accessRoleName, "--assume-role-policy-document", "file://$accessTrustFile")).Role
}
Invoke-AwsProc -ArgList @("iam", "attach-role-policy", "--role-name", $accessRoleName, "--policy-arn", "arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess", "--no-cli-pager") | Out-Null

$roles = (Invoke-AwsJson -ArgList @("iam", "list-roles")).Roles
$instanceRole = $roles | Where-Object { $_.RoleName -eq $instanceRoleName } | Select-Object -First 1
if (-not $instanceRole) {
    $instanceRole = (Invoke-AwsJson -ArgList @("iam", "create-role", "--role-name", $instanceRoleName, "--assume-role-policy-document", "file://$instanceTrustFile")).Role
}

$secretValues = [ordered]@{
    DATABASE_URL = $databaseUrl
    DB_USER = $secretMap["DB_USER"]
    DB_PASSWORD = $secretMap["DB_PASSWORD"]
    JWT_SECRET = $secretMap["JWT_SECRET"]
    OPENAI_API_KEY = $secretMap["OPENAI_API_KEY"]
    WEATHER_KMA_SERVICE_KEY = $secretMap["WEATHER_KMA_SERVICE_KEY"]
}

$secrets = (Invoke-AwsJson -ArgList @("secretsmanager", "list-secrets")).SecretList
$secretArns = @{}
foreach ($entry in $secretValues.GetEnumerator()) {
    $secretName = "$secretPrefix$($entry.Key)"
    $secret = $secrets | Where-Object { $_.Name -eq $secretName } | Select-Object -First 1
    if (-not $secret) {
        $secret = Invoke-AwsJson -ArgList @("secretsmanager", "create-secret", "--name", $secretName, "--secret-string", $entry.Value, "--tags", "Key=Project,Value=WearHouse", "Key=Environment,Value=staging")
        $secretArns[$entry.Key] = $secret.ARN
    } else {
        Invoke-AwsProc -ArgList @("secretsmanager", "update-secret", "--secret-id", $secretName, "--secret-string", $entry.Value, "--region", $region, "--no-cli-pager") | Out-Null
        $secretArns[$entry.Key] = $secret.ARN
    }
}

$instancePolicy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Sid = "AllowS3BucketAccess"
            Effect = "Allow"
            Action = @("s3:ListBucket")
            Resource = @("arn:aws:s3:::$bucketName")
        },
        @{
            Sid = "AllowS3ObjectAccess"
            Effect = "Allow"
            Action = @("s3:GetObject", "s3:PutObject", "s3:DeleteObject")
            Resource = @("arn:aws:s3:::$bucketName/*")
        },
        @{
            Sid = "AllowSecretRead"
            Effect = "Allow"
            Action = @("secretsmanager:GetSecretValue", "kms:Decrypt")
            Resource = @($secretArns.Values)
        }
    )
} | ConvertTo-Json -Depth 10 -Compress

$instancePolicyFile = Join-Path $env:TEMP "wearhouse-instance-policy.json"
Set-Content -Path $instancePolicyFile -Value $instancePolicy -NoNewline
Invoke-AwsProc -ArgList @("iam", "put-role-policy", "--role-name", $instanceRoleName, "--policy-name", "wearhouse-staging-instance-inline", "--policy-document", "file://$instancePolicyFile", "--no-cli-pager") | Out-Null

$bucketPolicy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Sid = "DenyInsecureTransport"
            Effect = "Deny"
            Principal = "*"
            Action = "s3:*"
            Resource = @("arn:aws:s3:::$bucketName", "arn:aws:s3:::$bucketName/*")
            Condition = @{
                Bool = @{
                    "aws:SecureTransport" = "false"
                }
            }
        },
        @{
            Sid = "AllowInstanceRoleBucket"
            Effect = "Allow"
            Principal = @{ AWS = $instanceRole.Arn }
            Action = @("s3:ListBucket")
            Resource = "arn:aws:s3:::$bucketName"
        },
        @{
            Sid = "AllowInstanceRoleObjects"
            Effect = "Allow"
            Principal = @{ AWS = $instanceRole.Arn }
            Action = @("s3:GetObject", "s3:PutObject", "s3:DeleteObject")
            Resource = "arn:aws:s3:::$bucketName/*"
        }
    )
} | ConvertTo-Json -Depth 10 -Compress

$bucketPolicyFile = Join-Path $env:TEMP "wearhouse-bucket-policy.json"
Set-Content -Path $bucketPolicyFile -Value $bucketPolicy -NoNewline
Invoke-AwsProc -ArgList @("s3api", "put-bucket-policy", "--bucket", $bucketName, "--policy", "file://$bucketPolicyFile", "--region", $region, "--no-cli-pager") | Out-Null

$connectors = (Invoke-AwsJson -ArgList @("apprunner", "list-vpc-connectors")).VpcConnectors
$connector = $connectors | Where-Object { $_.VpcConnectorName -eq $vpcConnectorName } | Select-Object -First 1
if (-not $connector) {
    $connector = (Invoke-AwsJson -ArgList @("apprunner", "create-vpc-connector", "--vpc-connector-name", $vpcConnectorName, "--subnets", $privateSubnetIds[0], $privateSubnetIds[1], $privateSubnetIds[2], "--security-groups", $appRunnerSgId)).VpcConnector
}

for ($i = 0; $i -lt 60; $i++) {
    $desc = Invoke-AwsJson -ArgList @("apprunner", "describe-vpc-connector", "--vpc-connector-arn", $connector.VpcConnectorArn)
    if ($desc.VpcConnector.Status -eq "ACTIVE") {
        break
    }
    Start-Sleep -Seconds 10
    if ($i -eq 59) {
        throw "VPC connector did not become ACTIVE."
    }
}

[pscustomobject]@{
    region = $region
    vpc_id = $vpcId
    private_subnet_ids = $privateSubnetIds
    nat_gateway_id = $natGatewayId
    private_route_table_id = $privateRouteTableId
    app_runner_sg_id = $appRunnerSgId
    rds_sg_id = $rdsSgId
    rds_endpoint = $dbInfo.DBInstances[0].Endpoint.Address
    backup_retention_applied = $retentionApplied
    ecr_repository_uri = $repo.repositoryUri
    bucket = $bucketName
    access_role_arn = $accessRole.Arn
    instance_role_arn = $instanceRole.Arn
    vpc_connector_arn = $connector.VpcConnectorArn
    database_url = $databaseUrl
} | ConvertTo-Json -Depth 8
