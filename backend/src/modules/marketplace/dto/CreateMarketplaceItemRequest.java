package modules.marketplace.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.math.BigDecimal;
import java.util.UUID;
import modules.marketplace.entity.MarketplaceCondition;

public class CreateMarketplaceItemRequest {

    @NotNull
    private UUID clothingItemId;

    @NotBlank
    private String title;

    private String description;

    @NotNull
    @DecimalMin(value = "0.0", inclusive = false)
    private BigDecimal price;

    @NotBlank
    @Pattern(regexp = "^[A-Z]{3}$")
    private String currency;

    @NotNull
    private MarketplaceCondition condition;

    public UUID getClothingItemId() {
        return clothingItemId;
    }

    public void setClothingItemId(UUID clothingItemId) {
        this.clothingItemId = clothingItemId;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public BigDecimal getPrice() {
        return price;
    }

    public void setPrice(BigDecimal price) {
        this.price = price;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    public MarketplaceCondition getCondition() {
        return condition;
    }

    public void setCondition(MarketplaceCondition condition) {
        this.condition = condition;
    }
}
