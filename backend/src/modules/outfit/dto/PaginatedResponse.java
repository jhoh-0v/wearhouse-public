package modules.outfit.dto;

import java.util.List;

public record PaginatedResponse<T>(
    List<T> items,
    PaginationData pagination
) {
}
