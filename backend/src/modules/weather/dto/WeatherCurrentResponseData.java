package modules.weather.dto;

public record WeatherCurrentResponseData(
    String locationLabel,
    String weatherCondition,
    Double temperatureCelsius,
    String provider
) {
}
