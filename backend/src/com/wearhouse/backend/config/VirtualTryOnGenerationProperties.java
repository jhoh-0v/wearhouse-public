package com.wearhouse.backend.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "wearhouse.virtual-tryon.generation")
public class VirtualTryOnGenerationProperties {

    private String provider = "local";
    private Duration timeout = Duration.ofSeconds(120);
    private String mannequinImageRoot;
    private Replicate replicate = new Replicate();
    private Gemini gemini = new Gemini();
    private OpenAi openai = new OpenAi();

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public Duration getTimeout() {
        return timeout;
    }

    public void setTimeout(Duration timeout) {
        this.timeout = timeout;
    }

    public String getMannequinImageRoot() {
        return mannequinImageRoot;
    }

    public void setMannequinImageRoot(String mannequinImageRoot) {
        this.mannequinImageRoot = mannequinImageRoot;
    }

    public Replicate getReplicate() {
        return replicate;
    }

    public void setReplicate(Replicate replicate) {
        this.replicate = replicate;
    }

    public Gemini getGemini() {
        return gemini;
    }

    public void setGemini(Gemini gemini) {
        this.gemini = gemini;
    }

    public OpenAi getOpenai() {
        return openai;
    }

    public void setOpenai(OpenAi openai) {
        this.openai = openai;
    }

    public static class Replicate {

        private String apiToken;
        private String model = "omnious/vella-1.5";
        private String mannequinImageUrl;
        private String baseUrl = "https://api.replicate.com/v1";

        public String getApiToken() {
            return apiToken;
        }

        public void setApiToken(String apiToken) {
            this.apiToken = apiToken;
        }

        public String getModel() {
            return model;
        }

        public void setModel(String model) {
            this.model = model;
        }

        public String getMannequinImageUrl() {
            return mannequinImageUrl;
        }

        public void setMannequinImageUrl(String mannequinImageUrl) {
            this.mannequinImageUrl = mannequinImageUrl;
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl;
        }
    }

    public static class Gemini {

        private String apiKey;
        private String model = "gemini-2.5-flash-image";
        private String baseUrl = "https://generativelanguage.googleapis.com";

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey;
        }

        public String getModel() {
            return model;
        }

        public void setModel(String model) {
            this.model = model;
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl;
        }
    }

    public static class OpenAi {

        private String apiKey;
        private String model = "gpt-image-1.5";
        private String baseUrl = "https://api.openai.com/v1";
        private String size = "1024x1536";
        private String quality = "high";
        private String inputFidelity = "high";
        private String outputFormat = "jpeg";

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey;
        }

        public String getModel() {
            return model;
        }

        public void setModel(String model) {
            this.model = model;
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl;
        }

        public String getSize() {
            return size;
        }

        public void setSize(String size) {
            this.size = size;
        }

        public String getQuality() {
            return quality;
        }

        public void setQuality(String quality) {
            this.quality = quality;
        }

        public String getInputFidelity() {
            return inputFidelity;
        }

        public void setInputFidelity(String inputFidelity) {
            this.inputFidelity = inputFidelity;
        }

        public String getOutputFormat() {
            return outputFormat;
        }

        public void setOutputFormat(String outputFormat) {
            this.outputFormat = outputFormat;
        }
    }
}
