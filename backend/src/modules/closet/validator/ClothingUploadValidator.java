package modules.closet.validator;

import com.wearhouse.backend.config.ApiException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import modules.closet.dto.CreateClothingItemRequest;
import modules.closet.entity.ClothingSeason;
import modules.closet.service.ClothingAnalysisResult;
import modules.closet.support.ClothingColorPalette;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class ClothingUploadValidator {

    public CreateClothingItemRequest toCreateRequest(String stableImageUrl, ClothingAnalysisResult analysisResult) {
        if (analysisResult.category() == null || isBlank(analysisResult.color())) {
            throw invalidMetadata();
        }

        CreateClothingItemRequest request = new CreateClothingItemRequest();
        request.setImageUrl(stableImageUrl);
        request.setCategory(analysisResult.category());
        request.setColor(normalizeColor(analysisResult.color()));
        request.setMaterial(normalizeNullableText(analysisResult.material()));
        request.setPattern(normalizeNullableText(analysisResult.pattern()));
        request.setSeason(analysisResult.season() == null ? ClothingSeason.ALL_SEASON : analysisResult.season());
        request.setStyleTags(normalizeStyleTags(analysisResult.styleTags()));
        request.setBrand(normalizeNullableText(analysisResult.brand()));
        return request;
    }

    private List<String> normalizeStyleTags(List<String> styleTags) {
        if (styleTags == null) {
            return List.of();
        }

        List<String> normalized = styleTags.stream()
            .map(this::normalizeNullableText)
            .filter(value -> value != null && !value.isBlank())
            .toList();

        return new ArrayList<>(new LinkedHashSet<>(normalized));
    }

    private String normalizeColor(String value) {
        String normalized = ClothingColorPalette.normalize(value);
        if (!ClothingColorPalette.contains(normalized)) {
            throw invalidMetadata();
        }
        return normalized;
    }

    private String normalizeNullableText(String value) {
        if (value == null) {
            return null;
        }

        String normalized = value.trim();
        return normalized.isEmpty() ? null : normalized;
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private ApiException invalidMetadata() {
        return new ApiException(
            "CLOTHING_ITEM_INVALID_METADATA",
            "Clothing metadata failed validation.",
            HttpStatus.BAD_REQUEST
        );
    }
}
