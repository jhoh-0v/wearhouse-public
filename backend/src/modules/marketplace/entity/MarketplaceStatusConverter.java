package modules.marketplace.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class MarketplaceStatusConverter extends LowercaseEnumAttributeConverter<MarketplaceStatus> {

    public MarketplaceStatusConverter() {
        super(MarketplaceStatus.class);
    }
}
