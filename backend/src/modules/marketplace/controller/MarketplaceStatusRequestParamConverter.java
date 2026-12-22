package modules.marketplace.controller;

import modules.marketplace.entity.MarketplaceStatus;
import org.springframework.core.convert.converter.Converter;
import org.springframework.stereotype.Component;

@Component
public class MarketplaceStatusRequestParamConverter implements Converter<String, MarketplaceStatus> {

    @Override
    public MarketplaceStatus convert(String source) {
        return MarketplaceStatus.fromApiValue(source);
    }
}
