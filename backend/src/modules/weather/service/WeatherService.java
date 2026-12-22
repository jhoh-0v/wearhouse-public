package modules.weather.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.WeatherProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import modules.weather.dto.WeatherCurrentResponseData;
import modules.weather.dto.WeatherLocationData;
import modules.weather.dto.WeatherLocationSearchResponseData;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Service
public class WeatherService {

    private static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter KMA_DATE_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter KMA_TIME_FORMAT = DateTimeFormatter.ofPattern("HH00");

    private final WeatherProperties properties;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Autowired
    public WeatherService(
        RestClient.Builder restClientBuilder,
        WeatherProperties properties,
        ObjectMapper objectMapper
    ) {
        this(restClientBuilder, properties, objectMapper, Clock.systemUTC());
    }

    WeatherService(
        RestClient.Builder restClientBuilder,
        WeatherProperties properties,
        ObjectMapper objectMapper,
        Clock clock
    ) {
        this.properties = properties;
        this.restClient = restClientBuilder
            .requestFactory(requestFactory(properties))
            .build();
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    public WeatherCurrentResponseData getCurrentWeather(
        Double latitude,
        Double longitude,
        String locationLabel
    ) {
        validateCoordinates(latitude, longitude);

        if (isKoreanCoordinate(latitude, longitude) && hasText(properties.getKma().getServiceKey())) {
            return getKmaCurrentWeather(latitude, longitude, locationLabel);
        }

        if (hasText(properties.getOpenweather().getApiKey())) {
            try {
                return getOpenWeatherCurrentWeather(latitude, longitude, locationLabel);
            } catch (ApiException exception) {
                if (!isServiceUnavailable(exception) || !isOpenMeteoEnabled()) {
                    throw exception;
                }
            }
        }

        if (isOpenMeteoEnabled()) {
            return getOpenMeteoCurrentWeather(latitude, longitude, locationLabel);
        }

        throw serviceUnavailable();
    }

    public WeatherLocationSearchResponseData searchLocations(String query) {
        if (!StringUtils.hasText(query) || query.trim().length() < 2) {
            throw invalidRequest();
        }

        WeatherProperties.OpenWeather openWeather = properties.getOpenweather();
        if (hasText(openWeather.getApiKey())) {
            try {
                return searchOpenWeatherLocations(query);
            } catch (ApiException exception) {
                if (!isServiceUnavailable(exception) || !isOpenMeteoEnabled()) {
                    throw exception;
                }
            }
        }

        if (isOpenMeteoEnabled()) {
            return searchOpenMeteoLocations(query);
        }

        throw serviceUnavailable();
    }

    private WeatherLocationSearchResponseData searchOpenWeatherLocations(String query) {
        WeatherProperties.OpenWeather openWeather = properties.getOpenweather();
        try {
            String responseBody = restClient.get()
                .uri(normalizeBaseUrl(openWeather.getGeoBaseUrl())
                    + "/direct?q={query}&limit=5&appid={apiKey}", query.trim(), openWeather.getApiKey())
                .retrieve()
                .body(String.class);
            JsonNode responseNode = objectMapper.readTree(responseBody);

            if (!responseNode.isArray()) {
                throw serviceUnavailable();
            }

            List<WeatherLocationData> locations = new ArrayList<>();
            for (JsonNode node : responseNode) {
                String name = node.path("name").asText("");
                String country = node.path("country").asText("");
                double latitude = node.path("lat").asDouble(Double.NaN);
                double longitude = node.path("lon").asDouble(Double.NaN);

                if (!StringUtils.hasText(name) || Double.isNaN(latitude) || Double.isNaN(longitude)) {
                    continue;
                }

                String label = StringUtils.hasText(country) ? name + " · " + country : name;
                String id = "openweather:%s:%s:%s".formatted(
                    name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-"),
                    trimCoordinate(latitude),
                    trimCoordinate(longitude)
                );
                locations.add(new WeatherLocationData(id, label, latitude, longitude, country));
            }

            return new WeatherLocationSearchResponseData(locations);
        } catch (RestClientResponseException exception) {
            throw serviceUnavailable();
        } catch (RestClientException | java.io.IOException exception) {
            throw serviceUnavailable();
        }
    }

    private WeatherLocationSearchResponseData searchOpenMeteoLocations(String query) {
        WeatherProperties.OpenMeteo openMeteo = properties.getOpenmeteo();
        try {
            String responseBody = restClient.get()
                .uri(normalizeBaseUrl(openMeteo.getGeoBaseUrl())
                    + "/search?name={query}&count=5&language=ko&format=json", query.trim())
                .retrieve()
                .body(String.class);
            JsonNode responseNode = objectMapper.readTree(responseBody);
            JsonNode resultsNode = responseNode.path("results");

            if (responseNode.path("error").asBoolean(false) || !resultsNode.isArray()) {
                throw serviceUnavailable();
            }

            List<WeatherLocationData> locations = new ArrayList<>();
            for (JsonNode node : resultsNode) {
                String name = node.path("name").asText("");
                String country = node.path("country_code").asText("");
                double latitude = node.path("latitude").asDouble(Double.NaN);
                double longitude = node.path("longitude").asDouble(Double.NaN);

                if (!StringUtils.hasText(name) || Double.isNaN(latitude) || Double.isNaN(longitude)) {
                    continue;
                }

                String label = StringUtils.hasText(country) ? name + " · " + country : name;
                String sourceId = node.path("id").isNumber()
                    ? node.path("id").asText()
                    : "%s-%s".formatted(trimCoordinate(latitude), trimCoordinate(longitude));
                String id = "openmeteo:%s:%s:%s".formatted(
                    sourceId,
                    trimCoordinate(latitude),
                    trimCoordinate(longitude)
                );
                locations.add(new WeatherLocationData(id, label, latitude, longitude, country));
            }

            return new WeatherLocationSearchResponseData(locations);
        } catch (RestClientResponseException exception) {
            throw serviceUnavailable();
        } catch (RestClientException | java.io.IOException exception) {
            throw serviceUnavailable();
        }
    }

    private WeatherCurrentResponseData getKmaCurrentWeather(
        double latitude,
        double longitude,
        String locationLabel
    ) {
        WeatherProperties.Kma kma = properties.getKma();
        GridCoordinate grid = convertToKmaGrid(latitude, longitude);
        LocalDateTime baseDateTime = LocalDateTime.now(clock.withZone(KOREA_ZONE)).minusMinutes(45)
            .withMinute(0)
            .withSecond(0)
            .withNano(0);

        try {
            String responseBody = restClient.get()
                .uri(normalizeBaseUrl(kma.getBaseUrl())
                    + "/getUltraSrtNcst?serviceKey={serviceKey}&pageNo=1&numOfRows=1000&dataType=JSON&base_date={baseDate}&base_time={baseTime}&nx={nx}&ny={ny}",
                    kma.getServiceKey(),
                    baseDateTime.format(KMA_DATE_FORMAT),
                    baseDateTime.format(KMA_TIME_FORMAT),
                    grid.nx(),
                    grid.ny())
                .retrieve()
                .body(String.class);
            JsonNode responseNode = objectMapper.readTree(responseBody);
            JsonNode headerNode = responseNode.path("response").path("header");
            if (!"00".equals(headerNode.path("resultCode").asText())) {
                throw serviceUnavailable();
            }

            JsonNode itemsNode = responseNode.path("response").path("body").path("items").path("item");
            Double temperature = null;
            String precipitationType = null;

            if (itemsNode.isArray()) {
                for (JsonNode itemNode : itemsNode) {
                    String category = itemNode.path("category").asText();
                    String value = itemNode.path("obsrValue").asText();

                    if ("T1H".equals(category) && StringUtils.hasText(value)) {
                        temperature = Double.valueOf(value);
                    } else if ("PTY".equals(category)) {
                        precipitationType = value;
                    }
                }
            }

            if (temperature == null) {
                throw serviceUnavailable();
            }

            return new WeatherCurrentResponseData(
                resolveLocationLabel(locationLabel, "현재 위치"),
                mapKmaCondition(precipitationType),
                temperature,
                "kma"
            );
        } catch (RestClientResponseException exception) {
            throw serviceUnavailable();
        } catch (RestClientException | java.io.IOException | NumberFormatException exception) {
            throw serviceUnavailable();
        }
    }

    private WeatherCurrentResponseData getOpenWeatherCurrentWeather(
        double latitude,
        double longitude,
        String locationLabel
    ) {
        WeatherProperties.OpenWeather openWeather = properties.getOpenweather();
        if (!hasText(openWeather.getApiKey())) {
            throw serviceUnavailable();
        }

        try {
            String responseBody = restClient.get()
                .uri(normalizeBaseUrl(openWeather.getBaseUrl())
                    + "/weather?lat={latitude}&lon={longitude}&appid={apiKey}&units=metric&lang=kr",
                    latitude,
                    longitude,
                    openWeather.getApiKey())
                .retrieve()
                .body(String.class);
            JsonNode responseNode = objectMapper.readTree(responseBody);
            JsonNode temperatureNode = responseNode.path("main").path("temp");

            if (!temperatureNode.isNumber()) {
                throw serviceUnavailable();
            }

            String condition = "unknown";
            JsonNode weatherNode = responseNode.path("weather");
            if (weatherNode.isArray() && weatherNode.size() > 0) {
                condition = mapOpenWeatherCondition(weatherNode.path(0).path("main").asText());
            }

            return new WeatherCurrentResponseData(
                resolveLocationLabel(locationLabel, responseNode.path("name").asText("현재 위치")),
                condition,
                Math.round(temperatureNode.asDouble() * 10.0d) / 10.0d,
                "openweather"
            );
        } catch (RestClientResponseException exception) {
            throw serviceUnavailable();
        } catch (RestClientException | java.io.IOException exception) {
            throw serviceUnavailable();
        }
    }

    private WeatherCurrentResponseData getOpenMeteoCurrentWeather(
        double latitude,
        double longitude,
        String locationLabel
    ) {
        WeatherProperties.OpenMeteo openMeteo = properties.getOpenmeteo();
        try {
            String responseBody = restClient.get()
                .uri(normalizeBaseUrl(openMeteo.getBaseUrl())
                    + "/forecast?latitude={latitude}&longitude={longitude}&current=temperature_2m,weather_code&timezone=auto",
                    latitude,
                    longitude)
                .retrieve()
                .body(String.class);
            JsonNode responseNode = objectMapper.readTree(responseBody);
            JsonNode currentNode = responseNode.path("current");
            JsonNode temperatureNode = currentNode.path("temperature_2m");

            if (responseNode.path("error").asBoolean(false) || !temperatureNode.isNumber()) {
                throw serviceUnavailable();
            }

            return new WeatherCurrentResponseData(
                resolveLocationLabel(locationLabel, "현재 위치"),
                mapOpenMeteoCondition(currentNode.path("weather_code").asInt(-1)),
                Math.round(temperatureNode.asDouble() * 10.0d) / 10.0d,
                "openmeteo"
            );
        } catch (RestClientResponseException exception) {
            throw serviceUnavailable();
        } catch (RestClientException | java.io.IOException exception) {
            throw serviceUnavailable();
        }
    }

    private void validateCoordinates(Double latitude, Double longitude) {
        if (latitude == null || longitude == null) {
            throw invalidRequest();
        }

        if (latitude < -90.0d || latitude > 90.0d || longitude < -180.0d || longitude > 180.0d) {
            throw invalidRequest();
        }
    }

    private boolean isKoreanCoordinate(double latitude, double longitude) {
        return latitude >= 33.0d && latitude <= 39.5d && longitude >= 124.0d && longitude <= 132.0d;
    }

    private String mapKmaCondition(String precipitationType) {
        if (!StringUtils.hasText(precipitationType) || "0".equals(precipitationType)) {
            return "clear";
        }

        if ("3".equals(precipitationType) || "7".equals(precipitationType)) {
            return "snow";
        }

        return "rain";
    }

    private String mapOpenWeatherCondition(String main) {
        String normalized = main == null ? "" : main.toLowerCase(Locale.ROOT);

        return switch (normalized) {
            case "clear" -> "clear";
            case "clouds" -> "cloudy";
            case "drizzle", "rain" -> "rain";
            case "snow" -> "snow";
            case "thunderstorm" -> "storm";
            case "mist", "fog", "haze", "smoke", "dust", "sand", "ash", "squall", "tornado" -> "fog";
            default -> "unknown";
        };
    }

    private String mapOpenMeteoCondition(int weatherCode) {
        if (weatherCode == 0) {
            return "clear";
        }

        if (weatherCode >= 1 && weatherCode <= 3) {
            return "cloudy";
        }

        if (weatherCode == 45 || weatherCode == 48) {
            return "fog";
        }

        if ((weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82)) {
            return "rain";
        }

        if ((weatherCode >= 71 && weatherCode <= 77) || weatherCode == 85 || weatherCode == 86) {
            return "snow";
        }

        if (weatherCode >= 95 && weatherCode <= 99) {
            return "storm";
        }

        return "unknown";
    }

    private boolean isOpenMeteoEnabled() {
        WeatherProperties.OpenMeteo openMeteo = properties.getOpenmeteo();
        return openMeteo != null
            && openMeteo.isEnabled()
            && hasText(openMeteo.getBaseUrl())
            && hasText(openMeteo.getGeoBaseUrl());
    }

    private boolean isServiceUnavailable(ApiException exception) {
        return exception != null && "SERVICE_UNAVAILABLE".equals(exception.getErrorCode());
    }

    private GridCoordinate convertToKmaGrid(double latitude, double longitude) {
        double re = 6371.00877d;
        double grid = 5.0d;
        double slat1 = Math.toRadians(30.0d);
        double slat2 = Math.toRadians(60.0d);
        double olon = Math.toRadians(126.0d);
        double olat = Math.toRadians(38.0d);
        double xo = 43.0d;
        double yo = 136.0d;

        double reByGrid = re / grid;
        double sn = Math.tan(Math.PI * 0.25d + slat2 * 0.5d) / Math.tan(Math.PI * 0.25d + slat1 * 0.5d);
        sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
        double sf = Math.tan(Math.PI * 0.25d + slat1 * 0.5d);
        sf = Math.pow(sf, sn) * Math.cos(slat1) / sn;
        double ro = Math.tan(Math.PI * 0.25d + olat * 0.5d);
        ro = reByGrid * sf / Math.pow(ro, sn);

        double ra = Math.tan(Math.PI * 0.25d + Math.toRadians(latitude) * 0.5d);
        ra = reByGrid * sf / Math.pow(ra, sn);
        double theta = Math.toRadians(longitude) - olon;
        if (theta > Math.PI) {
            theta -= 2.0d * Math.PI;
        }
        if (theta < -Math.PI) {
            theta += 2.0d * Math.PI;
        }
        theta *= sn;

        int nx = (int) Math.floor(ra * Math.sin(theta) + xo + 0.5d);
        int ny = (int) Math.floor(ro - ra * Math.cos(theta) + yo + 0.5d);
        return new GridCoordinate(nx, ny);
    }

    private String resolveLocationLabel(String requestedLabel, String fallbackLabel) {
        return StringUtils.hasText(requestedLabel) ? requestedLabel.trim() : fallbackLabel;
    }

    private String trimCoordinate(double value) {
        return String.format(Locale.ROOT, "%.4f", value);
    }

    private static String normalizeBaseUrl(String baseUrl) {
        return baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    private static boolean hasText(String value) {
        return StringUtils.hasText(value);
    }

    private static SimpleClientHttpRequestFactory requestFactory(WeatherProperties properties) {
        Duration timeout = properties.getTimeout() == null ? Duration.ofSeconds(5) : properties.getTimeout();

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout((int) timeout.toMillis());
        requestFactory.setReadTimeout((int) timeout.toMillis());
        return requestFactory;
    }

    private ApiException invalidRequest() {
        return new ApiException(
            "INVALID_REQUEST",
            "Request payload is invalid.",
            HttpStatus.BAD_REQUEST
        );
    }

    private ApiException serviceUnavailable() {
        return new ApiException(
            "SERVICE_UNAVAILABLE",
            "Weather provider is unavailable.",
            HttpStatus.SERVICE_UNAVAILABLE
        );
    }

    private record GridCoordinate(int nx, int ny) {
    }
}
