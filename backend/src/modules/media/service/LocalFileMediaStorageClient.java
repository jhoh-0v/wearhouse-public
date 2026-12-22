package modules.media.service;

import com.wearhouse.backend.config.ApiException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import java.util.UUID;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
@Primary
@Profile("local")
public class LocalFileMediaStorageClient implements MediaStorageClient {

    private final Path mediaRoot;

    public LocalFileMediaStorageClient() {
        this.mediaRoot = Path.of("uploads", "local-media").toAbsolutePath().normalize();
    }

    @Override
    public StoredObject upload(MediaStorageNamespace namespace, UUID mediaAssetId, String mimeType, byte[] content) {
        try {
            Files.createDirectories(mediaRoot);
            String fileName = mediaAssetId + extensionForMimeType(mimeType);
            Path target = resolveStoredFile(fileName);
            Files.write(target, content);
            String storageUrl = "/media/local/" + fileName;
            return new StoredObject(storageUrl, storageUrl);
        } catch (RuntimeException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "MEDIA_UPLOAD_FAILED",
                "File upload failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    @Override
    public void delete(String stableStorageUrl) {
        if (stableStorageUrl == null || !stableStorageUrl.startsWith("/media/local/")) {
            return;
        }

        try {
            String fileName = stableStorageUrl.substring(stableStorageUrl.lastIndexOf('/') + 1);
            Files.deleteIfExists(resolveStoredFile(fileName));
        } catch (Exception exception) {
            // Best-effort cleanup; stale local files are safer than failing the original request path.
        }
    }

    @Override
    public String regenerateSignedUrl(String currentStorageUrl) {
        return currentStorageUrl;
    }

    public Resource loadLocalFile(String fileName) {
        try {
            Path target = resolveStoredFile(fileName);
            if (!Files.isRegularFile(target)) {
                throw new ApiException(
                    "MEDIA_NOT_FOUND",
                    "Media asset does not exist.",
                    HttpStatus.NOT_FOUND
                );
            }
            return new UrlResource(target.toUri());
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ApiException(
                "MEDIA_NOT_FOUND",
                "Media asset does not exist.",
                HttpStatus.NOT_FOUND
            );
        }
    }

    private Path resolveStoredFile(String fileName) {
        Path target = mediaRoot.resolve(fileName).normalize();
        if (!target.startsWith(mediaRoot) || target.getFileName() == null) {
            throw new IllegalArgumentException("Invalid local media path.");
        }
        return target;
    }

    private String extensionForMimeType(String mimeType) {
        return switch (mimeType) {
            case "image/jpeg" -> ".jpg";
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> throw new IllegalArgumentException("Unsupported media type.");
        };
    }
}
