param(
    [string]$BucketName = "wearhouse-storage"
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$region = "ap-northeast-1"
$functionName = "wearhouse-staging-bucket-reference-check"
$roleName = "wearhouse-staging-bucket-reference-check-role"
$policyName = "wearhouse-staging-bucket-reference-check-policy"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$workDir = Join-Path $repoRoot ".tmp-rds-reference-check"
$packageDir = Join-Path $workDir "package"
$handlerPath = Join-Path $packageDir "index.mjs"
$zipPath = Join-Path $workDir "lambda.zip"
$subnetIds = @("subnet-00000000000000007", "subnet-00000000000000006", "subnet-00000000000000005")
$lambdaSecurityGroupId = "sg-00000000000000004"
$databaseUrlSecretId = "wearhouse/staging/DATABASE_URL"
$dbUserSecretId = "wearhouse/staging/DB_USER"
$dbPasswordSecretId = "wearhouse/staging/DB_PASSWORD"

function Invoke-Aws {
    param(
        [string[]]$ArgList,
        [switch]$AllowFailure
    )

    $stdoutFile = Join-Path $env:TEMP ([guid]::NewGuid().ToString() + ".out")
    $stderrFile = Join-Path $env:TEMP ([guid]::NewGuid().ToString() + ".err")

    try {
        $process = Start-Process -FilePath "aws" -ArgumentList ($ArgList + @("--region", $region, "--no-cli-pager")) `
            -NoNewWindow -PassThru -Wait -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile
        $stdout = if (Test-Path $stdoutFile) { Get-Content -Raw -LiteralPath $stdoutFile } else { "" }
        $stderr = if (Test-Path $stderrFile) { Get-Content -Raw -LiteralPath $stderrFile } else { "" }

        if (-not $AllowFailure -and $process.ExitCode -ne 0) {
            throw "AWS command failed ($($process.ExitCode)): $($ArgList -join ' ')`n$stderr"
        }

        [pscustomobject]@{
            ExitCode = $process.ExitCode
            Output = $stdout
            Error = $stderr
        }
    } finally {
        Remove-Item -LiteralPath $stdoutFile, $stderrFile -ErrorAction SilentlyContinue
    }
}

function Invoke-AwsJson {
    param([string[]]$ArgList)

    $result = Invoke-Aws -ArgList ($ArgList + @("--output", "json"))
    if ([string]::IsNullOrWhiteSpace($result.Output)) {
        return $null
    }
    $result.Output | ConvertFrom-Json
}

function Remove-TempLambda {
    Invoke-Aws -ArgList @("lambda", "delete-function", "--function-name", $functionName) -AllowFailure | Out-Null
    Invoke-Aws -ArgList @("iam", "delete-role-policy", "--role-name", $roleName, "--policy-name", $policyName) -AllowFailure | Out-Null
    Invoke-Aws -ArgList @("iam", "detach-role-policy", "--role-name", $roleName, "--policy-arn", "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole") -AllowFailure | Out-Null
    Invoke-Aws -ArgList @("iam", "delete-role", "--role-name", $roleName) -AllowFailure | Out-Null
}

Remove-Item -Recurse -Force -LiteralPath $workDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $packageDir | Out-Null

$handler = @'
import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import pg from "pg";

const secrets = new SecretsManagerClient({ region: process.env.AWS_REGION });

async function secretValue(secretId) {
  const result = await secrets.send(new GetSecretValueCommand({ SecretId: secretId }));
  return result.SecretString;
}

function parseJdbcUrl(jdbcUrl) {
  const url = jdbcUrl.replace(/^jdbc:/, "");
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    database: parsed.pathname.replace(/^\//, ""),
  };
}

export async function handler(event) {
  const bucketName = event.bucketName;
  const databaseUrl = await secretValue(process.env.DATABASE_URL_SECRET_ID);
  const user = await secretValue(process.env.DB_USER_SECRET_ID);
  const password = await secretValue(process.env.DB_PASSWORD_SECRET_ID);
  const connection = parseJdbcUrl(databaseUrl);
  const client = new pg.Client({
    ...connection,
    user,
    password,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    const pattern = `s3://${bucketName}/%`;
    const countSql = `
      SELECT 'media_assets.storage_url' AS source, COUNT(*)::int AS count
      FROM media_assets
      WHERE storage_url LIKE $1
      UNION ALL
      SELECT 'clothing_items.image_url' AS source, COUNT(*)::int AS count
      FROM clothing_items
      WHERE image_url LIKE $1
      UNION ALL
      SELECT 'users.profile_image_url' AS source, COUNT(*)::int AS count
      FROM users
      WHERE profile_image_url LIKE $1
    `;
    const counts = await client.query(countSql, [pattern]);
    return {
      bucketName,
      counts: counts.rows,
      hasReferences: counts.rows.some((row) => row.count > 0),
    };
  } finally {
    await client.end();
  }
}
'@
Set-Content -Encoding UTF8 -LiteralPath $handlerPath -Value $handler

Push-Location $packageDir
try {
    & npm init -y | Out-Null
    & npm install pg @aws-sdk/client-secrets-manager | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "npm install failed."
    }
} finally {
    Pop-Location
}

Compress-Archive -Path (Join-Path $packageDir "*") -DestinationPath $zipPath -Force

Remove-TempLambda

$trustPolicy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Effect = "Allow"
            Principal = @{ Service = "lambda.amazonaws.com" }
            Action = "sts:AssumeRole"
        }
    )
} | ConvertTo-Json -Depth 10 -Compress
$trustPolicyPath = Join-Path $workDir "trust-policy.json"
Set-Content -Encoding ascii -LiteralPath $trustPolicyPath -Value $trustPolicy

$role = Invoke-AwsJson -ArgList @("iam", "create-role", "--role-name", $roleName, "--assume-role-policy-document", "file://$trustPolicyPath")
$roleArn = $role.Role.Arn
Invoke-Aws -ArgList @("iam", "attach-role-policy", "--role-name", $roleName, "--policy-arn", "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole") | Out-Null

$secretArns = @(
    "arn:aws:secretsmanager:${region}:000000000000:secret:wearhouse/staging/DATABASE_URL-*",
    "arn:aws:secretsmanager:${region}:000000000000:secret:wearhouse/staging/DB_USER-*",
    "arn:aws:secretsmanager:${region}:000000000000:secret:wearhouse/staging/DB_PASSWORD-*"
)
$inlinePolicy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Effect = "Allow"
            Action = @("secretsmanager:GetSecretValue")
            Resource = $secretArns
        }
    )
} | ConvertTo-Json -Depth 10 -Compress
$inlinePolicyPath = Join-Path $workDir "inline-policy.json"
Set-Content -Encoding ascii -LiteralPath $inlinePolicyPath -Value $inlinePolicy
Invoke-Aws -ArgList @("iam", "put-role-policy", "--role-name", $roleName, "--policy-name", $policyName, "--policy-document", "file://$inlinePolicyPath") | Out-Null

Start-Sleep -Seconds 20

$subnetArg = $subnetIds -join ","
$envJson = @{
    Variables = @{
        DATABASE_URL_SECRET_ID = $databaseUrlSecretId
        DB_USER_SECRET_ID = $dbUserSecretId
        DB_PASSWORD_SECRET_ID = $dbPasswordSecretId
    }
} | ConvertTo-Json -Depth 5 -Compress
$envPath = Join-Path $workDir "lambda-env.json"
Set-Content -Encoding ascii -LiteralPath $envPath -Value $envJson

Invoke-Aws -ArgList @(
    "lambda", "create-function",
    "--function-name", $functionName,
    "--runtime", "nodejs20.x",
    "--handler", "index.handler",
    "--role", $roleArn,
    "--zip-file", "fileb://$zipPath",
    "--timeout", "30",
    "--memory-size", "256",
    "--vpc-config", "SubnetIds=$subnetArg,SecurityGroupIds=$lambdaSecurityGroupId",
    "--environment", "file://$envPath"
) | Out-Null

for ($i = 0; $i -lt 60; $i++) {
    $functionState = Invoke-AwsJson -ArgList @(
        "lambda", "get-function-configuration",
        "--function-name", $functionName
    )
    if ($functionState.State -eq "Active") {
        break
    }
    if ($functionState.State -eq "Failed") {
        throw "Lambda function entered Failed state: $($functionState.StateReason)"
    }
    Start-Sleep -Seconds 5
    if ($i -eq 59) {
        throw "Lambda function did not become Active."
    }
}

$payloadPath = Join-Path $workDir "payload.json"
Set-Content -Encoding ascii -LiteralPath $payloadPath -Value (@{ bucketName = $BucketName } | ConvertTo-Json -Compress)
$responsePath = Join-Path $workDir "response.json"

try {
    Invoke-Aws -ArgList @(
        "lambda", "invoke",
        "--function-name", $functionName,
        "--cli-binary-format", "raw-in-base64-out",
        "--payload", "file://$payloadPath",
        $responsePath
    ) | Out-Null
    Get-Content -Encoding UTF8 -LiteralPath $responsePath
} finally {
    Remove-TempLambda
}
