import { CanonicalUser } from "./auth";
import { authenticatedApiRequest } from "./authenticated";

export interface UpdateCurrentUserRequest {
  display_name?: string;
  profile_image_url?: string | null;
  gender?: CanonicalUser["gender"];
  age_group?: CanonicalUser["age_group"];
  height_cm?: number | null;
  weight_kg?: number | null;
}

export interface CurrentUserResponse {
  data: CanonicalUser;
}

export async function updateCurrentUser(request: UpdateCurrentUserRequest) {
  return authenticatedApiRequest<CurrentUserResponse>("/users/me", {
    method: "PATCH",
    body: request,
  });
}
