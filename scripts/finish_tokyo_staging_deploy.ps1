param()

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$aws = (Get-Command aws -ErrorAction Stop).Source
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$region = "ap-northeast-1"
$accountId = (& $aws sts get-caller-identity --region $region --query Account --output text --no-cli-pager).Trim()

$bucketName = "wearhouse-staging-media-example"
$dbIdentifier = "wearhouse-staging-postgres"
$repoName = "wearhouse-backend-staging"
$serviceName = "wearhouse-staging-backend"
$secretPrefix = "wearhouse/staging/"
$appRunnerSgId = "sg-00000000000000004"
$privateSubnetIds = @("subnet-00000000000000007", "subnet-00000000000000006", "subnet-00000000000000005")
$accessRoleName = "wearhouse-staging-apprunner-access-role"
$instanceRoleName = "wearhouse-staging-apprunner-instance-role"
$vpcConnectorName = "wearhouse-staging-vpc-connector"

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
$dbInfo = Invoke-AwsJson -ArgList @("rds", "describe-db-instances", "--db-instance-identifier", $dbIdentifier)
$databaseUrl = "jdbc:postgresql://$($dbInfo.DBInstances[0].Endpoint.Address):$($dbInfo.DBInstances[0].Endpoint.Port)/wearhouse_staging"

$accessRole = (Invoke-AwsJson -ArgList @("iam", "get-role", "--role-name", $accessRoleName)).Role
$instanceRole = (Invoke-AwsJson -ArgList @("iam", "get-role", "--role-name", $instanceRoleName)).Role

$secrets = (Invoke-AwsJson -ArgList @("secretsmanager", "list-secrets")).SecretList
$secretValues = [ordered]@{
    DATABASE_URL = $databaseUrl
    DB_USER = $secretMap["DB_USER"]
    DB_PASSWORD = $secretMap["DB_PASSWORD"]
    JWT_SECRET = $secretMap["JWT_SECRET"]
    OPENAI_API_KEY = $secretMap["OPENAI_API_KEY"]
    WEATHER_KMA_SERVICE_KEY = $secretMap["WEATHER_KMA_SERVICE_KEY"]
}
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

$assumedRoleArnPattern = "arn:aws:sts::${accountId}:assumed-role/${instanceRoleName}/*"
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
Invoke-AwsProc -ArgList @("s3api", "put-public-access-block", "--bucket", $bucketName, "--public-access-block-configuration", "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true", "--region", $region, "--no-cli-pager") | Out-Null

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

$gitSha = (& git rev-parse --short HEAD).Trim()
$localImage = "wearhouse-backend-staging:$gitSha-rc"
$remoteImage = "${accountId}.dkr.ecr.${region}.amazonaws.com/${repoName}:$gitSha-rc"

$env:DOCKER_CONFIG = Join-Path $env:TEMP "wearhouse-docker-config"
New-Item -ItemType Directory -Force -Path $env:DOCKER_CONFIG | Out-Null

$loginPassword = (& $aws ecr get-login-password --region $region --no-cli-pager).Trim()
docker login --username AWS --password $loginPassword "$accountId.dkr.ecr.$region.amazonaws.com"
if ($LASTEXITCODE -ne 0) {
    throw "Docker ECR login failed."
}

& docker build -f (Join-Path $repoRoot "backend/Dockerfile") -t $localImage $repoRoot
if ($LASTEXITCODE -ne 0) {
    throw "Docker build failed."
}
& docker tag $localImage $remoteImage
if ($LASTEXITCODE -ne 0) {
    throw "Docker tag failed."
}
& docker push $remoteImage
if ($LASTEXITCODE -ne 0) {
    throw "Docker push failed."
}

$serviceConfig = @{
    ServiceName = $serviceName
    SourceConfiguration = @{
        AutoDeploymentsEnabled = $false
        AuthenticationConfiguration = @{
            AccessRoleArn = $accessRole.Arn
        }
        ImageRepository = @{
            ImageIdentifier = $remoteImage
            ImageRepositoryType = "ECR"
            ImageConfiguration = @{
                Port = "8080"
                RuntimeEnvironmentVariables = @{
                    JWT_ISSUER = "wearhouse"
                    STORAGE_PROVIDER = "s3_compatible"
                    S3_BUCKET_NAME = $bucketName
                    S3_REGION = $region
                    AWS_ENDPOINT_URL = ""
                    AWS_ENDPOINT_URL_S3 = ""
                    CLOTHING_ANALYSIS_PROVIDER = "openai"
                    CLOTHING_ANALYSIS_OPENAI_MODEL = "gpt-4.1-mini"
                    RECOMMENDATION_AI_PROVIDER = "openai"
                    OPENAI_BASE_URL = ""
                    OPENAI_MODEL = "gpt-4.1-mini"
                    VIRTUAL_TRY_ON_GENERATION_PROVIDER = "openai"
                    VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL = "s3://wearhouse-staging-media-example/M_160_1.png"
                    VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL = "gpt-image-1.5"
                    VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE = "1024x1536"
                    VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY = "high"
                    VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY = "high"
                    VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT = "jpeg"
                    WEATHER_KMA_BASE_URL = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
                    WEATHER_OPENMETEO_ENABLED = "true"
                    WEATHER_OPENMETEO_BASE_URL = "https://api.open-meteo.com/v1"
                    WEATHER_OPENMETEO_GEO_BASE_URL = "https://geocoding-api.open-meteo.com/v1"
                }
                RuntimeEnvironmentSecrets = @{
                    DATABASE_URL = $secretArns["DATABASE_URL"]
                    DB_USER = $secretArns["DB_USER"]
                    DB_PASSWORD = $secretArns["DB_PASSWORD"]
                    JWT_SECRET = $secretArns["JWT_SECRET"]
                    OPENAI_API_KEY = $secretArns["OPENAI_API_KEY"]
                    WEATHER_KMA_SERVICE_KEY = $secretArns["WEATHER_KMA_SERVICE_KEY"]
                }
            }
        }
    }
    InstanceConfiguration = @{
        Cpu = "1 vCPU"
        Memory = "2 GB"
        InstanceRoleArn = $instanceRole.Arn
    }
    HealthCheckConfiguration = @{
        Protocol = "TCP"
        Interval = 10
        Timeout = 5
        HealthyThreshold = 1
        UnhealthyThreshold = 5
    }
    NetworkConfiguration = @{
        EgressConfiguration = @{
            EgressType = "VPC"
            VpcConnectorArn = $connector.VpcConnectorArn
        }
        IngressConfiguration = @{
            IsPubliclyAccessible = $true
        }
        IpAddressType = "IPV4"
    }
    Tags = @(
        @{ Key = "Project"; Value = "WearHouse" },
        @{ Key = "Environment"; Value = "staging" }
    )
} | ConvertTo-Json -Depth 20

$serviceConfigFile = Join-Path $env:TEMP "wearhouse-apprunner-service.json"
Set-Content -Path $serviceConfigFile -Value $serviceConfig -NoNewline

$services = (Invoke-AwsJson -ArgList @("apprunner", "list-services")).ServiceSummaryList
$service = $services | Where-Object { $_.ServiceName -eq $serviceName } | Select-Object -First 1
if (-not $service) {
    $service = (Invoke-AwsJson -ArgList @("apprunner", "create-service", "--cli-input-json", "file://$serviceConfigFile")).Service
} else {
    $updateConfig = @{
        SourceConfiguration = @{
            AuthenticationConfiguration = @{
                AccessRoleArn = $accessRole.Arn
            }
            AutoDeploymentsEnabled = $false
            ImageRepository = @{
                ImageIdentifier = $remoteImage
                ImageRepositoryType = "ECR"
                ImageConfiguration = @{
                    Port = "8080"
                    RuntimeEnvironmentVariables = @{
                        JWT_ISSUER = "wearhouse"
                        STORAGE_PROVIDER = "s3_compatible"
                        S3_BUCKET_NAME = $bucketName
                        S3_REGION = $region
                        AWS_ENDPOINT_URL = ""
                        AWS_ENDPOINT_URL_S3 = ""
                        CLOTHING_ANALYSIS_PROVIDER = "openai"
                        CLOTHING_ANALYSIS_OPENAI_MODEL = "gpt-4.1-mini"
                        RECOMMENDATION_AI_PROVIDER = "openai"
                        OPENAI_BASE_URL = ""
                        OPENAI_MODEL = "gpt-4.1-mini"
                        VIRTUAL_TRY_ON_GENERATION_PROVIDER = "openai"
                        VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL = "s3://wearhouse-staging-media-example/M_160_1.png"
                        VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL = "gpt-image-1.5"
                        VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE = "1024x1536"
                        VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY = "high"
                        VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY = "high"
                        VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT = "jpeg"
                        WEATHER_KMA_BASE_URL = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
                        WEATHER_OPENMETEO_ENABLED = "true"
                        WEATHER_OPENMETEO_BASE_URL = "https://api.open-meteo.com/v1"
                        WEATHER_OPENMETEO_GEO_BASE_URL = "https://geocoding-api.open-meteo.com/v1"
                    }
                    RuntimeEnvironmentSecrets = @{
                        DATABASE_URL = $secretArns["DATABASE_URL"]
                        DB_USER = $secretArns["DB_USER"]
                        DB_PASSWORD = $secretArns["DB_PASSWORD"]
                        JWT_SECRET = $secretArns["JWT_SECRET"]
                        OPENAI_API_KEY = $secretArns["OPENAI_API_KEY"]
                        WEATHER_KMA_SERVICE_KEY = $secretArns["WEATHER_KMA_SERVICE_KEY"]
                    }
                }
            }
        }
        InstanceConfiguration = @{
            Cpu = "1 vCPU"
            Memory = "2 GB"
            InstanceRoleArn = $instanceRole.Arn
        }
        HealthCheckConfiguration = @{
            Protocol = "TCP"
            Interval = 10
            Timeout = 5
            HealthyThreshold = 1
            UnhealthyThreshold = 5
        }
        NetworkConfiguration = @{
            EgressConfiguration = @{
                EgressType = "VPC"
                VpcConnectorArn = $connector.VpcConnectorArn
            }
            IngressConfiguration = @{
                IsPubliclyAccessible = $true
            }
        }
    } | ConvertTo-Json -Depth 20
    $updateFile = Join-Path $env:TEMP "wearhouse-apprunner-update.json"
    Set-Content -Path $updateFile -Value $updateConfig -NoNewline
    $service = (Invoke-AwsJson -ArgList @("apprunner", "update-service", "--service-arn", $service.ServiceArn, "--cli-input-json", "file://$updateFile")).Service
}

for ($i = 0; $i -lt 90; $i++) {
    $serviceDesc = Invoke-AwsJson -ArgList @("apprunner", "describe-service", "--service-arn", $service.ServiceArn)
    $status = $serviceDesc.Service.Status
    if ($status -eq "RUNNING") {
        $service = $serviceDesc.Service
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

$baseUrl = "https://$($service.ServiceUrl)/api"
$sampleImage = Join-Path $repoRoot "mobile/assets/images/react-logo.png"
$email = "staging-smoke-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())@example.com"
$username = "staging-smoke-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())"
$signupBody = @{
    email = $email
    password = "Wear1234"
    username = $username
    display_name = "Staging Smoke"
} | ConvertTo-Json

$signup = Invoke-RestMethod -Method Post -Uri "$baseUrl/auth/signup" -ContentType "application/json" -Body $signupBody
$loginBody = @{
    email = $email
    password = "Wear1234"
} | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri "$baseUrl/auth/login" -ContentType "application/json" -Body $loginBody
$token = $login.data.access_token

$uploadRaw = & curl.exe -sS -X POST -H "Authorization: Bearer $token" -F "file=@$sampleImage" -F "media_type=image" "$baseUrl/media/upload"
if ($LASTEXITCODE -ne 0) {
    throw "Media upload request failed."
}
$upload = $uploadRaw | ConvertFrom-Json
if ($upload.PSObject.Properties.Name -contains "error") {
    throw "Media upload failed: $($upload.error.code) $($upload.error.message)"
}

$headers = @{ Authorization = "Bearer $token" }
$list = Invoke-RestMethod -Method Get -Uri "$baseUrl/media?page=1&page_size=5" -Headers $headers
$media = Invoke-RestMethod -Method Get -Uri "$baseUrl/media/$($upload.data.id)" -Headers $headers
$signedStatus = (& curl.exe -sS -o NUL -w "%{http_code}" "$($upload.data.storage_url)").Trim()

[pscustomobject]@{
    service_url = $service.ServiceUrl
    database_url = $databaseUrl
    upload_media_id = $upload.data.id
    media_status = $media.data.status
    media_count = $list.pagination.total_items
    signed_url_http_status = $signedStatus
} | ConvertTo-Json -Depth 5
