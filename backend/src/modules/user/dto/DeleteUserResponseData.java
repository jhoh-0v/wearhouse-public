package modules.user.dto;

import java.util.UUID;

public record DeleteUserResponseData(
    UUID id,
    boolean deleted
) {
}
