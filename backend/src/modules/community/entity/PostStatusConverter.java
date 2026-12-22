package modules.community.entity;

import com.wearhouse.backend.config.persistence.LowercaseEnumAttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class PostStatusConverter extends LowercaseEnumAttributeConverter<PostStatus> {

    public PostStatusConverter() {
        super(PostStatus.class);
    }
}
