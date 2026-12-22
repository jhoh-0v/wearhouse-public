param(
    [string]$BaseUrl = "http://localhost:18080/api",
    [string]$SampleImagePath = "mobile/assets/images/react-logo.png"
)

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$imagePath = Join-Path $repoRoot $SampleImagePath
$dockerConfigDir = Join-Path $repoRoot ".docker-temp"

if (-not (Test-Path $imagePath)) {
    throw "Sample image not found: $SampleImagePath"
}

if (-not (Test-Path $dockerConfigDir)) {
    New-Item -ItemType Directory -Path $dockerConfigDir | Out-Null
}

[Environment]::SetEnvironmentVariable("DOCKER_CONFIG", $dockerConfigDir, "Process")

$email = "staging-smoke-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())@example.com"
$username = "staging-smoke-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())"
$signupPayload = @{
    email = $email
    password = "Wear1234"
    username = $username
    display_name = "Staging Smoke"
} | ConvertTo-Json

$signupResponse = Invoke-RestMethod -Method Post -Uri "$BaseUrl/auth/signup" -ContentType "application/json" -Body $signupPayload
$loginPayload = @{
    email = $email
    password = "Wear1234"
} | ConvertTo-Json
$loginResponse = Invoke-RestMethod -Method Post -Uri "$BaseUrl/auth/login" -ContentType "application/json" -Body $loginPayload
$token = $loginResponse.data.access_token

$headers = @{
    Authorization = "Bearer $token"
}

$uploadArgs = @(
    "-sS",
    "-X", "POST",
    "-H", "Authorization: Bearer $token",
    "-F", "file=@$imagePath",
    "-F", "media_type=image",
    "$BaseUrl/media/upload"
)

$uploadRaw = & curl.exe @uploadArgs
if ($LASTEXITCODE -ne 0) {
    throw "Media upload request failed."
}

$uploadResponse = $uploadRaw | ConvertFrom-Json
$mediaId = $uploadResponse.data.id
$storageUrl = $uploadResponse.data.storage_url

$result = [ordered]@{
    base_url = $BaseUrl
    user_email = $email
    signup_status = "ok"
    login_status = "ok"
    upload_status = "unknown"
    upload_error_code = $null
    upload_error_message = $null
    uploaded_media_id = $mediaId
    uploaded_storage_url = $storageUrl
    media_count = $null
    media_status = $null
    signed_url_http_status = $null
}

if ($uploadResponse.error) {
    $result.upload_status = "error"
    $result.upload_error_code = $uploadResponse.error.code
    $result.upload_error_message = $uploadResponse.error.message
    [pscustomobject]$result
    return
}

$result.upload_status = "ok"

$listResponse = Invoke-RestMethod -Method Get -Uri "$BaseUrl/media?page=1&page_size=5" -Headers $headers
$mediaResponse = Invoke-RestMethod -Method Get -Uri "$BaseUrl/media/$mediaId" -Headers $headers

$backendContainerNetwork = docker inspect wearhouse-staging-backend --format "{{range `$k, `$v := .NetworkSettings.Networks}}{{`$k}}{{end}}"
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($backendContainerNetwork)) {
    throw "Could not resolve the backend container network."
}

$storageStatus = docker run --rm --network $backendContainerNetwork curlimages/curl:8.7.1 `
    -sS -o /dev/null -w "%{http_code}" "$storageUrl"

if ($LASTEXITCODE -ne 0) {
    throw "Signed URL retrieval check failed."
}

[pscustomobject]@{
    base_url = $BaseUrl
    user_email = $email
    signup_status = "ok"
    login_status = "ok"
    upload_status = "ok"
    upload_error_code = $null
    upload_error_message = $null
    uploaded_media_id = $mediaId
    uploaded_storage_url = $storageUrl
    media_count = $listResponse.pagination.total_items
    media_status = $mediaResponse.data.status
    signed_url_http_status = $storageStatus
}
