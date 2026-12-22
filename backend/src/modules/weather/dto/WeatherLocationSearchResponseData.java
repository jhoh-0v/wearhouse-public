package modules.weather.dto;

import java.util.List;

public record WeatherLocationSearchResponseData(
    List<WeatherLocationData> locations
) {
}
