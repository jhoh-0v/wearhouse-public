package modules.media.validator;

import com.wearhouse.backend.config.ApiException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import modules.media.entity.MediaType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
public class MediaUploadValidator {

    private static final long MAX_FILE_SIZE_BYTES = 10L * 1024L * 1024L;
    private static final int MAX_IMAGE_WIDTH = 4000;
    private static final int MAX_IMAGE_HEIGHT = 4000;
    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
        "image/jpeg",
        "image/png",
        "image/webp"
    );
    private static final Set<String> MEDIA_API_PART_NAMES = Set.of("file", "media_type");
    private static final Set<String> PROFILE_IMAGE_PART_NAMES = Set.of("file");
    private static final Set<String> CLOSET_UPLOAD_PART_NAMES = Set.of("image", "title", "category", "season");

    public MediaType validate(String mediaTypeValue, MultipartFile file, Set<String> requestPartNames) {
        return validate(mediaTypeValue, file, requestPartNames, MEDIA_API_PART_NAMES);
    }

    public MediaType validateClosetUpload(MultipartFile file, Set<String> requestPartNames) {
        return validate(MediaType.image.name(), file, requestPartNames, CLOSET_UPLOAD_PART_NAMES);
    }

    public MediaType validateProfileImageUpload(MultipartFile file, Set<String> requestPartNames) {
        return validate(MediaType.image.name(), file, requestPartNames, PROFILE_IMAGE_PART_NAMES);
    }

    public void validateDecodedImage(String mimeType, byte[] content) {
        if (mimeType == null || !ALLOWED_MIME_TYPES.contains(mimeType)) {
            throw invalidType();
        }

        if (content == null || content.length == 0) {
            throw invalidRequest();
        }

        try {
            try (ImageInputStream imageInputStream = ImageIO.createImageInputStream(new ByteArrayInputStream(content))) {
                if (imageInputStream == null) {
                    throw invalidRequest();
                }

                var readers = ImageIO.getImageReaders(imageInputStream);
                if (!readers.hasNext()) {
                    throw invalidRequest();
                }

                ImageReader reader = readers.next();
                try {
                    reader.setInput(imageInputStream, true, true);
                    int width = reader.getWidth(0);
                    int height = reader.getHeight(0);
                    if (width <= 0 || height <= 0 || width > MAX_IMAGE_WIDTH || height > MAX_IMAGE_HEIGHT) {
                        throw invalidRequest();
                    }
                    if (reader.read(0) == null) {
                        throw invalidRequest();
                    }
                } finally {
                    reader.dispose();
                }
            }
            return;
        } catch (IOException exception) {
            throw invalidRequest();
        }
    }

    private MediaType validate(
        String mediaTypeValue,
        MultipartFile file,
        Set<String> requestPartNames,
        Set<String> allowedPartNames
    ) {
        if (requestPartNames != null && !allowedPartNames.containsAll(requestPartNames)) {
            throw invalidRequest();
        }

        MediaType mediaType = parseMediaType(mediaTypeValue);
        if (mediaType != MediaType.image) {
            throw invalidType();
        }

        if (file == null || file.isEmpty()) {
            throw invalidRequest();
        }

        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw invalidRequest();
        }

        if (!ALLOWED_MIME_TYPES.contains(file.getContentType())) {
            throw invalidType();
        }

        return mediaType;
    }

    private MediaType parseMediaType(String value) {
        try {
            return MediaType.fromApiValue(value);
        } catch (RuntimeException exception) {
            throw invalidType();
        }
    }

    private ApiException invalidType() {
        return new ApiException(
            "MEDIA_INVALID_TYPE",
            "Unsupported media type.",
            HttpStatus.BAD_REQUEST
        );
    }

    private ApiException invalidRequest() {
        return new ApiException(
            "INVALID_REQUEST",
            "Request payload is invalid.",
            HttpStatus.BAD_REQUEST
        );
    }

}
