package modules.recommendation.dto;

public record PaginationData(
    int page,
    int pageSize,
    long totalItems,
    int totalPages
) {
}
