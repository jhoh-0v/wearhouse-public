param(
    [string]$BaseUrl = "http://localhost:8080/api",
    [string]$Identifier = "",
    [string]$Email = "",
    [string]$Password = "",
    [string]$ImageManifestPath = "",
    [string]$ActualPhotoSmokeReportPath = "",
    [string]$ProviderDispatchManifestPath = "",
    [string[]]$ImagePaths = @(),
    [int]$MaxUploadItems = 4,
    [string]$ExpectedClothingAnalysisProvider = "openai",
    [string]$ExpectedRecommendationProvider = "openai",
    [string]$ExpectedVirtualTryOnProvider = "openai",
    [switch]$IncludeVirtualTryOn,
    [switch]$AllowPaidProviderCalls,
    [string]$Output = "ai\.local_data\quality_gates\fresh_provider_ai_smoke_report.json"
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$outputPath = if ([System.IO.Path]::IsPathRooted($Output)) { $Output } else { Join-Path $repoRoot $Output }
$tmpDir = Join-Path $repoRoot "ai\.local_data\quality_gates\fresh-provider-smoke-tmp"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $outputPath) | Out-Null
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Net.Http

function Write-SmokeReport {
    param([hashtable]$Report, [int]$ExitCode = 0)

    $Report.generated_at = [DateTimeOffset]::UtcNow.ToString("o")
    $Report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $outputPath -Encoding UTF8
    $Report | ConvertTo-Json -Depth 12
    exit $ExitCode
}

function New-JsonFile {
    param([hashtable]$Body)

    $path = Join-Path $tmpDir ("fresh-ai-smoke-" + [guid]::NewGuid() + ".json")
    $Body | ConvertTo-Json -Compress -Depth 12 | Set-Content -Encoding UTF8 -LiteralPath $path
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

function Resolve-SmokeMediaUrl {
    param([string]$StorageUrl)

    if ([string]::IsNullOrWhiteSpace($StorageUrl)) {
        return ""
    }

    if ($StorageUrl.StartsWith("http://", [System.StringComparison]::OrdinalIgnoreCase) `
        -or $StorageUrl.StartsWith("https://", [System.StringComparison]::OrdinalIgnoreCase)) {
        return $StorageUrl
    }

    $baseUri = [System.Uri]$BaseUrl
    $origin = $baseUri.GetLeftPart([System.UriPartial]::Authority)
    if ($StorageUrl.StartsWith("/", [System.StringComparison]::Ordinal)) {
        return "$origin$StorageUrl"
    }

    $apiBase = [System.Uri]($BaseUrl.TrimEnd("/") + "/")
    return ([System.Uri]::new($apiBase, $StorageUrl)).ToString()
}

function Get-VirtualTryOnImageQuality {
    param([string]$StorageUrl)

    $warnings = @()
    $errors = @()
    if ([string]::IsNullOrWhiteSpace($StorageUrl)) {
        return [ordered]@{
            evaluated = $false
            fetched = $false
            visual_quality_passed = $false
            byte_length = 0
            error_count = 1
            warnings = @()
            errors = @("missing_storage_url")
        }
    }

    $client = $null
    $stream = $null
    $image = $null
    $thumb = $null
    $graphics = $null
    try {
        $resolvedUrl = Resolve-SmokeMediaUrl -StorageUrl $StorageUrl
        $client = [System.Net.Http.HttpClient]::new()
        $client.Timeout = [TimeSpan]::FromSeconds(60)
        $bytes = $client.GetByteArrayAsync($resolvedUrl).GetAwaiter().GetResult()
        $byteLength = $bytes.Length
        if ($byteLength -le 0) {
            $errors += "empty_image_response"
            return [ordered]@{
                evaluated = $true
                fetched = $false
                visual_quality_passed = $false
                byte_length = $byteLength
                error_count = $errors.Count
                warnings = @($warnings)
                errors = @($errors)
            }
        }

        $stream = [System.IO.MemoryStream]::new($bytes)
        $image = [System.Drawing.Image]::FromStream($stream)
        $thumb = [System.Drawing.Bitmap]::new(64, 64)
        $graphics = [System.Drawing.Graphics]::FromImage($thumb)
        $graphics.DrawImage($image, 0, 0, 64, 64)

        $sum = 0.0
        $sumSquared = 0.0
        $count = 0
        $uniqueColors = [System.Collections.Generic.HashSet[int]]::new()
        for ($y = 0; $y -lt 64; $y++) {
            for ($x = 0; $x -lt 64; $x++) {
                $pixel = $thumb.GetPixel($x, $y)
                $luminance = ($pixel.R + $pixel.G + $pixel.B) / 3.0
                $sum += $luminance
                $sumSquared += $luminance * $luminance
                $count += 1
                [void]$uniqueColors.Add($pixel.ToArgb())
            }
        }
        $mean = $sum / $count
        $variance = [Math]::Max(0.0, ($sumSquared / $count) - ($mean * $mean))
        $channelStdDev = [Math]::Sqrt($variance)
        $uniqueColorCount = $uniqueColors.Count
        $passed = (
            $mean -ge 5.0 `
            -and $mean -le 250.0 `
            -and $channelStdDev -ge 8.0 `
            -and $uniqueColorCount -ge 32
        )
        if (-not $passed) {
            $errors += "visual_quality_low_detail"
        }

        [ordered]@{
            evaluated = $true
            fetched = $true
            visual_quality_passed = $passed
            byte_length = $byteLength
            width = $image.Width
            height = $image.Height
            mean_luminance = [Math]::Round($mean, 4)
            channel_stddev = [Math]::Round($channelStdDev, 4)
            unique_color_count_64px = $uniqueColorCount
            error_count = $errors.Count
            warnings = @($warnings)
            errors = @($errors)
        }
    } catch {
        $errors += "image_quality_probe_failed"
        [ordered]@{
            evaluated = $true
            fetched = $false
            visual_quality_passed = $false
            byte_length = 0
            error_count = $errors.Count
            warnings = @($warnings)
            errors = @($errors)
        }
    } finally {
        if ($null -ne $graphics) { $graphics.Dispose() }
        if ($null -ne $thumb) { $thumb.Dispose() }
        if ($null -ne $image) { $image.Dispose() }
        if ($null -ne $stream) { $stream.Dispose() }
        if ($null -ne $client) { $client.Dispose() }
    }
}

function Invoke-JsonPost {
    param(
        [string]$Uri,
        [hashtable]$Body,
        [hashtable]$Headers = @{},
        [string]$Step
    )

    $jsonFile = New-JsonFile $Body
    $args = @("-sS", "--retry", "2", "--retry-delay", "2", "--max-time", "180", "-X", "POST")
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

    $args = @("-sS", "--retry", "2", "--retry-delay", "2", "--max-time", "120", "-X", "GET")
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

    $args = @("-sS", "--retry", "2", "--retry-delay", "2", "--max-time", "240", "-X", "POST")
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

function Get-ExistingClosetItemIds {
    param([hashtable]$Headers)

    $ids = New-Object System.Collections.Generic.List[string]
    $page = 1
    $pageSize = 100
    while ($page -le 20) {
        $closetPage = Invoke-JsonGet `
            -Uri "$BaseUrl/closet/items?page=$page&page_size=$pageSize" `
            -Headers $Headers `
            -Step "closet list page $page"
        foreach ($item in @($closetPage.items)) {
            $id = [string]$item.id
            if (-not [string]::IsNullOrWhiteSpace($id)) {
                $ids.Add($id)
            }
        }

        $totalPages = 1
        if ($null -ne $closetPage.pagination -and $null -ne $closetPage.pagination.total_pages) {
            $totalPages = [int]$closetPage.pagination.total_pages
        }
        if ($page -ge $totalPages) {
            break
        }
        $page += 1
    }

    @($ids | Select-Object -Unique)
}

function Resolve-ActualPhotoSmokeReportPath {
    $reportPath = $ActualPhotoSmokeReportPath
    if (-not $reportPath) {
        $reportPath = $env:WEARHOUSE_ACTUAL_PHOTO_SMOKE_REPORT
    }
    if (-not $reportPath) {
        $reportPath = Join-Path $repoRoot "ai\.local_data\quality_gates\actual_photo_ai_smoke_report.json"
    }

    if ([System.IO.Path]::IsPathRooted($reportPath)) {
        return $reportPath
    }
    Join-Path $repoRoot $reportPath
}

function Get-CropReadinessRowsByFilename {
    $resolvedReportPath = Resolve-ActualPhotoSmokeReportPath
    $byFilename = @{}
    if (-not (Test-Path -LiteralPath $resolvedReportPath)) {
        return $byFilename
    }

    $report = Get-Content -LiteralPath $resolvedReportPath -Raw | ConvertFrom-Json
    foreach ($cropRow in @($report.crop_readiness.rows)) {
        $filename = [string]$cropRow.filename
        if (-not [string]::IsNullOrWhiteSpace($filename)) {
            $byFilename[$filename.ToLowerInvariant()] = $cropRow
        }
    }
    $byFilename
}

function Resolve-ProviderDispatchManifestPath {
    $reportPath = $ProviderDispatchManifestPath
    if (-not $reportPath) {
        $reportPath = $env:WEARHOUSE_ACTUAL_PHOTO_PROVIDER_DISPATCH_MANIFEST
    }
    if (-not $reportPath) {
        return ""
    }

    if ([System.IO.Path]::IsPathRooted($reportPath)) {
        return $reportPath
    }
    Join-Path $repoRoot $reportPath
}

function Resolve-SmokeImageFilePath {
    param([string]$Path)

    if ([string]::IsNullOrWhiteSpace($Path)) {
        return ""
    }
    if ([System.IO.Path]::IsPathRooted($Path)) {
        return $Path
    }
    Join-Path $repoRoot $Path
}

function Get-ProviderReadyDispatchItems {
    $dispatchPath = Resolve-ProviderDispatchManifestPath
    if (-not $dispatchPath -or -not (Test-Path -LiteralPath $dispatchPath)) {
        return @()
    }

    $manifest = Get-Content -LiteralPath $dispatchPath -Raw | ConvertFrom-Json
    @($manifest.provider_ready | Where-Object {
        $sourceFile = Resolve-SmokeImageFilePath -Path ([string]$_.source_file)
        $_.provider_dispatch -eq "send_to_provider" -and $sourceFile -and (Test-Path -LiteralPath $sourceFile)
    } | ForEach-Object {
        $sourceFile = Resolve-SmokeImageFilePath -Path ([string]$_.source_file)
        [pscustomobject]@{
            file = $sourceFile
            expected_category = [string]$_.category
            filename = [string]$_.filename
            provider_dispatch = [string]$_.provider_dispatch
            review_flag_count = @((Get-OptionalObjectProperty -Object $_ -Name "review_flags")).Count
            edge_touch_count = [int](Get-OptionalObjectProperty -Object $_ -Name "edge_touch_count")
            crop_area_rank = -1.0 * [double](Get-OptionalObjectProperty -Object $_ -Name "crop_area_ratio")
            selection_source = "provider_dispatch_manifest"
        }
    })
}

function Get-OptionalObjectProperty {
    param(
        [object]$Object,
        [string]$Name
    )

    if ($null -ne $Object -and $Object.PSObject.Properties.Name -contains $Name) {
        return $Object.PSObject.Properties[$Name].Value
    }
    $null
}

function Get-CropReadinessSelectionRank {
    param(
        [object]$ManifestItem,
        [hashtable]$CropReadinessByFilename
    )

    $filename = [System.IO.Path]::GetFileName([string]$ManifestItem.file)
    $key = $filename.ToLowerInvariant()
    $readinessRank = 2
    $providerDispatchRank = 1
    $blockingRank = 0
    $reviewRank = 0
    $areaRank = 0.0
    if ($CropReadinessByFilename.ContainsKey($key)) {
        $cropRow = $CropReadinessByFilename[$key]
        $readiness = [string](Get-OptionalObjectProperty -Object $cropRow -Name "readiness")
        $providerDispatch = [string](Get-OptionalObjectProperty -Object $cropRow -Name "provider_dispatch")
        $providerDispatchRank = switch ($providerDispatch) {
            "send_to_provider" { 0; break }
            "manual_review_required" { 2; break }
            "blocked" { 3; break }
            default { 1; break }
        }
        $readinessRank = switch ($readiness) {
            "ready" { 0; break }
            "review" { 1; break }
            "blocked" { 3; break }
            default { 2; break }
        }
        $blockingRank = @((Get-OptionalObjectProperty -Object $cropRow -Name "blocking_reasons")).Count
        $reviewRank = @((Get-OptionalObjectProperty -Object $cropRow -Name "review_flags")).Count
        try {
            $areaRank = -1.0 * [double](Get-OptionalObjectProperty -Object $cropRow -Name "crop_area_ratio")
        } catch {
            $areaRank = 0.0
        }
    }

    [pscustomobject]@{
        Item = $ManifestItem
        ProviderDispatchRank = $providerDispatchRank
        ReadinessRank = $readinessRank
        BlockingRank = $blockingRank
        ReviewRank = $reviewRank
        AreaRank = $areaRank
        Filename = $filename
    }
}

function Get-SmokeImageRows {
    $rows = @()
    $providerReadyItems = @(Get-ProviderReadyDispatchItems)
    $preferredCategories = if ($IncludeVirtualTryOn) {
        @("top", "bottom", "outerwear", "boots", "shoes", "dress", "bag", "accessory")
    } else {
        @("top", "bottom", "outerwear", "dress", "boots", "shoes", "bag", "accessory")
    }

    if ($providerReadyItems.Count -gt 0) {
        foreach ($category in $preferredCategories) {
            $match = @($providerReadyItems |
                Where-Object { $_.expected_category -eq $category } |
                Sort-Object review_flag_count, edge_touch_count, crop_area_rank, filename |
                Select-Object -First 1)
            if ($match.Count -gt 0) {
                $itemNumber = $rows.Count + 1
                $rows += [pscustomobject]@{
                    file = [string]$match[0].file
                    expected_category = [string]$match[0].expected_category
                    title = "fresh_provider_smoke_item_{0:D2}" -f $itemNumber
                    upload_filename = "fresh_provider_smoke_item_{0:D2}.jpg" -f $itemNumber
                    selection_source = "provider_dispatch_manifest"
                }
            }
            if ($rows.Count -ge $MaxUploadItems) {
                break
            }
        }
        return $rows
    }

    $manifestPath = $ImageManifestPath
    if (-not $manifestPath) {
        $manifestPath = $env:WEARHOUSE_ACTUAL_PHOTO_MANIFEST
    }

    if ($manifestPath -and (Test-Path -LiteralPath $manifestPath)) {
        $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
        $manifestItems = @($manifest.items)
        $cropReadinessByFilename = Get-CropReadinessRowsByFilename
        foreach ($category in $preferredCategories) {
            $rankedCandidates = @($manifestItems |
                Where-Object { $_.expected_category -eq $category -and $_.file -and (Test-Path -LiteralPath $_.file) } |
                ForEach-Object { Get-CropReadinessSelectionRank -ManifestItem $_ -CropReadinessByFilename $cropReadinessByFilename } |
                Sort-Object ProviderDispatchRank, ReadinessRank, BlockingRank, ReviewRank, AreaRank, Filename)
            $match = if ($rankedCandidates.Count -gt 0) { $rankedCandidates[0].Item } else { $null }
            if ($null -ne $match) {
                $itemNumber = $rows.Count + 1
                $rows += [pscustomobject]@{
                    file = [string]$match.file
                    expected_category = [string]$match.expected_category
                    title = "fresh_provider_smoke_item_{0:D2}" -f $itemNumber
                    upload_filename = "fresh_provider_smoke_item_{0:D2}.jpg" -f $itemNumber
                    selection_source = "actual_photo_manifest"
                }
            }
            if ($rows.Count -ge $MaxUploadItems) {
                break
            }
        }
    }

    if ($rows.Count -eq 0 -and $ImagePaths.Count -gt 0) {
        foreach ($path in $ImagePaths | Select-Object -First $MaxUploadItems) {
            if (-not (Test-Path -LiteralPath $path)) {
                throw "Image path not found: $path"
            }
            $itemNumber = $rows.Count + 1
            $rows += [pscustomobject]@{
                file = [string](Resolve-Path -LiteralPath $path)
                expected_category = $null
                title = "fresh_provider_smoke_item_{0:D2}" -f $itemNumber
                upload_filename = "fresh_provider_smoke_item_{0:D2}.jpg" -f $itemNumber
                selection_source = "explicit_image_paths"
            }
        }
    }

    $rows
}

function Get-SmokeCoverage {
    param([array]$Rows)

    $categories = @($Rows |
        ForEach-Object { $_.expected_category } |
        Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) } |
        ForEach-Object { [string]$_ })
    $categorySet = @{}
    foreach ($category in $categories) {
        $categorySet[$category] = $true
    }
    $hasTopBottomSkeleton = $categorySet.ContainsKey("top") -and $categorySet.ContainsKey("bottom")
    $hasDressSkeleton = $categorySet.ContainsKey("dress")
    $hasFootwear = $categorySet.ContainsKey("shoes") -or $categorySet.ContainsKey("boots")

    [ordered]@{
        selected_categories = @($categories)
        has_outfit_skeleton = $hasTopBottomSkeleton -or $hasDressSkeleton
        has_top_bottom_skeleton = $hasTopBottomSkeleton
        has_dress_skeleton = $hasDressSkeleton
        has_footwear = $hasFootwear
        footwear_categories = @($categories | Where-Object { $_ -eq "shoes" -or $_ -eq "boots" })
        selection_strategy = $(if ($IncludeVirtualTryOn) {
            "virtual_tryon_prioritizes_top_bottom_outerwear_and_footwear"
        } else {
            "recognition_prioritizes_primary_clothing_categories"
        })
    }
}

function Get-CropReadinessValidation {
    param([array]$Rows)

    $resolvedReportPath = Resolve-ActualPhotoSmokeReportPath
    $warnings = @()
    if (-not (Test-Path -LiteralPath $resolvedReportPath)) {
        $warnings += "actual_photo_smoke_report_missing"
        return [ordered]@{
            checked = $false
            passed = $true
            source = $resolvedReportPath
            selected_count = $Rows.Count
            ready_selected = 0
            review_selected = 0
            blocked_selected = 0
            missing_selected = 0
            blocked_selected_images = @()
            selected_images = @()
            warnings = @($warnings)
        }
    }

    $report = Get-Content -LiteralPath $resolvedReportPath -Raw | ConvertFrom-Json
    $cropRows = @($report.crop_readiness.rows)
    $byFilename = @{}
    foreach ($cropRow in $cropRows) {
        $filename = [string]$cropRow.filename
        if (-not [string]::IsNullOrWhiteSpace($filename)) {
            $byFilename[$filename.ToLowerInvariant()] = $cropRow
        }
    }

    $selected = @()
    $blocked = @()
    $manualReview = @()
    foreach ($row in $Rows) {
        $filename = [System.IO.Path]::GetFileName([string]$row.file)
        $key = $filename.ToLowerInvariant()
        $readiness = "missing"
        $providerDispatch = "unknown"
        $blockingReasons = @()
        $recommendedActions = @()
        $category = $row.expected_category
        if ($byFilename.ContainsKey($key)) {
            $cropRow = $byFilename[$key]
            $readiness = [string](Get-OptionalObjectProperty -Object $cropRow -Name "readiness")
            $providerDispatch = [string](Get-OptionalObjectProperty -Object $cropRow -Name "provider_dispatch")
            if ([string]::IsNullOrWhiteSpace($providerDispatch)) {
                $providerDispatch = if ($readiness -eq "blocked") { "blocked" } else { "unknown" }
            }
            $blockingReasons = @((Get-OptionalObjectProperty -Object $cropRow -Name "blocking_reasons") | ForEach-Object { [string]$_ })
            $recommendedActions = @((Get-OptionalObjectProperty -Object $cropRow -Name "recommended_actions") | ForEach-Object { [string]$_ })
            $cropCategory = [string](Get-OptionalObjectProperty -Object $cropRow -Name "category")
            if (-not [string]::IsNullOrWhiteSpace($cropCategory)) {
                $category = $cropCategory
            }
        } else {
            $warnings += "crop_readiness_row_missing_for_$filename"
        }

        $entry = [ordered]@{
            filename = $filename
            expected_category = $row.expected_category
            category = $category
            readiness = $readiness
            provider_dispatch = $providerDispatch
            blocking_reasons = @($blockingReasons)
            recommended_actions = @($recommendedActions)
        }
        $selected += $entry
        if ($readiness -eq "blocked") {
            $blocked += $entry
        }
        if ($providerDispatch -eq "manual_review_required") {
            $manualReview += $entry
        }
    }

    [ordered]@{
        checked = $true
        passed = $blocked.Count -eq 0 -and $manualReview.Count -eq 0
        source = $resolvedReportPath
        selected_count = $selected.Count
        ready_selected = @($selected | Where-Object { $_.readiness -eq "ready" }).Count
        review_selected = @($selected | Where-Object { $_.readiness -eq "review" }).Count
        blocked_selected = $blocked.Count
        missing_selected = @($selected | Where-Object { $_.readiness -eq "missing" }).Count
        send_to_provider_selected = @($selected | Where-Object { $_.provider_dispatch -eq "send_to_provider" }).Count
        manual_review_required_selected = $manualReview.Count
        blocked_selected_images = @($blocked)
        manual_review_required_images = @($manualReview)
        selected_images = @($selected)
        warnings = @($warnings)
    }
}

function Get-EnvOrDefault {
    param(
        [string]$Name,
        [string]$Default = ""
    )

    $value = [Environment]::GetEnvironmentVariable($Name)
    if ([string]::IsNullOrWhiteSpace($value)) {
        return $Default
    }
    return $value
}

function Test-AnyEnvPresent {
    param([string[]]$Names)

    foreach ($name in $Names) {
        if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) {
            return $true
        }
    }
    return $false
}

function Get-ProviderPreflight {
    $warnings = @()
    $baseUrlValid = $true
    $baseUrlIncludesApiContext = $false
    try {
        $parsedBaseUrl = [System.Uri]$BaseUrl
        $baseUrlIncludesApiContext = $parsedBaseUrl.AbsolutePath.TrimEnd("/") -eq "/api"
    } catch {
        $baseUrlValid = $false
        $warnings += "base_url_invalid"
    }

    if ($baseUrlValid -and -not $baseUrlIncludesApiContext) {
        $warnings += "base_url_may_not_include_api_context_path"
    }

    $clothingProvider = Get-EnvOrDefault -Name "CLOTHING_ANALYSIS_PROVIDER" -Default "local"
    $recommendationProvider = Get-EnvOrDefault -Name "RECOMMENDATION_AI_PROVIDER" -Default "local"
    $tryOnProvider = Get-EnvOrDefault -Name "VIRTUAL_TRY_ON_GENERATION_PROVIDER" -Default "local"
    $openAiKeyPresent = Test-AnyEnvPresent -Names @("OPENAI_API_KEY")
    $clothingOpenAiKeyPresent = Test-AnyEnvPresent -Names @("CLOTHING_ANALYSIS_OPENAI_API_KEY", "OPENAI_API_KEY")
    $tryOnOpenAiKeyPresent = Test-AnyEnvPresent -Names @("VIRTUAL_TRY_ON_OPENAI_API_KEY", "OPENAI_API_KEY")
    $geminiKeyPresent = Test-AnyEnvPresent -Names @("GEMINI_API_KEY")
    $tryOnGeminiKeyPresent = Test-AnyEnvPresent -Names @("VIRTUAL_TRY_ON_GEMINI_API_KEY", "GEMINI_API_KEY")
    $replicateKeyPresent = Test-AnyEnvPresent -Names @("REPLICATE_API_TOKEN")
    $openAiModel = Get-EnvOrDefault -Name "OPENAI_MODEL" -Default "gpt-4.1-mini"
    $clothingOpenAiModel = Get-EnvOrDefault -Name "CLOTHING_ANALYSIS_OPENAI_MODEL" -Default $openAiModel
    $tryOnOpenAiModel = Get-EnvOrDefault -Name "VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL" -Default "gpt-image-1.5"
    $tryOnOpenAiSize = Get-EnvOrDefault -Name "VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE" -Default "1024x1536"
    $tryOnOpenAiQuality = Get-EnvOrDefault -Name "VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY" -Default "high"
    $tryOnOpenAiInputFidelity = Get-EnvOrDefault -Name "VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY" -Default "high"
    $tryOnOpenAiOutputFormat = Get-EnvOrDefault -Name "VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT" -Default "jpeg"

    if ($ExpectedClothingAnalysisProvider -and $clothingProvider -ne $ExpectedClothingAnalysisProvider) {
        $warnings += "clothing_analysis_provider_not_$ExpectedClothingAnalysisProvider"
    }
    if ($ExpectedRecommendationProvider -and $recommendationProvider -ne $ExpectedRecommendationProvider) {
        $warnings += "recommendation_provider_not_$ExpectedRecommendationProvider"
    }
    if ($ExpectedVirtualTryOnProvider -and $tryOnProvider -ne $ExpectedVirtualTryOnProvider) {
        $warnings += "virtual_tryon_provider_not_$ExpectedVirtualTryOnProvider"
    }
    if ($clothingProvider -eq "openai" -and -not $clothingOpenAiKeyPresent) {
        $warnings += "clothing_analysis_openai_key_missing"
    }
    if ($recommendationProvider -eq "openai" -and -not $openAiKeyPresent) {
        $warnings += "recommendation_openai_key_missing"
    }
    if ($tryOnProvider -eq "openai" -and -not $tryOnOpenAiKeyPresent) {
        $warnings += "virtual_tryon_openai_key_missing"
    }
    if ($recommendationProvider -eq "gemini" -and -not $geminiKeyPresent) {
        $warnings += "recommendation_gemini_key_missing"
    }
    if ($tryOnProvider -eq "gemini" -and -not $tryOnGeminiKeyPresent) {
        $warnings += "virtual_tryon_gemini_key_missing"
    }
    if ($tryOnProvider -eq "replicate" -and -not $replicateKeyPresent) {
        $warnings += "virtual_tryon_replicate_key_missing"
    }
    if ($tryOnProvider -eq "openai" -and $tryOnOpenAiQuality -ne "high") {
        $warnings += "virtual_tryon_openai_quality_not_high"
    }
    if ($tryOnProvider -eq "openai" -and $tryOnOpenAiInputFidelity -ne "high") {
        $warnings += "virtual_tryon_openai_input_fidelity_not_high"
    }

    [ordered]@{
        advisory_only = $true
        base_url_valid = $baseUrlValid
        base_url_includes_api_context_path = $baseUrlIncludesApiContext
        configured_providers = [ordered]@{
            clothing_analysis = $clothingProvider
            recommendation = $recommendationProvider
            virtual_tryon = $tryOnProvider
        }
        expected_providers = [ordered]@{
            clothing_analysis = $ExpectedClothingAnalysisProvider
            recommendation = $ExpectedRecommendationProvider
            virtual_tryon = $ExpectedVirtualTryOnProvider
        }
        provider_keys_present = [ordered]@{
            openai = $openAiKeyPresent
            clothing_analysis_openai = $clothingOpenAiKeyPresent
            virtual_tryon_openai = $tryOnOpenAiKeyPresent
            gemini = $geminiKeyPresent
            virtual_tryon_gemini = $tryOnGeminiKeyPresent
            replicate = $replicateKeyPresent
        }
        openai_configuration = [ordered]@{
            clothing_analysis_model = $clothingOpenAiModel
            recommendation_model = $openAiModel
            virtual_tryon_image_model = $tryOnOpenAiModel
            virtual_tryon_image_size = $tryOnOpenAiSize
            virtual_tryon_image_quality = $tryOnOpenAiQuality
            virtual_tryon_input_fidelity = $tryOnOpenAiInputFidelity
            virtual_tryon_output_format = $tryOnOpenAiOutputFormat
        }
        warnings = @($warnings)
    }
}

function Get-ProviderPreflightFindings {
    param([object]$Preflight)

    @($Preflight.warnings | ForEach-Object {
        @{
            severity = "warning"
            code = "fresh_provider_smoke_preflight_$_"
            message = "Fresh provider smoke local script-environment preflight reported $_."
        }
    })
}

function Get-ImageSelectionSource {
    param([array]$Rows)

    $selectionSources = @($Rows |
        ForEach-Object { [string]$_.selection_source } |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) } |
        Select-Object -Unique)
    if ($selectionSources.Count -eq 1) {
        return $selectionSources[0]
    }
    if ($selectionSources.Count -gt 1) {
        return "mixed"
    }
    "unknown"
}

function Get-SelectedImageEvidence {
    param([array]$Rows)

    @($Rows | ForEach-Object {
        [ordered]@{
            filename = [System.IO.Path]::GetFileName($_.file)
            expected_category = $_.expected_category
            selection_source = $_.selection_source
            upload_title = $_.title
            upload_filename = $_.upload_filename
        }
    })
}

function New-Plan {
    param(
        [array]$Rows,
        [object]$ProviderPreflight,
        [object]$CropReadinessValidation
    )

    $coverage = Get-SmokeCoverage -Rows $Rows
    [ordered]@{
        base_url = $BaseUrl
        mode = "dry_run"
        paid_provider_calls = "blocked_by_default"
        required_flag = "-AllowPaidProviderCalls"
        image_selection_source = Get-ImageSelectionSource -Rows $Rows
        category_hints_sent = $false
        upload_title_strategy = "neutral_ordinal_without_filename_or_expected_category"
        upload_filename_strategy = "neutral_ordinal_without_source_filename_or_expected_category"
        local_script_env_preflight = $ProviderPreflight
        crop_readiness_validation = $CropReadinessValidation
        coverage = $coverage
        estimated_provider_call_sites = [ordered]@{
            clothing_analysis_uploads = $Rows.Count
            recommendation_generation = 1
            virtual_tryon_generation = [bool]$IncludeVirtualTryOn
        }
        selected_images = Get-SelectedImageEvidence -Rows $Rows
        would_run = @(
            "POST /auth/login",
            "GET /closet/items to isolate pre-existing clothing item IDs",
            "POST /closet/items/upload for selected images without category hints",
            "POST /recommendations/generate with pre-existing closet item exclusions",
            $(if ($IncludeVirtualTryOn) { "POST /virtual-tryon/previews" } else { "virtual try-on skipped unless -IncludeVirtualTryOn is set" })
        )
    }
}

function Get-UploadValidation {
    param([array]$UploadedItems)

    $evaluated = @($UploadedItems |
        Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_.expected_category) })
    $mismatches = @($evaluated |
        Where-Object { [string]$_.expected_category -ne [string]$_.category } |
        ForEach-Object {
            [ordered]@{
                id = $_.id
                title = $_.title
                expected_category = $_.expected_category
                actual_category = $_.category
            }
        })
    $evaluatedCount = $evaluated.Count
    $matchedCount = $evaluatedCount - $mismatches.Count
    $accuracy = if ($evaluatedCount -eq 0) {
        $null
    } else {
        [Math]::Round($matchedCount / $evaluatedCount, 4)
    }

    [ordered]@{
        evaluated_count = $evaluatedCount
        matched_count = $matchedCount
        mismatch_count = $mismatches.Count
        accuracy = $accuracy
        mismatches = @($mismatches)
    }
}

function Get-VirtualTryOnValidation {
    param(
        [object]$VirtualTryOnResponse,
        [array]$RequestedItemIds
    )

    if ($null -eq $VirtualTryOnResponse) {
        return [ordered]@{
            evaluated = $false
            requested_item_ids = @($RequestedItemIds)
            has_media_asset_id = $false
            has_storage_url = $false
            mime_type = $null
            mime_type_is_image = $false
            has_dimensions = $false
            error_count = 0
            warnings = @()
            errors = @()
        }
    }

    $data = $VirtualTryOnResponse.data
    $mimeType = [string]$data.mime_type
    $width = $data.width
    $height = $data.height
    $hasMediaAssetId = -not [string]::IsNullOrWhiteSpace([string]$data.id)
    $hasStorageUrl = -not [string]::IsNullOrWhiteSpace([string]$data.storage_url)
    $mimeTypeIsImage = $mimeType.StartsWith("image/", [System.StringComparison]::OrdinalIgnoreCase)
    $hasDimensions = $null -ne $width -and $null -ne $height -and [int]$width -gt 0 -and [int]$height -gt 0
    $errors = @()
    $warnings = @()
    $visualQuality = $null
    if (-not $hasMediaAssetId) {
        $errors += "missing_media_asset_id"
    }
    if (-not $hasStorageUrl) {
        $errors += "missing_storage_url"
    }
    if (-not $mimeTypeIsImage) {
        $errors += "mime_type_not_image"
    }
    if (-not $hasDimensions) {
        $warnings += "image_dimensions_missing_or_nonpositive"
    }
    if ($hasStorageUrl -and $mimeTypeIsImage) {
        $visualQuality = Get-VirtualTryOnImageQuality -StorageUrl ([string]$data.storage_url)
        foreach ($qualityError in @($visualQuality.errors)) {
            $errors += "visual_quality_$qualityError"
        }
        foreach ($qualityWarning in @($visualQuality.warnings)) {
            $warnings += "visual_quality_$qualityWarning"
        }
    }

    [ordered]@{
        evaluated = $true
        requested_item_ids = @($RequestedItemIds)
        has_media_asset_id = $hasMediaAssetId
        has_storage_url = $hasStorageUrl
        mime_type = $mimeType
        mime_type_is_image = $mimeTypeIsImage
        has_dimensions = $hasDimensions
        width = $width
        height = $height
        visual_quality = $visualQuality
        error_count = $errors.Count
        warnings = @($warnings)
        errors = @($errors)
    }
}

function Get-RecommendationValidation {
    param(
        [object]$RecommendationResponse,
        [array]$UploadedItems
    )

    if ($null -eq $RecommendationResponse) {
        return [ordered]@{
            evaluated = $false
            recommended_item_ids = @()
            uploaded_item_ids = @($UploadedItems | ForEach-Object { [string]$_.id })
            recommended_uploaded_item_ids = @()
            uses_smoke_uploaded_items = $false
            duplicate_recommended_item_ids = @()
            error_count = 1
            errors = @("missing_recommendation_response")
        }
    }

    $data = $RecommendationResponse.data
    $recommendedIds = @($data.recommended_item_ids |
        ForEach-Object { [string]$_ } |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    $uploadedIds = @($UploadedItems |
        ForEach-Object { [string]$_.id } |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    $uploadedSet = @{}
    foreach ($id in $uploadedIds) {
        $uploadedSet[$id] = $true
    }
    $recommendedUploadedIds = @($recommendedIds | Where-Object { $uploadedSet.ContainsKey($_) })
    $duplicateIds = @($recommendedIds |
        Group-Object |
        Where-Object { $_.Count -gt 1 } |
        ForEach-Object { [string]$_.Name })
    $errors = @()
    if ([string]::IsNullOrWhiteSpace([string]$data.id)) {
        $errors += "missing_recommendation_id"
    }
    if ($recommendedIds.Count -eq 0) {
        $errors += "missing_recommended_item_ids"
    }
    if ($duplicateIds.Count -gt 0) {
        $errors += "duplicate_recommended_item_ids"
    }
    if ($uploadedIds.Count -gt 0 -and $recommendedUploadedIds.Count -eq 0) {
        $errors += "no_smoke_uploaded_items_recommended"
    }

    [ordered]@{
        evaluated = $true
        recommendation_id = $data.id
        recommended_item_ids = @($recommendedIds)
        uploaded_item_ids = @($uploadedIds)
        recommended_uploaded_item_ids = @($recommendedUploadedIds)
        uses_smoke_uploaded_items = $recommendedUploadedIds.Count -gt 0
        duplicate_recommended_item_ids = @($duplicateIds)
        error_count = $errors.Count
        errors = @($errors)
    }
}

$imageRows = @(Get-SmokeImageRows)
$providerPreflight = Get-ProviderPreflight
$cropReadinessValidation = Get-CropReadinessValidation -Rows $imageRows
if ($imageRows.Count -eq 0) {
    Write-SmokeReport -ExitCode 1 -Report @{
        passed = $false
        mode = "input_validation"
        local_script_env_preflight = $providerPreflight
        findings = @(@{
            severity = "error"
            code = "fresh_provider_smoke_images_missing"
            message = "Provide -ImageManifestPath, WEARHOUSE_ACTUAL_PHOTO_MANIFEST, or -ImagePaths."
        })
        output = $outputPath
    }
}

if (-not $AllowPaidProviderCalls) {
    $coverage = Get-SmokeCoverage -Rows $imageRows
    $dryRunFindings = @(@{
        severity = "info"
        code = "paid_provider_calls_blocked"
            message = "Fresh AI provider smoke did not run because -AllowPaidProviderCalls was not provided."
        })
    $dryRunFindings += Get-ProviderPreflightFindings -Preflight $providerPreflight
    if ($IncludeVirtualTryOn -and -not [bool]$coverage["has_footwear"]) {
        $dryRunFindings += @{
            severity = "warning"
            code = "fresh_provider_smoke_footwear_not_selected"
            message = "Virtual try-on smoke plan could not select shoes or boots from the provided image inputs."
        }
    }
    if (-not [bool]$cropReadinessValidation["checked"]) {
        $dryRunFindings += @{
            severity = "warning"
            code = "fresh_provider_smoke_crop_readiness_not_checked"
            message = "Fresh provider smoke plan could not check actual-photo crop readiness before a paid provider run."
        }
    }
    if (-not [bool]$cropReadinessValidation["passed"]) {
        $dryRunFindings += @{
            severity = "error"
            code = "fresh_provider_smoke_crop_readiness_blocked"
            message = "Fresh provider smoke plan selected images that are blocked or require manual review before provider calls."
        }
    }
    if (-not [bool]$coverage["has_outfit_skeleton"]) {
        $dryRunFindings += @{
            severity = "warning"
            code = "fresh_provider_smoke_outfit_skeleton_not_selected"
            message = "Fresh provider smoke plan could not select top+bottom or dress coverage from the provided image inputs."
        }
    }
    $dryRunPassed = @($dryRunFindings | Where-Object { $_.severity -eq "error" }).Count -eq 0
    $dryRunExitCode = if ($dryRunPassed) { 0 } else { 1 }
    Write-SmokeReport -Report @{
        passed = $dryRunPassed
        plan = New-Plan -Rows $imageRows -ProviderPreflight $providerPreflight -CropReadinessValidation $cropReadinessValidation
        findings = $dryRunFindings
        output = $outputPath
    } -ExitCode $dryRunExitCode
}

if (-not [bool]$cropReadinessValidation["passed"]) {
    Write-SmokeReport -ExitCode 1 -Report @{
        passed = $false
        mode = "input_validation"
        local_script_env_preflight = $providerPreflight
        crop_readiness_validation = $cropReadinessValidation
        findings = @(@{
            severity = "error"
            code = "fresh_provider_smoke_crop_readiness_blocked"
            message = "Fresh provider smoke selected images that are blocked or require manual review. Fix crop/manual recrop before paid provider calls."
        })
        output = $outputPath
    }
}

if (-not $Password) {
    Write-SmokeReport -ExitCode 1 -Report @{
        passed = $false
        mode = "input_validation"
        local_script_env_preflight = $providerPreflight
        findings = @(@{
            severity = "error"
            code = "fresh_provider_smoke_password_missing"
            message = "Password is required when -AllowPaidProviderCalls is provided."
        })
        output = $outputPath
    }
}

$loginIdentifier = if ($Identifier) { $Identifier } elseif ($Email) { $Email } else { "" }
if (-not $loginIdentifier) {
    Write-SmokeReport -ExitCode 1 -Report @{
        passed = $false
        mode = "input_validation"
        local_script_env_preflight = $providerPreflight
        findings = @(@{
            severity = "error"
            code = "fresh_provider_smoke_identifier_missing"
            message = "Identifier or Email is required when -AllowPaidProviderCalls is provided."
        })
        output = $outputPath
    }
}

$started = Get-Date
$uploadedItems = @()
$findings = @()

try {
    $loginBody = @{
        identifier = $loginIdentifier
        password = $Password
    }
    if ($Email) {
        $loginBody.email = $Email
    }
    $login = Invoke-JsonPost -Uri "$BaseUrl/auth/login" -Step "login" -Body $loginBody
    $authHeaders = @{ Authorization = "Bearer $($login.data.access_token)" }
    $existingClothingItemIds = @(Get-ExistingClosetItemIds -Headers $authHeaders)

    foreach ($row in $imageRows) {
        $upload = Invoke-MultipartPost `
            -Uri "$BaseUrl/closet/items/upload" `
            -Step "closet upload $([System.IO.Path]::GetFileName($row.file))" `
            -Headers $authHeaders `
            -FormParts @(
                "image=@$($row.file);filename=$($row.upload_filename)",
                "title=$($row.title)"
            )
        $uploadedItems += [pscustomobject]@{
            id = $upload.data.id
            title = $upload.data.title
            expected_category = $row.expected_category
            source_filename = [System.IO.Path]::GetFileName($row.file)
            selection_source = $row.selection_source
            category = $upload.data.category
            color = $upload.data.color
            season = $upload.data.season
            style_tags = @($upload.data.style_tags)
            has_image_url = -not [string]::IsNullOrWhiteSpace([string]$upload.data.image_url)
        }
    }

    $recommendationBody = @{
        occasion = "interview"
        weather_condition = "clear"
        temperature_celsius = 22.0
        preferred_style = "business"
    }
    if ($existingClothingItemIds.Count -gt 0) {
        $recommendationBody.excluded_item_ids = @($existingClothingItemIds)
    }

    $recommendation = Invoke-JsonPost `
        -Uri "$BaseUrl/recommendations/generate" `
        -Step "recommendation generate" `
        -Headers $authHeaders `
        -Body $recommendationBody

    $virtualTryOn = $null
    $tryOnIds = @()
    if ($IncludeVirtualTryOn) {
        $tryOnIds = @($uploadedItems | Select-Object -First 4 | ForEach-Object { $_.id })
        $virtualTryOn = Invoke-JsonPost `
            -Uri "$BaseUrl/virtual-tryon/previews" `
            -Step "virtual try-on preview" `
            -Headers $authHeaders `
            -Body @{
                clothing_item_ids = $tryOnIds
            }
    }

    $elapsed = [Math]::Round(((Get-Date) - $started).TotalSeconds, 3)
    $coverage = Get-SmokeCoverage -Rows $imageRows
    $uploadValidation = Get-UploadValidation -UploadedItems $uploadedItems
    $recommendationValidation = Get-RecommendationValidation -RecommendationResponse $recommendation -UploadedItems $uploadedItems
    $virtualTryOnValidation = Get-VirtualTryOnValidation -VirtualTryOnResponse $virtualTryOn -RequestedItemIds $tryOnIds
    if ($IncludeVirtualTryOn -and -not [bool]$coverage["has_footwear"]) {
        $findings += @{
            severity = "error"
            code = "fresh_provider_smoke_footwear_not_selected"
            message = "Virtual try-on provider smoke did not include shoes or boots."
        }
    }
    if (-not [bool]$coverage["has_outfit_skeleton"]) {
        $findings += @{
            severity = "error"
            code = "fresh_provider_smoke_outfit_skeleton_not_selected"
            message = "Fresh provider smoke did not include top+bottom or dress coverage."
        }
    }
    if ([int]$uploadValidation["mismatch_count"] -gt 0) {
        $findings += @{
            severity = "error"
            code = "fresh_provider_smoke_category_mismatch"
            message = "Fresh provider clothing analysis produced categories that did not match the actual-photo manifest."
        }
    }
    if ([int]$recommendationValidation["error_count"] -gt 0) {
        $findings += @{
            severity = "error"
            code = "fresh_provider_smoke_recommendation_invalid"
            message = "Fresh provider recommendation did not return a valid recommendation using the smoke-uploaded clothing items."
        }
    }
    if ($IncludeVirtualTryOn -and [int]$virtualTryOnValidation["error_count"] -gt 0) {
        $findings += @{
            severity = "error"
            code = "fresh_provider_smoke_virtual_tryon_media_asset_invalid"
            message = "Fresh provider virtual try-on did not return a valid canonical image MediaAsset response."
        }
    }
    $passed = @($findings | Where-Object { $_.severity -eq "error" }).Count -eq 0
    $exitCode = if ($passed) { 0 } else { 1 }
    Write-SmokeReport -ExitCode $exitCode -Report @{
        passed = $passed
        mode = "fresh_provider_calls"
        base_url = $BaseUrl
        image_selection_source = Get-ImageSelectionSource -Rows $imageRows
        category_hints_sent = $false
        upload_title_strategy = "neutral_ordinal_without_filename_or_expected_category"
        upload_filename_strategy = "neutral_ordinal_without_source_filename_or_expected_category"
        local_script_env_preflight = $providerPreflight
        crop_readiness_validation = $cropReadinessValidation
        selected_images = Get-SelectedImageEvidence -Rows $imageRows
        coverage = $coverage
        upload_validation = $uploadValidation
        recommendation_candidate_isolation = @{
            pre_existing_item_ids_excluded = $existingClothingItemIds.Count
            smoke_uploaded_items_available = $uploadedItems.Count
            used_excluded_item_ids = $existingClothingItemIds.Count -gt 0
        }
        recommendation_validation = $recommendationValidation
        virtual_tryon_validation = $virtualTryOnValidation
        elapsed_seconds = $elapsed
        uploaded_items = @($uploadedItems)
        recommendation = @{
            id = $recommendation.data.id
            recommended_item_ids = @($recommendation.data.recommended_item_ids)
            confidence_score = $recommendation.data.confidence_score
        }
        virtual_tryon = if ($null -eq $virtualTryOn) {
            @{ status = "skipped" }
        } else {
            @{
                status = "ok"
                media_asset_id = $virtualTryOn.data.id
                has_storage_url = -not [string]::IsNullOrWhiteSpace([string]$virtualTryOn.data.storage_url)
                width = $virtualTryOn.data.width
                height = $virtualTryOn.data.height
                mime_type = $virtualTryOn.data.mime_type
            }
        }
        findings = $findings
        output = $outputPath
    }
} catch {
    Write-SmokeReport -ExitCode 1 -Report @{
        passed = $false
        mode = "fresh_provider_calls"
        base_url = $BaseUrl
        image_selection_source = Get-ImageSelectionSource -Rows $imageRows
        local_script_env_preflight = $providerPreflight
        crop_readiness_validation = $cropReadinessValidation
        selected_images = Get-SelectedImageEvidence -Rows $imageRows
        uploaded_items = @($uploadedItems)
        findings = @(@{
            severity = "error"
            code = "fresh_provider_smoke_failed"
            message = $_.Exception.Message
        })
        output = $outputPath
    }
}
