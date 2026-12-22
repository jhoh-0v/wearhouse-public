package modules.user.validator;

import com.wearhouse.backend.config.ApiException;
import modules.user.dto.UpdateUserProfileRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class UserProfileValidator {

    public void validate(UpdateUserProfileRequest request) {
        if (request.isDisplayNameSet()) {
            String displayName = request.getDisplayName();
            if (displayName == null || displayName.isBlank() || displayName.length() > 40) {
                throw invalidRequest();
            }
        }

        if (request.isProfileImageUrlSet() && request.getProfileImageUrl() != null) {
            throw invalidRequest();
        }

        if (request.isAccountVisibilitySet() && request.getAccountVisibility() == null) {
            throw invalidRequest();
        }

        if (request.isGenderSet() && request.getGender() == null) {
            throw invalidRequest();
        }

        if (request.isAgeGroupSet() && request.getAgeGroup() == null) {
            throw invalidRequest();
        }

        if (request.isHeightCmSet() && request.getHeightCm() != null) {
            int heightCm = request.getHeightCm();
            if (heightCm < 150 || heightCm > 200) {
                throw invalidRequest();
            }
        }

        if (request.isWeightKgSet() && request.getWeightKg() != null) {
            int weightKg = request.getWeightKg();
            if (weightKg < 30 || weightKg > 150) {
                throw invalidRequest();
            }
        }
    }

    private ApiException invalidRequest() {
        return new ApiException("INVALID_REQUEST", "Request payload is invalid.", HttpStatus.BAD_REQUEST);
    }
}
