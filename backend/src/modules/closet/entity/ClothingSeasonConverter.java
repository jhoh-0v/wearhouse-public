package modules.closet.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class ClothingSeasonConverter extends LowercaseEnumAttributeConverter<ClothingSeason> {

    public ClothingSeasonConverter() {
        super(ClothingSeason.class);
    }
}
