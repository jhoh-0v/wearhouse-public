package modules.user.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.UUID;
import modules.user.dto.PaginatedResponse;
import modules.user.dto.PaginationData;
import modules.user.dto.UserBlockResponseData;
import modules.user.entity.UserAccountVisibility;
import modules.user.entity.UserBlockEntity;
import modules.user.entity.UserEntity;
import modules.user.repository.UserBlockRepository;
import modules.user.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserPrivacyService {

    private final UserRepository userRepository;
    private final UserBlockRepository userBlockRepository;

    public UserPrivacyService(UserRepository userRepository, UserBlockRepository userBlockRepository) {
        this.userRepository = userRepository;
        this.userBlockRepository = userBlockRepository;
    }

    @Transactional
    public UserBlockResponseData blockUser(UUID authenticatedUserId, UUID blockedUserId) {
        requireExistingUser(authenticatedUserId);
        requireExistingUser(blockedUserId);
        if (authenticatedUserId.equals(blockedUserId)) {
            throw new ApiException(
                "USER_BLOCK_SELF_FORBIDDEN",
                "User cannot block themselves.",
                HttpStatus.BAD_REQUEST
            );
        }

        if (!userBlockRepository.existsByBlockerUserIdAndBlockedUserId(authenticatedUserId, blockedUserId)) {
            UserBlockEntity block = new UserBlockEntity();
            block.setId(UUID.randomUUID());
            block.setBlockerUserId(authenticatedUserId);
            block.setBlockedUserId(blockedUserId);
            block.setCreatedAt(Instant.now());
            userBlockRepository.save(block);
        }

        return new UserBlockResponseData(blockedUserId, true);
    }

    @Transactional
    public UserBlockResponseData unblockUser(UUID authenticatedUserId, UUID blockedUserId) {
        requireExistingUser(authenticatedUserId);
        requireExistingUser(blockedUserId);

        userBlockRepository.findByBlockerUserIdAndBlockedUserId(authenticatedUserId, blockedUserId)
            .ifPresent(userBlockRepository::delete);

        return new UserBlockResponseData(blockedUserId, false);
    }

    public PaginatedResponse<UserBlockResponseData> listBlockedUsers(
        UUID authenticatedUserId,
        int page,
        int pageSize
    ) {
        requireExistingUser(authenticatedUserId);

        Page<UserBlockEntity> resultPage = userBlockRepository.findByBlockerUserId(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );

        return new PaginatedResponse<>(
            resultPage.getContent()
                .stream()
                .map(block -> new UserBlockResponseData(block.getBlockedUserId(), true))
                .toList(),
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    public boolean canViewPublicProfile(UUID authenticatedUserId, UserEntity targetUser) {
        if (targetUser.getId().equals(authenticatedUserId)) {
            return true;
        }
        return targetUser.getAccountVisibility() == UserAccountVisibility.PUBLIC
            && !hasBlockRelationship(authenticatedUserId, targetUser.getId());
    }

    public boolean canViewPublicContent(UUID authenticatedUserId, UUID authorUserId) {
        if (authorUserId.equals(authenticatedUserId)) {
            return true;
        }

        return userRepository.findById(authorUserId)
            .map(author -> author.getAccountVisibility() == UserAccountVisibility.PUBLIC
                && !hasBlockRelationship(authenticatedUserId, authorUserId))
            .orElse(false);
    }

    public boolean hasBlockRelationship(UUID userId, UUID otherUserId) {
        return userBlockRepository.existsByBlockerUserIdAndBlockedUserId(userId, otherUserId)
            || userBlockRepository.existsByBlockerUserIdAndBlockedUserId(otherUserId, userId);
    }

    private void requireExistingUser(UUID userId) {
        if (!userRepository.existsById(userId)) {
            throw new ApiException(
                "USER_NOT_FOUND",
                "The requested user does not exist.",
                HttpStatus.NOT_FOUND
            );
        }
    }
}
