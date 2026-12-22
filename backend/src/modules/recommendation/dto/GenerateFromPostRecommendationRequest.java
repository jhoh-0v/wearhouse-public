package modules.recommendation.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;

public class GenerateFromPostRecommendationRequest {

    @NotNull
    private UUID sourcePostId;

    private String occasion;
    private String weatherCondition;
    private Double temperatureCelsius;
    private String preferredStyle;
    private List<UUID> excludedItemIds;

    public UUID getSourcePostId() {
        return sourcePostId;
    }

    public void setSourcePostId(UUID sourcePostId) {
        this.sourcePostId = sourcePostId;
    }

    public String getOccasion() {
        return occasion;
    }

    public void setOccasion(String occasion) {
        this.occasion = occasion;
    }

    public String getWeatherCondition() {
        return weatherCondition;
    }

    public void setWeatherCondition(String weatherCondition) {
        this.weatherCondition = weatherCondition;
    }

    public Double getTemperatureCelsius() {
        return temperatureCelsius;
    }

    public void setTemperatureCelsius(Double temperatureCelsius) {
        this.temperatureCelsius = temperatureCelsius;
    }

    public String getPreferredStyle() {
        return preferredStyle;
    }

    public void setPreferredStyle(String preferredStyle) {
        this.preferredStyle = preferredStyle;
    }

    public List<UUID> getExcludedItemIds() {
        return excludedItemIds;
    }

    public void setExcludedItemIds(List<UUID> excludedItemIds) {
        this.excludedItemIds = excludedItemIds;
    }
}
