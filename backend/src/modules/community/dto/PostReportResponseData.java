package modules.community.dto;

import java.time.Instant;
import java.util.UUID;
import modules.community.entity.PostReportReason;

public record PostReportResponseData(
    UUID id,
    UUID postId,
    UUID reporterUserId,
    PostReportReason reason,
    String detail,
    Instant createdAt
) {
}
