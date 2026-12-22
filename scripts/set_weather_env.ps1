param()

$kmaKey = Read-Host "Paste KMA/data.go.kr decoded service key" -AsSecureString
$openWeatherKey = Read-Host "Paste optional OpenWeather API key. Press Enter to use Open-Meteo fallback" -AsSecureString

$plainKmaKey = [System.Net.NetworkCredential]::new("", $kmaKey).Password
$plainOpenWeatherKey = [System.Net.NetworkCredential]::new("", $openWeatherKey).Password

[Environment]::SetEnvironmentVariable("WEATHER_KMA_SERVICE_KEY", $plainKmaKey, "User")
[Environment]::SetEnvironmentVariable("WEATHER_OPENWEATHER_API_KEY", $plainOpenWeatherKey, "User")
[Environment]::SetEnvironmentVariable("WEATHER_KMA_BASE_URL", "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0", "User")
[Environment]::SetEnvironmentVariable("WEATHER_OPENWEATHER_BASE_URL", "https://api.openweathermap.org/data/2.5", "User")
[Environment]::SetEnvironmentVariable("WEATHER_OPENWEATHER_GEO_BASE_URL", "https://api.openweathermap.org/geo/1.0", "User")
[Environment]::SetEnvironmentVariable("WEATHER_OPENMETEO_ENABLED", "true", "User")
[Environment]::SetEnvironmentVariable("WEATHER_OPENMETEO_BASE_URL", "https://api.open-meteo.com/v1", "User")
[Environment]::SetEnvironmentVariable("WEATHER_OPENMETEO_GEO_BASE_URL", "https://geocoding-api.open-meteo.com/v1", "User")

$env:WEATHER_KMA_SERVICE_KEY = $plainKmaKey
$env:WEATHER_OPENWEATHER_API_KEY = $plainOpenWeatherKey
$env:WEATHER_KMA_BASE_URL = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
$env:WEATHER_OPENWEATHER_BASE_URL = "https://api.openweathermap.org/data/2.5"
$env:WEATHER_OPENWEATHER_GEO_BASE_URL = "https://api.openweathermap.org/geo/1.0"
$env:WEATHER_OPENMETEO_ENABLED = "true"
$env:WEATHER_OPENMETEO_BASE_URL = "https://api.open-meteo.com/v1"
$env:WEATHER_OPENMETEO_GEO_BASE_URL = "https://geocoding-api.open-meteo.com/v1"

Write-Host "Saved weather provider environment variables for the current Windows user."
Write-Host "KMA service key: set"
if ([string]::IsNullOrWhiteSpace($plainOpenWeatherKey)) {
    Write-Host "OpenWeather API key: not set; Open-Meteo fallback enabled"
} else {
    Write-Host "OpenWeather API key: set"
}
