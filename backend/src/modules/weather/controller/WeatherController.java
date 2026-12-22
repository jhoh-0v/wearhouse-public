package modules.weather.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import modules.weather.dto.DataResponse;
import modules.weather.dto.WeatherCurrentResponseData;
import modules.weather.dto.WeatherLocationSearchResponseData;
import modules.weather.service.WeatherService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/weather")
public class WeatherController {

    private final WeatherService weatherService;

    public WeatherController(WeatherService weatherService) {
        this.weatherService = weatherService;
    }

    @GetMapping("/current")
    public DataResponse<WeatherCurrentResponseData> getCurrentWeather(
        @RequestParam("latitude") Double latitude,
        @RequestParam("longitude") Double longitude,
        @RequestParam(name = "location_label", required = false) String locationLabel,
        HttpServletRequest httpServletRequest
    ) {
        AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(weatherService.getCurrentWeather(latitude, longitude, locationLabel));
    }

    @GetMapping("/locations")
    public DataResponse<WeatherLocationSearchResponseData> searchLocations(
        @RequestParam("query") String query,
        HttpServletRequest httpServletRequest
    ) {
        AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(weatherService.searchLocations(query));
    }
}
