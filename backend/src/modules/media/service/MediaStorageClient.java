package modules.media.service;

import java.util.UUID;

public interface MediaStorageClient {

    StoredObject upload(MediaStorageNamespace namespace, UUID mediaAssetId, String mimeType, byte[] content);

    void delete(String stableStorageUrl);

    String regenerateSignedUrl(String currentStorageUrl);

    record StoredObject(String stableStorageUrl, String signedStorageUrl) {
    }
}
