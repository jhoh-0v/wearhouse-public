package modules.marketplace.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class MarketplaceConditionConverter extends LowercaseEnumAttributeConverter<MarketplaceCondition> {

    public MarketplaceConditionConverter() {
        super(MarketplaceCondition.class);
    }
}
