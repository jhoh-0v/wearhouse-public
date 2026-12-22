package modules.community.validator;

import com.wearhouse.backend.config.ApiException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import modules.community.dto.UpdatePostRequest;
import modules.reference.service.ReferenceValidationService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class UpdatePostRequestValidator {

    private final ReferenceValidationService referenceValidationService;

    public UpdatePostRequestValidator(ReferenceValidationService referenceValidationService) {
        this.referenceValidationService = referenceValidationService;
    }

    public void validate(UUID authenticatedUserId, UpdatePostRequest request) {
        referenceValidationService.validatePostAuthorReferences(
            authenticatedUserId,
            request.getOutfitId(),
            request.getClothingItemIds(),
            request.getMediaAssetIds()
        );
        if (request.getHashtags() != null) {
            request.setHashtags(normalizeHashtags(request.getHashtags()));
        }
    }

    private List<String> normalizeHashtags(List<String> hashtags) {
        LinkedHashSet<String> normalized = new LinkedHashSet<>();
        for (String hashtag : hashtags) {
            if (hashtag == null) {
                throw invalidRequest();
            }

            String value = hashtag.trim();
            if (value.startsWith("#")) {
                value = value.substring(1).trim();
            }
            value = value.toLowerCase();

            if (value.isEmpty() || value.length() > 30 || value.contains(" ")) {
                throw invalidRequest();
            }
            normalized.add(value);
        }

        if (normalized.size() > 10) {
            throw invalidRequest();
        }

        return new ArrayList<>(normalized);
    }

    private ApiException invalidRequest() {
        return new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
    }
}
