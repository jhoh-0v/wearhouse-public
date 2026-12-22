package modules.weather.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.wearhouse.backend.config.ApiException;
import com.wearhouse.backend.config.WeatherProperties;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import modules.weather.dto.WeatherCurrentResponseData;
import modules.weather.dto.WeatherLocationSearchResponseData;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.RestClient;

class WeatherServiceTest {

    private final List<String> requestedUris = new ArrayList<>();

    private HttpServer httpServer;
    private WeatherProperties properties;
    private WeatherService weatherService;

    @BeforeEach
    void setUp() throws IOException {
        httpServer = HttpServer.create(new InetSocketAddress(0), 0);
        httpServer.start();

        String baseUrl = "http://localhost:" + httpServer.getAddress().getPort();
        properties = new WeatherProperties();
        properties.setTimeout(Duration.ofSeconds(5));
        properties.getKma().setServiceKey("");
        properties.getKma().setBaseUrl(baseUrl + "/kma");
        properties.getOpenweather().setApiKey("openweather-test-key");
        properties.getOpenweather().setBaseUrl(baseUrl + "/openweather");
        properties.getOpenweather().setGeoBaseUrl(baseUrl + "/geo");

        weatherService = new WeatherService(
            RestClient.builder(),
            properties,
            new ObjectMapper(),
            Clock.fixed(Instant.parse("2026-05-28T03:50:00Z"), ZoneOffset.UTC)
        );
    }

    @AfterEach
    void tearDown() {
        httpServer.stop(0);
    }

    @Test
    void getCurrentWeatherRejectsInvalidCoordinates() {
        assertThatThrownBy(() -> weatherService.getCurrentWeather(91.0d, 127.0d, "서울"))
            .isInstanceOf(ApiException.class)
            .satisfies(exception -> {
                ApiException apiException = (ApiException) exception;
                assertThat(apiException.getErrorCode()).isEqualTo("INVALID_REQUEST");
                assertThat(apiException.getHttpStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
            });
    }

    @Test
    void getCurrentWeatherUsesOpenWeatherForGlobalCoordinates() {
        registerJsonResponse("/openweather/weather",
            """
            {
              "main": { "temp": 18.44 },
              "weather": [{ "main": "Rain" }],
              "name": "Tokyo"
            }
            """);

        WeatherCurrentResponseData response = weatherService.getCurrentWeather(
            35.6895d,
            139.6917d,
            "도쿄"
        );

        assertThat(response.locationLabel()).isEqualTo("도쿄");
        assertThat(response.weatherCondition()).isEqualTo("rain");
        assertThat(response.temperatureCelsius()).isEqualTo(18.4d);
        assertThat(response.provider()).isEqualTo("openweather");
        assertThat(requestedUris).singleElement()
            .satisfies(uri -> {
                assertThat(uri).startsWith("/openweather/weather?");
                assertThat(uri).contains("lat=35.6895");
                assertThat(uri).contains("lon=139.6917");
                assertThat(uri).contains("appid=openweather-test-key");
            });
    }

    @Test
    void getCurrentWeatherFallsBackToOpenMeteoWhenOpenWeatherKeyIsMissing() {
        properties.getOpenweather().setApiKey("");
        properties.getOpenmeteo().setBaseUrl("http://localhost:" + httpServer.getAddress().getPort() + "/openmeteo");
        registerJsonResponse("/openmeteo/forecast",
            """
            {
              "current": {
                "temperature_2m": 19.95,
                "weather_code": 3
              }
            }
            """);

        WeatherCurrentResponseData response = weatherService.getCurrentWeather(
            35.6895d,
            139.6917d,
            "도쿄"
        );

        assertThat(response.locationLabel()).isEqualTo("도쿄");
        assertThat(response.weatherCondition()).isEqualTo("cloudy");
        assertThat(response.temperatureCelsius()).isEqualTo(20.0d);
        assertThat(response.provider()).isEqualTo("openmeteo");
        assertThat(requestedUris).singleElement()
            .satisfies(uri -> {
                assertThat(uri).startsWith("/openmeteo/forecast?");
                assertThat(uri).contains("latitude=35.6895");
                assertThat(uri).contains("longitude=139.6917");
                assertThat(uri).contains("current=temperature_2m,weather_code");
            });
    }

    @Test
    void searchLocationsReturnsOpenWeatherGeocodingResults() {
        registerJsonResponse("/geo/direct",
            """
            [
              {
                "name": "Tokyo",
                "country": "JP",
                "lat": 35.6895,
                "lon": 139.6917
              }
            ]
            """);

        WeatherLocationSearchResponseData response = weatherService.searchLocations("Tokyo");

        assertThat(response.locations()).hasSize(1);
        assertThat(response.locations().getFirst().label()).isEqualTo("Tokyo · JP");
        assertThat(response.locations().getFirst().latitude()).isEqualTo(35.6895d);
        assertThat(response.locations().getFirst().longitude()).isEqualTo(139.6917d);
        assertThat(response.locations().getFirst().country()).isEqualTo("JP");
        assertThat(requestedUris).singleElement()
            .satisfies(uri -> {
                assertThat(uri).startsWith("/geo/direct?");
                assertThat(uri).contains("q=Tokyo");
                assertThat(uri).contains("limit=5");
                assertThat(uri).contains("appid=openweather-test-key");
            });
    }

    @Test
    void searchLocationsFallsBackToOpenMeteoWhenOpenWeatherKeyIsMissing() {
        properties.getOpenweather().setApiKey("");
        properties.getOpenmeteo().setGeoBaseUrl("http://localhost:" + httpServer.getAddress().getPort() + "/openmeteo-geo");
        registerJsonResponse("/openmeteo-geo/search",
            """
            {
              "results": [
                {
                  "id": 1850147,
                  "name": "Tokyo",
                  "country_code": "JP",
                  "latitude": 35.6895,
                  "longitude": 139.6917
                }
              ]
            }
            """);

        WeatherLocationSearchResponseData response = weatherService.searchLocations("Tokyo");

        assertThat(response.locations()).hasSize(1);
        assertThat(response.locations().getFirst().id()).startsWith("openmeteo:1850147:");
        assertThat(response.locations().getFirst().label()).isEqualTo("Tokyo · JP");
        assertThat(response.locations().getFirst().latitude()).isEqualTo(35.6895d);
        assertThat(response.locations().getFirst().longitude()).isEqualTo(139.6917d);
        assertThat(response.locations().getFirst().country()).isEqualTo("JP");
        assertThat(requestedUris).singleElement()
            .satisfies(uri -> {
                assertThat(uri).startsWith("/openmeteo-geo/search?");
                assertThat(uri).contains("name=Tokyo");
                assertThat(uri).contains("count=5");
                assertThat(uri).contains("language=ko");
            });
    }

    @Test
    void getCurrentWeatherUsesKmaForKoreanCoordinatesWhenKeyExists() {
        properties.getKma().setServiceKey("kma-test-key");
        registerJsonResponse("/kma/getUltraSrtNcst",
            """
            {
              "response": {
                "header": { "resultCode": "00" },
                "body": {
                  "items": {
                    "item": [
                      { "category": "T1H", "obsrValue": "21.2" },
                      { "category": "PTY", "obsrValue": "3" }
                    ]
                  }
                }
              }
            }
            """);

        WeatherCurrentResponseData response = weatherService.getCurrentWeather(
            37.5665d,
            126.9780d,
            "서울"
        );

        assertThat(response.locationLabel()).isEqualTo("서울");
        assertThat(response.weatherCondition()).isEqualTo("snow");
        assertThat(response.temperatureCelsius()).isEqualTo(21.2d);
        assertThat(response.provider()).isEqualTo("kma");
        assertThat(requestedUris).singleElement()
            .satisfies(uri -> {
                assertThat(uri).startsWith("/kma/getUltraSrtNcst?");
                assertThat(uri).contains("serviceKey=kma-test-key");
                assertThat(uri).contains("base_date=20260528");
                assertThat(uri).contains("base_time=1200");
            });
    }

    private void registerJsonResponse(String path, String jsonBody) {
        httpServer.createContext(path, exchange -> {
            requestedUris.add(exchange.getRequestURI().toString());
            writeJson(exchange, jsonBody);
        });
    }

    private void writeJson(HttpExchange exchange, String body) throws IOException {
        byte[] responseBytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, responseBytes.length);
        exchange.getResponseBody().write(responseBytes);
        exchange.close();
    }
}
