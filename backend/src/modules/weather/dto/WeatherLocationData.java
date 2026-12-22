package modules.weather.dto;

public record WeatherLocationData(
    String id,
    String label,
    Double latitude,
    Double longitude,
    String country
) {
}
