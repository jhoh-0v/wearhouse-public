package modules.closet.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class ClothingCategoryConverter extends LowercaseEnumAttributeConverter<ClothingCategory> {

    public ClothingCategoryConverter() {
        super(ClothingCategory.class);
    }
}
