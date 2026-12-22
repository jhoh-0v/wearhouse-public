package modules.recommendation.dto;

import java.util.List;

public record PaginatedResponse<T>(
    List<T> items,
    PaginationData pagination
) {
}
