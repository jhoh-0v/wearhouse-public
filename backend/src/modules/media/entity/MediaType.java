package modules.media.entity;

public enum MediaType {
    image;

    public static MediaType fromApiValue(String value) {
        for (MediaType mediaType : values()) {
            if (mediaType.name().equals(value)) {
                return mediaType;
            }
        }

        throw new IllegalArgumentException("Unsupported media type.");
    }
}
