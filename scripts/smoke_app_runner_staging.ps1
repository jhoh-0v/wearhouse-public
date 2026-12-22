param(
    [string]$BaseUrl = "https://api.staging.example.invalid/api",
    [switch]$IncludeVirtualTryOn
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$smokeDir = Join-Path $repoRoot ".tmp-smoke"
New-Item -ItemType Directory -Force -Path $smokeDir | Out-Null

function New-JsonFile {
    param([hashtable]$Body)

    $path = Join-Path $smokeDir ("wearhouse-smoke-" + [guid]::NewGuid() + ".json")
    $Body | ConvertTo-Json -Compress -Depth 8 | Set-Content -NoNewline -Encoding ASCII -LiteralPath $path
    $path
}

function Convert-JsonResponse {
    param(
        [string]$Raw,
        [string]$Step
    )

    if ([string]::IsNullOrWhiteSpace($Raw)) {
        throw "$Step failed: empty response"
    }

    $parsed = $Raw | ConvertFrom-Json
    if ($parsed.PSObject.Properties.Name -contains "error") {
        throw "$Step failed: $($parsed.error.code) $($parsed.error.message)"
    }
    $parsed
}

function Invoke-JsonPost {
    param(
        [string]$Uri,
        [hashtable]$Body,
        [hashtable]$Headers = @{},
        [string]$Step
    )

    $jsonFile = New-JsonFile $Body
    $args = @("-sS", "--retry", "5", "--retry-delay", "2", "--retry-connrefused", "--retry-all-errors", "--max-time", "120", "-X", "POST")
    foreach ($header in $Headers.GetEnumerator()) {
        $args += @("-H", "$($header.Key): $($header.Value)")
    }
    $args += @("-H", "Content-Type: application/json", "--data-binary", "@$jsonFile", $Uri)

    $raw = & curl.exe @args
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed: curl exit code $LASTEXITCODE"
    }
    Convert-JsonResponse -Raw $raw -Step $Step
}

function Invoke-JsonGet {
    param(
        [string]$Uri,
        [hashtable]$Headers = @{},
        [string]$Step
    )

    $args = @("-sS", "--retry", "5", "--retry-delay", "2", "--retry-connrefused", "--retry-all-errors", "--max-time", "120", "-X", "GET")
    foreach ($header in $Headers.GetEnumerator()) {
        $args += @("-H", "$($header.Key): $($header.Value)")
    }
    $args += $Uri

    $raw = & curl.exe @args
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed: curl exit code $LASTEXITCODE"
    }
    Convert-JsonResponse -Raw $raw -Step $Step
}

function Invoke-MultipartPost {
    param(
        [string]$Uri,
        [array]$FormParts,
        [hashtable]$Headers = @{},
        [string]$Step
    )

    $args = @("-sS", "--retry", "5", "--retry-delay", "2", "--retry-connrefused", "--retry-all-errors", "--max-time", "120", "-X", "POST")
    foreach ($header in $Headers.GetEnumerator()) {
        $args += @("-H", "$($header.Key): $($header.Value)")
    }
    foreach ($part in $FormParts) {
        $args += @("-F", $part)
    }
    $args += $Uri

    $raw = & curl.exe @args
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed: curl exit code $LASTEXITCODE"
    }
    Convert-JsonResponse -Raw $raw -Step $Step
}

$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$email = "codexsmoke$timestamp@example.com"
$username = "codex_smoke_$timestamp"
$password = "Password123"
$sampleImage = Resolve-Path (Join-Path $repoRoot "mobile/assets/images/react-logo.png")

$signup = Invoke-JsonPost `
    -Uri "$BaseUrl/auth/signup" `
    -Step "signup" `
    -Body @{
        email = $email
        password = $password
        username = $username
        display_name = "Codex Smoke"
    }

$login = Invoke-JsonPost `
    -Uri "$BaseUrl/auth/login" `
    -Step "login" `
    -Body @{
        email = $email
        password = $password
    }

$authHeaders = @{ Authorization = "Bearer $($login.data.access_token)" }

$media = Invoke-MultipartPost `
    -Uri "$BaseUrl/media/upload" `
    -Step "media upload" `
    -Headers $authHeaders `
    -FormParts @(
        "file=@$sampleImage",
        "media_type=image"
    )

$signedUrlStatus = (& curl.exe -sS --retry 5 --retry-delay 2 --retry-connrefused --retry-all-errors --max-time 120 -o NUL -w "%{http_code}" "$($media.data.storage_url)").Trim()
if ($LASTEXITCODE -ne 0) {
    throw "signed URL check failed: curl exit code $LASTEXITCODE"
}
$mediaGet = Invoke-JsonGet `
    -Uri "$BaseUrl/media/$($media.data.id)" `
    -Step "media get" `
    -Headers $authHeaders

$closetTop = Invoke-MultipartPost `
    -Uri "$BaseUrl/closet/items/upload" `
    -Step "closet top upload" `
    -Headers $authHeaders `
    -FormParts @(
        "image=@$sampleImage",
        "title=Smoke Top",
        "category=top",
        "season=all_season"
    )

$closetBottom = Invoke-MultipartPost `
    -Uri "$BaseUrl/closet/items/upload" `
    -Step "closet bottom upload" `
    -Headers $authHeaders `
    -FormParts @(
        "image=@$sampleImage",
        "title=Smoke Bottom",
        "category=bottom",
        "season=all_season"
    )

$closetTopGet = Invoke-JsonGet `
    -Uri "$BaseUrl/closet/items/$($closetTop.data.id)" `
    -Step "closet top get" `
    -Headers $authHeaders

$closetBottomGet = Invoke-JsonGet `
    -Uri "$BaseUrl/closet/items/$($closetBottom.data.id)" `
    -Step "closet bottom get" `
    -Headers $authHeaders

$post = Invoke-JsonPost `
    -Uri "$BaseUrl/posts" `
    -Step "community post" `
    -Headers $authHeaders `
    -Body @{
        title = "Smoke Post"
        content = "AWS staging smoke post"
        visibility = "public"
        media_asset_ids = @($media.data.id)
        clothing_item_ids = @($closetTop.data.id, $closetBottom.data.id)
        hashtags = @("smoke", "aws")
    }

$postGet = Invoke-JsonGet `
    -Uri "$BaseUrl/posts/$($post.data.id)" `
    -Step "community post get" `
    -Headers $authHeaders

$virtualTryOnStatus = "skipped"
$virtualTryOnCode = $null
$virtualTryOnMediaId = $null
$virtualTryOnSignedUrlStatus = $null
if ($IncludeVirtualTryOn) {
    try {
        $virtualTryOn = Invoke-JsonPost `
            -Uri "$BaseUrl/virtual-tryon/previews" `
            -Step "virtual try-on preview" `
            -Headers $authHeaders `
            -Body @{
                clothing_item_ids = @($closetTop.data.id, $closetBottom.data.id)
            }

        $virtualTryOnStatus = "ok"
        $virtualTryOnMediaId = $virtualTryOn.data.id
        $virtualTryOnSignedUrlStatus = (& curl.exe -sS --retry 5 --retry-delay 2 --retry-connrefused --retry-all-errors --max-time 120 -o NUL -w "%{http_code}" "$($virtualTryOn.data.storage_url)").Trim()
        if ($LASTEXITCODE -ne 0) {
            throw "virtual try-on signed URL check failed: curl exit code $LASTEXITCODE"
        }
    } catch {
        $virtualTryOnStatus = "error"
        if ($_.Exception.Message -match "virtual try-on preview failed: ([A-Z0-9_]+)") {
            $virtualTryOnCode = $Matches[1]
        } else {
            $virtualTryOnCode = $_.Exception.Message
        }
    }
}

$recommendationStatus = "ok"
$recommendationCode = $null
$recommendationId = $null
try {
    $recommendation = Invoke-JsonPost `
        -Uri "$BaseUrl/recommendations/generate" `
        -Step "recommendation generate" `
        -Headers $authHeaders `
        -Body @{
            occasion = "daily"
            weather_condition = "clear"
            temperature_celsius = 20.0
            preferred_style = "casual"
        }
    $recommendationId = $recommendation.data.id
} catch {
    $recommendationStatus = "error"
    if ($_.Exception.Message -match "recommendation generate failed: ([A-Z0-9_]+)") {
        $recommendationCode = $Matches[1]
    } else {
        $recommendationCode = $_.Exception.Message
    }
}

[pscustomobject]@{
    base_url = $BaseUrl
    signup_user_id = $signup.data.user.id
    login = "ok"
    media_upload_id = $media.data.id
    media_get_id = $mediaGet.data.id
    signed_url_http_status = $signedUrlStatus
    closet_item_ids = @($closetTop.data.id, $closetBottom.data.id)
    closet_get_ids = @($closetTopGet.data.id, $closetBottomGet.data.id)
    post_id = $post.data.id
    post_get_id = $postGet.data.id
    virtual_try_on_status = $virtualTryOnStatus
    virtual_try_on_code = $virtualTryOnCode
    virtual_try_on_media_id = $virtualTryOnMediaId
    virtual_try_on_signed_url_http_status = $virtualTryOnSignedUrlStatus
    recommendation_status = $recommendationStatus
    recommendation_code = $recommendationCode
    recommendation_id = $recommendationId
} | ConvertTo-Json -Depth 8
