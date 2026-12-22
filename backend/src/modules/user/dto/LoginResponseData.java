package modules.user.dto;

public record LoginResponseData(
    String accessToken,
    String refreshToken,
    AuthUserData user
) {
}
