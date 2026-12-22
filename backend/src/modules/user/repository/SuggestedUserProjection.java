package modules.user.repository;

import java.util.UUID;

public interface SuggestedUserProjection {

    UUID getId();

    String getDisplayName();

    String getProfileImageUrl();

    long getPublicPostCount();

    long getReceivedLikeCount();
}
