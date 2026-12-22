package modules.media.controller;

import modules.media.service.LocalFileMediaStorageClient;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("local")
@RequestMapping("/media/local")
public class LocalMediaFileController {

    private final LocalFileMediaStorageClient localFileMediaStorageClient;

    public LocalMediaFileController(LocalFileMediaStorageClient localFileMediaStorageClient) {
        this.localFileMediaStorageClient = localFileMediaStorageClient;
    }

    @GetMapping("/{fileName}")
    public ResponseEntity<Resource> getLocalMediaFile(@PathVariable String fileName) {
        return ResponseEntity.ok()
            .contentType(contentTypeFor(fileName))
            .body(localFileMediaStorageClient.loadLocalFile(fileName));
    }

    private MediaType contentTypeFor(String fileName) {
        String lowerCaseFileName = fileName.toLowerCase();
        if (lowerCaseFileName.endsWith(".jpg") || lowerCaseFileName.endsWith(".jpeg")) {
            return MediaType.IMAGE_JPEG;
        }
        if (lowerCaseFileName.endsWith(".png")) {
            return MediaType.IMAGE_PNG;
        }
        if (lowerCaseFileName.endsWith(".webp")) {
            return MediaType.parseMediaType("image/webp");
        }
        return MediaType.APPLICATION_OCTET_STREAM;
    }
}
