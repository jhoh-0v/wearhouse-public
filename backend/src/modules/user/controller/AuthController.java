package modules.user.controller;

import jakarta.validation.Valid;
import modules.user.dto.DataResponse;
import modules.user.dto.LoginRequest;
import modules.user.dto.LoginResponseData;
import modules.user.dto.RefreshRequest;
import modules.user.dto.RefreshResponseData;
import modules.user.dto.SignupRequest;
import modules.user.dto.SignupResponseData;
import modules.user.service.AuthService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/signup")
    public DataResponse<SignupResponseData> signup(@Valid @RequestBody SignupRequest request) {
        return new DataResponse<>(authService.signup(request));
    }

    @PostMapping("/login")
    public DataResponse<LoginResponseData> login(@Valid @RequestBody LoginRequest request) {
        return new DataResponse<>(authService.login(request));
    }

    @PostMapping("/refresh")
    public DataResponse<RefreshResponseData> refresh(@Valid @RequestBody RefreshRequest request) {
        return new DataResponse<>(authService.refresh(request));
    }
}
