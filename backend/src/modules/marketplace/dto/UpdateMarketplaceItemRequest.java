package modules.marketplace.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Pattern;
import java.math.BigDecimal;
import modules.marketplace.entity.MarketplaceCondition;
import modules.marketplace.entity.MarketplaceStatus;

public class UpdateMarketplaceItemRequest {

    private String title;

    private String description;

    @DecimalMin(value = "0.0", inclusive = false)
    private BigDecimal price;

    private MarketplaceCondition condition;

    private MarketplaceStatus status;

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

    public MarketplaceCondition getCondition() {
        return condition;
    }

    public void setCondition(MarketplaceCondition condition) {
        this.condition = condition;
    }

    public MarketplaceStatus getStatus() {
        return status;
    }

    public void setStatus(MarketplaceStatus status) {
        this.status = status;
    }
}
