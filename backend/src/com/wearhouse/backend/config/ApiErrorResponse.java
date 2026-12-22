package com.wearhouse.backend.config;

public record ApiErrorResponse(ApiError error) {

    public record ApiError(String code, String message) {
    }
}
