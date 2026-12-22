param(
    [string]$BaseUrl,
    [int]$TimeoutSeconds = 15
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

if ([string]::IsNullOrWhiteSpace($BaseUrl)) {
    throw "BaseUrl is required, for example: https://chat-api.example.com/api"
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$smokeDir = Join-Path ([System.IO.Path]::GetTempPath()) "wearhouse-realtime-smoke"
New-Item -ItemType Directory -Force -Path $smokeDir | Out-Null

function New-JsonFile {
    param([hashtable]$Body)

    $path = Join-Path $smokeDir ("wearhouse-realtime-smoke-" + [guid]::NewGuid() + ".json")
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

function New-SmokeUser {
    param(
        [string]$Role,
        [string]$Password
    )

    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $suffix = ([guid]::NewGuid().ToString("N")).Substring(0, 8)
    $email = "rt-$Role-$stamp-$suffix@example.com"
    $username = "rt_${Role}_${suffix}"

    $signup = Invoke-JsonPost `
        -Uri "$BaseUrl/auth/signup" `
        -Step "$Role signup" `
        -Body @{
            email = $email
            password = $Password
            username = $username
            display_name = "Realtime $Role"
        }

    $login = Invoke-JsonPost `
        -Uri "$BaseUrl/auth/login" `
        -Step "$Role login" `
        -Body @{
            email = $email
            password = $Password
        }

    [pscustomobject]@{
        id = $signup.data.user.id
        access_token = $login.data.access_token
        email = $email
    }
}

function New-ChatWebSocket {
    param([string]$AccessToken)

    $builder = [System.UriBuilder]::new($BaseUrl.TrimEnd("/") + "/ws/chat")
    if ($builder.Scheme -eq "https") {
        $builder.Scheme = "wss"
        $builder.Port = -1
    } elseif ($builder.Scheme -eq "http") {
        $builder.Scheme = "ws"
        $builder.Port = -1
    }
    $builder.Query = "access_token=$([System.Uri]::EscapeDataString($AccessToken))"

    $socket = [System.Net.WebSockets.ClientWebSocket]::new()
    $cts = [Threading.CancellationTokenSource]::new([TimeSpan]::FromSeconds($TimeoutSeconds))
    try {
        [void]$socket.ConnectAsync($builder.Uri, $cts.Token).GetAwaiter().GetResult()
        return $socket
    } catch [OperationCanceledException] {
        $socket.Dispose()
        throw "Timed out connecting to realtime WebSocket: $($builder.Uri)"
    } catch {
        $socket.Dispose()
        throw
    } finally {
        $cts.Dispose()
    }
}

function Send-WebSocketText {
    param(
        [System.Net.WebSockets.ClientWebSocket]$Socket,
        [string]$Text
    )

    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    $segment = [ArraySegment[byte]]::new($bytes)
    [void]$Socket.SendAsync($segment, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
}

function Receive-WebSocketText {
    param([System.Net.WebSockets.ClientWebSocket]$Socket)

    $buffer = New-Object byte[] 8192
    $stream = [System.IO.MemoryStream]::new()
    $cts = [Threading.CancellationTokenSource]::new([TimeSpan]::FromSeconds($TimeoutSeconds))
    try {
        do {
            $segment = [ArraySegment[byte]]::new($buffer)
            $result = $Socket.ReceiveAsync($segment, $cts.Token).GetAwaiter().GetResult()
            if ($result.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
                throw "WebSocket closed before a realtime message was received."
            }
            [void]$stream.Write($buffer, 0, $result.Count)
        } while (-not $result.EndOfMessage)

        [System.Text.Encoding]::UTF8.GetString($stream.ToArray())
    } catch [OperationCanceledException] {
        throw "Timed out waiting for realtime WebSocket event."
    } finally {
        $cts.Dispose()
        $stream.Dispose()
    }
}

function Close-WebSocket {
    param($Socket)

    if (-not ($Socket -is [System.Net.WebSockets.ClientWebSocket])) {
        return
    }
    if ($Socket -and $Socket.State -eq [System.Net.WebSockets.WebSocketState]::Open) {
        try {
            [void]$Socket.CloseAsync(
                [System.Net.WebSockets.WebSocketCloseStatus]::NormalClosure,
                "smoke-complete",
                [Threading.CancellationToken]::None
            ).GetAwaiter().GetResult()
        } catch {
            $Socket.Abort()
        }
    }
}

$BaseUrl = $BaseUrl.TrimEnd("/")
$password = "Password123"
$sellerSocket = $null
$buyerSocket = $null

try {
    $seller = New-SmokeUser -Role "seller" -Password $password
    $buyer = New-SmokeUser -Role "buyer" -Password $password
    $sellerHeaders = @{ Authorization = "Bearer $($seller.access_token)" }
    $buyerHeaders = @{ Authorization = "Bearer $($buyer.access_token)" }

    $sellerClosetItem = Invoke-JsonPost `
        -Uri "$BaseUrl/closet/items" `
        -Step "seller closet item" `
        -Headers $sellerHeaders `
        -Body @{
            image_url = "https://example.com/wearhouse/realtime-smoke-item.jpg"
            title = "Realtime Smoke Item"
            category = "top"
            color = "black"
            material = "cotton"
            pattern = "solid"
            season = "all_season"
            style_tags = @("casual")
            brand = "WearHouse"
        }

    $listing = Invoke-JsonPost `
        -Uri "$BaseUrl/marketplace/items" `
        -Step "seller marketplace listing" `
        -Headers $sellerHeaders `
        -Body @{
            clothing_item_id = $sellerClosetItem.data.id
            title = "Realtime Smoke Listing"
            description = "Realtime chat smoke test listing"
            price = 10000
            currency = "KRW"
            condition = "good"
        }

    $chatRoom = Invoke-JsonPost `
        -Uri "$BaseUrl/chat/rooms" `
        -Step "buyer chat room" `
        -Headers $buyerHeaders `
        -Body @{
            marketplace_item_id = $listing.data.id
        }

    $sellerSocket = New-ChatWebSocket -AccessToken $seller.access_token
    $buyerSocket = New-ChatWebSocket -AccessToken $buyer.access_token
    $subscribe = @{
        type = "subscribe"
        chat_room_id = $chatRoom.data.id
    } | ConvertTo-Json -Compress
    Send-WebSocketText -Socket $sellerSocket -Text $subscribe
    Send-WebSocketText -Socket $buyerSocket -Text $subscribe

    Start-Sleep -Milliseconds 250

    $messageText = "Realtime smoke $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
    $sendStartedAt = [DateTimeOffset]::UtcNow
    $sent = Invoke-JsonPost `
        -Uri "$BaseUrl/chat/messages" `
        -Step "buyer send chat message" `
        -Headers $buyerHeaders `
        -Body @{
            chat_room_id = $chatRoom.data.id
            content = $messageText
        }
    $postCompletedAt = [DateTimeOffset]::UtcNow

    $sellerReceiveStartedAt = [DateTimeOffset]::UtcNow
    $sellerEvent = Receive-WebSocketText -Socket $sellerSocket | ConvertFrom-Json
    $sellerReceivedAt = [DateTimeOffset]::UtcNow
    $buyerEvent = Receive-WebSocketText -Socket $buyerSocket | ConvertFrom-Json
    $buyerReceivedAt = [DateTimeOffset]::UtcNow

    foreach ($event in @($sellerEvent, $buyerEvent)) {
        if ($event.event -ne "chat_message_created") {
            throw "Unexpected realtime event: $($event.event)"
        }
        if ($event.data.id -ne $sent.data.id -or $event.data.content -ne $messageText) {
            throw "Realtime event did not match the sent message."
        }
    }

    [pscustomobject]@{
        base_url = $BaseUrl
        seller_user_id = $seller.id
        buyer_user_id = $buyer.id
        marketplace_item_id = $listing.data.id
        chat_room_id = $chatRoom.data.id
        message_id = $sent.data.id
        rest_post_ms = [math]::Round(($postCompletedAt - $sendStartedAt).TotalMilliseconds)
        seller_event_after_post_ms = [math]::Round(($sellerReceivedAt - $postCompletedAt).TotalMilliseconds)
        buyer_event_after_seller_receive_start_ms = [math]::Round(($buyerReceivedAt - $sellerReceiveStartedAt).TotalMilliseconds)
        last_event_after_send_start_ms = [math]::Round(($buyerReceivedAt - $sendStartedAt).TotalMilliseconds)
        seller_realtime_event = $sellerEvent.event
        buyer_realtime_event = $buyerEvent.event
        result = "ok"
    } | ConvertTo-Json -Depth 8
} finally {
    Close-WebSocket -Socket $sellerSocket
    Close-WebSocket -Socket $buyerSocket
}
