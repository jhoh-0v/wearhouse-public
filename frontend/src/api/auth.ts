import { apiRequest } from "./http";

export interface LoginRequest {
  email: string;
  password: string;
}

export interface SignupRequest {
  email: string;
  password: string;
  username: string;
  display_name: string;
}

export interface AuthenticatedUserSummary {
  id: string;
  email: string;
  username: string;
  display_name: string;
}

export interface CanonicalUser {
  id: string;
  email: string;
  username: string;
  display_name: string;
  profile_image_url: string | null;
  gender: "male" | "female" | "other" | "prefer_not_to_say";
  age_group: "teen" | "twenties" | "thirties" | "forties" | "fifties_plus";
  height_cm: number | null;
  weight_kg: number | null;
  created_at: string;
  updated_at: string;
}

export interface LoginResponse {
  data: {
    access_token: string;
    refresh_token: string;
    user: AuthenticatedUserSummary;
  };
}

export interface SignupResponse {
  data: {
    user: CanonicalUser;
  };
}

export interface RefreshResponse {
  data: {
    access_token: string;
  };
}

export interface CurrentUserResponse {
  data: CanonicalUser;
}

export async function login(request: LoginRequest) {
  return apiRequest<LoginResponse>("/auth/login", {
    method: "POST",
    body: request,
  });
}

export async function signup(request: SignupRequest) {
  return apiRequest<SignupResponse>("/auth/signup", {
    method: "POST",
    body: request,
  });
}

export async function refreshAccessToken(refreshToken: string) {
  return apiRequest<RefreshResponse>("/auth/refresh", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

export async function getCurrentUser(accessToken: string) {
  return apiRequest<CurrentUserResponse>("/users/me", {
    accessToken,
  });
}
