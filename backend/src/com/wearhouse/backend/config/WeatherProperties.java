package com.wearhouse.backend.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "wearhouse.weather")
public class WeatherProperties {

    private Duration timeout = Duration.ofSeconds(5);
    private Kma kma = new Kma();
    private OpenWeather openweather = new OpenWeather();
    private OpenMeteo openmeteo = new OpenMeteo();

    public Duration getTimeout() {
        return timeout;
    }

    public void setTimeout(Duration timeout) {
        this.timeout = timeout;
    }

    public Kma getKma() {
        return kma;
    }

    public void setKma(Kma kma) {
        this.kma = kma;
    }

    public OpenWeather getOpenweather() {
        return openweather;
    }

    public void setOpenweather(OpenWeather openweather) {
        this.openweather = openweather;
    }

    public OpenMeteo getOpenmeteo() {
        return openmeteo;
    }

    public void setOpenmeteo(OpenMeteo openmeteo) {
        this.openmeteo = openmeteo;
    }

    public static class Kma {

        private String serviceKey;
        private String baseUrl = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0";

        public String getServiceKey() {
            return serviceKey;
        }

        public void setServiceKey(String serviceKey) {
            this.serviceKey = serviceKey;
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl;
        }
    }

    public static class OpenWeather {

        private String apiKey;
        private String baseUrl = "https://api.openweathermap.org/data/2.5";
        private String geoBaseUrl = "https://api.openweathermap.org/geo/1.0";

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey;
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl;
        }

        public String getGeoBaseUrl() {
            return geoBaseUrl;
        }

        public void setGeoBaseUrl(String geoBaseUrl) {
            this.geoBaseUrl = geoBaseUrl;
        }
    }

    public static class OpenMeteo {

        private boolean enabled = true;
        private String baseUrl = "https://api.open-meteo.com/v1";
        private String geoBaseUrl = "https://geocoding-api.open-meteo.com/v1";

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl;
        }

        public String getGeoBaseUrl() {
            return geoBaseUrl;
        }

        public void setGeoBaseUrl(String geoBaseUrl) {
            this.geoBaseUrl = geoBaseUrl;
        }
    }
}
