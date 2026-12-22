package modules.community.dto;

import java.util.UUID;

public record DeleteResponseData(
    boolean deleted,
    UUID id
) {
}
