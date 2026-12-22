param()

$key = Read-Host "Paste OpenAI API key" -AsSecureString
$plain = [System.Net.NetworkCredential]::new("", $key).Password
$mannequinImageUrl = Read-Host "Paste optional mannequin image URL for virtual try-on"

[Environment]::SetEnvironmentVariable("OPENAI_API_KEY", $plain, "User")
[Environment]::SetEnvironmentVariable("CLOTHING_ANALYSIS_PROVIDER", "openai", "User")
[Environment]::SetEnvironmentVariable("CLOTHING_ANALYSIS_OPENAI_MODEL", "gpt-4.1-mini", "User")
[Environment]::SetEnvironmentVariable("RECOMMENDATION_AI_PROVIDER", "openai", "User")
[Environment]::SetEnvironmentVariable("OPENAI_MODEL", "gpt-4.1-mini", "User")
[Environment]::SetEnvironmentVariable("OPENAI_BASE_URL", "https://api.openai.com/v1", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_GENERATION_PROVIDER", "openai", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL", "gpt-image-1.5", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE", "1024x1536", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY", "high", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY", "high", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT", "jpeg", "User")
[Environment]::SetEnvironmentVariable("VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL", $mannequinImageUrl, "User")

$env:OPENAI_API_KEY = $plain
$env:CLOTHING_ANALYSIS_PROVIDER = "openai"
$env:CLOTHING_ANALYSIS_OPENAI_MODEL = "gpt-4.1-mini"
$env:RECOMMENDATION_AI_PROVIDER = "openai"
$env:OPENAI_MODEL = "gpt-4.1-mini"
$env:OPENAI_BASE_URL = "https://api.openai.com/v1"
$env:VIRTUAL_TRY_ON_GENERATION_PROVIDER = "openai"
$env:VIRTUAL_TRY_ON_OPENAI_IMAGE_MODEL = "gpt-image-1.5"
$env:VIRTUAL_TRY_ON_OPENAI_IMAGE_SIZE = "1024x1536"
$env:VIRTUAL_TRY_ON_OPENAI_IMAGE_QUALITY = "high"
$env:VIRTUAL_TRY_ON_OPENAI_INPUT_FIDELITY = "high"
$env:VIRTUAL_TRY_ON_OPENAI_IMAGE_OUTPUT_FORMAT = "jpeg"
$env:VIRTUAL_TRY_ON_MANNEQUIN_IMAGE_URL = $mannequinImageUrl

Write-Host "Saved OpenAI environment variables for the current Windows user."
Write-Host "Clothing analysis provider: openai"
Write-Host "Clothing analysis model: gpt-4.1-mini"
Write-Host "Recommendation provider: openai"
Write-Host "Recommendation model: gpt-4.1-mini"
Write-Host "Virtual try-on provider: openai"
Write-Host "Virtual try-on image model: gpt-image-1.5"
if ([string]::IsNullOrWhiteSpace($mannequinImageUrl)) {
    Write-Host "Virtual try-on mannequin image URL: not set; OpenAI will use garment references with a neutral generated model."
} else {
    Write-Host "Virtual try-on mannequin image URL: set"
}
Write-Host ""
Write-Host "Run backend from this window if you want to use the values immediately:"
Write-Host "cd C:\WearHouse-Project\backend"
Write-Host ".\gradlew.bat bootRun"
