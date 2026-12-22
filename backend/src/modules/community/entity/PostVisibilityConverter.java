package modules.community.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class PostVisibilityConverter extends LowercaseEnumAttributeConverter<PostVisibility> {

    public PostVisibilityConverter() {
        super(PostVisibility.class);
    }
}
