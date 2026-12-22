package modules.user.entity;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class UserAccountVisibilityConverter implements AttributeConverter<UserAccountVisibility, String> {

    @Override
    public String convertToDatabaseColumn(UserAccountVisibility attribute) {
        return attribute == null ? null : attribute.getApiValue();
    }

    @Override
    public UserAccountVisibility convertToEntityAttribute(String dbData) {
        return dbData == null ? null : UserAccountVisibility.fromApiValue(dbData);
    }
}
