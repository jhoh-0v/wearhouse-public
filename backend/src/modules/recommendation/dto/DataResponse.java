package modules.recommendation.dto;

public record DataResponse<T>(
    T data
) {
}
