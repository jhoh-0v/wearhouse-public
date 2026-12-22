package modules.media.service;

import com.wearhouse.backend.config.ApiException;
import java.net.URI;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

@Service
@Profile("!local")
public class S3CompatibleMediaStorageClient implements MediaStorageClient {

    private static final Duration SIGNED_URL_TTL = Duration.ofMinutes(15);
    private static final Logger log = LoggerFactory.getLogger(S3CompatibleMediaStorageClient.class);

    private final String bucket;
    private final String endpointUrl;
    private final S3Client s3Client;
    private final S3Presigner s3Presigner;

    public S3CompatibleMediaStorageClient(
        @Value("${STORAGE_PROVIDER:s3_compatible}") String storageProvider,
        @Value("${aws.s3.bucket:${S3_BUCKET_NAME:wearhouse-storage}}") String bucket,
        @Value("${aws.s3.region:${S3_REGION:ap-northeast-1}}") String region,
        @Value("${aws.s3.endpoint-url:${AWS_ENDPOINT_URL_S3:${AWS_ENDPOINT_URL:}}}") String endpointUrl,
        @Value("${aws.s3.access-key-id:${AWS_ACCESS_KEY_ID:}}") String accessKeyId,
        @Value("${aws.s3.secret-access-key:${AWS_SECRET_ACCESS_KEY:}}") String secretAccessKey
    ) {
        if (!"s3_compatible".equals(storageProvider)) {
            throw new IllegalStateException("Media Core v1 requires S3-compatible object storage.");
        }

        this.bucket = bucket;
        this.endpointUrl = endpointUrl == null ? "" : endpointUrl.trim();
        Region awsRegion = Region.of(region);
        boolean hasStaticCredentials = hasStaticCredentials(accessKeyId, secretAccessKey);
        AwsCredentialsProvider credentialsProvider = resolveCredentialsProvider(accessKeyId, secretAccessKey);
        var s3ClientBuilder = S3Client.builder()
            .region(awsRegion)
            .credentialsProvider(credentialsProvider);
        var s3PresignerBuilder = S3Presigner.builder()
            .region(awsRegion)
            .credentialsProvider(credentialsProvider);

        if (!this.endpointUrl.isBlank()) {
            URI endpoint = URI.create(this.endpointUrl);
            s3ClientBuilder.endpointOverride(endpoint)
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build());
            s3PresignerBuilder.endpointOverride(endpoint)
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build());
        }

        this.s3Client = s3ClientBuilder.build();
        this.s3Presigner = s3PresignerBuilder.build();
        log.info(
            "S3-compatible media storage configured. bucket={}, region={}, endpoint={}, credentialsSource={}",
            this.bucket,
            region,
            this.endpointUrl.isBlank() ? "<aws-default>" : this.endpointUrl,
            hasStaticCredentials ? "explicit-env" : "aws-default-provider-chain"
        );
    }

    private AwsCredentialsProvider resolveCredentialsProvider(String accessKeyId, String secretAccessKey) {
        if (hasStaticCredentials(accessKeyId, secretAccessKey)) {
            return StaticCredentialsProvider.create(
                AwsBasicCredentials.create(accessKeyId.trim(), secretAccessKey.trim())
            );
        }

        return DefaultCredentialsProvider.create();
    }

    private boolean hasStaticCredentials(String accessKeyId, String secretAccessKey) {
        String normalizedAccessKeyId = accessKeyId == null ? "" : accessKeyId.trim();
        String normalizedSecretAccessKey = secretAccessKey == null ? "" : secretAccessKey.trim();

        return !normalizedAccessKeyId.isBlank() && !normalizedSecretAccessKey.isBlank();
    }

    @Override
    public StoredObject upload(MediaStorageNamespace namespace, UUID mediaAssetId, String mimeType, byte[] content) {
        try {
            String key = storageKey(namespace, mediaAssetId, mimeType);
            s3Client.putObject(
                PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(key)
                    .contentType(mimeType)
                    .build(),
                RequestBody.fromBytes(content)
            );
            return new StoredObject(stableStorageUrl(key), sign(key));
        } catch (RuntimeException exception) {
            log.error(
                "S3-compatible media upload failed. bucket={}, endpoint={}, mediaAssetId={}, mimeType={}, exceptionType={}, message={}",
                bucket,
                endpointUrl.isBlank() ? "<default>" : endpointUrl,
                mediaAssetId,
                mimeType,
                exception.getClass().getName(),
                exception.getMessage(),
                exception
            );
            throw new ApiException(
                "MEDIA_UPLOAD_FAILED",
                "File upload failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    @Override
    public void delete(String stableStorageUrl) {
        if (stableStorageUrl == null || stableStorageUrl.isBlank()) {
            return;
        }

        try {
            String key = extractStorageKey(stableStorageUrl);
            s3Client.deleteObject(
                DeleteObjectRequest.builder()
                    .bucket(bucket)
                    .key(key)
                    .build()
            );
        } catch (RuntimeException exception) {
            log.error(
                "CRITICAL_ORPHAN_ALERT S3-compatible media cleanup failed. bucket={}, endpoint={}, storageUrl={}, exceptionType={}, message={}",
                bucket,
                endpointUrl.isBlank() ? "<default>" : endpointUrl,
                stableStorageUrl,
                exception.getClass().getName(),
                exception.getMessage(),
                exception
            );
        }
    }

    @Override
    public String regenerateSignedUrl(String currentStorageUrl) {
        try {
            return sign(extractStorageKey(currentStorageUrl));
        } catch (RuntimeException exception) {
            log.error(
                "S3-compatible signed URL regeneration failed. bucket={}, endpoint={}, storageUrl={}, exceptionType={}, message={}",
                bucket,
                endpointUrl.isBlank() ? "<default>" : endpointUrl,
                currentStorageUrl,
                exception.getClass().getName(),
                exception.getMessage(),
                exception
            );
            throw new ApiException(
                "INTERNAL_SERVER_ERROR",
                "Unexpected server error.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

    private String sign(String key) {
        GetObjectRequest getObjectRequest = GetObjectRequest.builder()
            .bucket(bucket)
            .key(key)
            .build();

        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
            .signatureDuration(SIGNED_URL_TTL)
            .getObjectRequest(getObjectRequest)
            .build();

        return s3Presigner.presignGetObject(presignRequest).url().toString();
    }

    private String stableStorageUrl(String key) {
        return "s3://" + bucket + "/" + key;
    }

    private String storageKey(MediaStorageNamespace namespace, UUID mediaAssetId, String mimeType) {
        LocalDate uploadDate = LocalDate.now(ZoneOffset.UTC);
        return "media/"
            + namespace.pathSegment()
            + "/"
            + uploadDate.getYear()
            + "/"
            + String.format("%02d", uploadDate.getMonthValue())
            + "/"
            + String.format("%02d", uploadDate.getDayOfMonth())
            + "/"
            + mediaAssetId
            + extensionForMimeType(mimeType);
    }

    private String extractStorageKey(String storageUrl) {
        if (storageUrl.startsWith("s3://")) {
            String withoutScheme = storageUrl.substring("s3://".length());
            int slashIndex = withoutScheme.indexOf('/');
            if (slashIndex < 0) {
                throw new IllegalArgumentException("Invalid storage path.");
            }
            return withoutScheme.substring(slashIndex + 1);
        }

        String path = URI.create(storageUrl).getPath();
        String normalized = path.startsWith("/") ? path.substring(1) : path;

        if (normalized.startsWith(bucket + "/")) {
            return normalized.substring(bucket.length() + 1);
        }

        return normalized;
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
