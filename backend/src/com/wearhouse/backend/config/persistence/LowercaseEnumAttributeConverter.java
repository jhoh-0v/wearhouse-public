package com.wearhouse.backend.config.persistence;

import jakarta.persistence.AttributeConverter;
import java.util.Locale;

public abstract class LowercaseEnumAttributeConverter<T extends Enum<T>> implements AttributeConverter<T, String> {

    private final Class<T> enumClass;

    protected LowercaseEnumAttributeConverter(Class<T> enumClass) {
        this.enumClass = enumClass;
    }

    @Override
    public String convertToDatabaseColumn(T attribute) {
        if (attribute == null) {
            return null;
        }

        return attribute.name().toLowerCase(Locale.ROOT);
    }

    @Override
    public T convertToEntityAttribute(String dbData) {
        if (dbData == null) {
            return null;
        }

        return Enum.valueOf(enumClass, dbData.toUpperCase(Locale.ROOT));
    }
}
