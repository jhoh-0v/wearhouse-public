package modules.marketplace.controller;

import modules.marketplace.entity.MarketplaceCondition;
import org.springframework.core.convert.converter.Converter;
import org.springframework.stereotype.Component;

@Component
public class MarketplaceConditionRequestParamConverter implements Converter<String, MarketplaceCondition> {

    @Override
    public MarketplaceCondition convert(String source) {
        return MarketplaceCondition.fromApiValue(source);
    }
}
