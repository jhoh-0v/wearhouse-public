package modules.user.mapper;

import modules.user.dto.UserResponseData;
import modules.user.dto.PublicUserProfileResponseData;
import modules.user.entity.UserEntity;
import org.springframework.stereotype.Component;

@Component
public class UserMapper {

    public UserResponseData toResponse(UserEntity entity) {
        return toResponse(entity, entity.getProfileImageUrl());
    }

    public UserResponseData toResponse(UserEntity entity, String profileImageUrl) {
        return new UserResponseData(
            entity.getId(),
            entity.getEmail(),
            entity.getUsername(),
            entity.getDisplayName(),
            profileImageUrl,
            entity.getAccountVisibility(),
            entity.getGender(),
            entity.getAgeGroup(),
            entity.getHeightCm(),
            entity.getWeightKg(),
            entity.getVirtualBalance(),
            entity.getCreatedAt(),
            entity.getUpdatedAt()
        );
    }

    public PublicUserProfileResponseData toPublicProfileResponse(UserEntity entity) {
        return toPublicProfileResponse(entity, entity.getProfileImageUrl());
    }

    public PublicUserProfileResponseData toPublicProfileResponse(UserEntity entity, String profileImageUrl) {
        return new PublicUserProfileResponseData(
            entity.getId(),
            entity.getDisplayName(),
            profileImageUrl
        );
    }
}
