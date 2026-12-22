import { refreshAccessToken } from "./auth";
import {
  ApiRequestError,
  ApiRequestOptions,
  apiRequest,
  buildApiUrl,
  getApiErrorPayload,
  isAuthErrorCode,
} from "./http";
import {
  clearSessionTokens,
  readSessionTokens,
  writeSessionTokens,
} from "../session/tokenStorage";

type AuthenticatedApiRequestOptions = Omit<ApiRequestOptions, "accessToken">;

interface AuthenticatedFormDataRequestOptions {
  method?: "POST" | "PATCH";
  formData: FormData;
  signal?: AbortSignal;
}

export async function authenticatedApiRequest<T>(
  path: string,
  options: AuthenticatedApiRequestOptions = {},
): Promise<T> {
  return withAccessToken((accessToken) =>
    apiRequest<T>(path, {
      ...options,
      accessToken,
    }),
  );
}

export async function authenticatedFormDataRequest<T>(
  path: string,
  options: AuthenticatedFormDataRequestOptions,
): Promise<T> {
  return withAccessToken(async (accessToken) => {
    const response = await fetch(buildApiUrl(path), {
      method: options.method ?? "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: options.formData,
      signal: options.signal,
    });

    const contentType = response.headers.get("content-type");
    const responseBody = contentType?.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const apiError = getApiErrorPayload(responseBody);

      throw new ApiRequestError(
        apiError?.message ?? `Request failed with status ${response.status}.`,
        response.status,
        apiError?.code ?? null,
      );
    }

    return responseBody as T;
  });
}

async function withAccessToken<T>(
  runRequest: (accessToken: string) => Promise<T>,
): Promise<T> {
  const { accessToken, refreshToken } = readSessionTokens();
  let nextAccessToken = accessToken;

  if (!nextAccessToken) {
    nextAccessToken = await refreshStoredAccessToken(refreshToken);
  }

  try {
    return await runRequest(nextAccessToken);
  } catch (error) {
    if (
      refreshToken &&
      error instanceof ApiRequestError &&
      isAuthErrorCode(error.code)
    ) {
      const refreshedAccessToken = await refreshStoredAccessToken(refreshToken);

      return runRequest(refreshedAccessToken);
    }

    throw error;
  }
}

async function refreshStoredAccessToken(refreshToken: string | null) {
  if (!refreshToken) {
    clearSessionTokens();
    throw new Error("No active session is available.");
  }

  try {
    const response = await refreshAccessToken(refreshToken);

    writeSessionTokens({
      accessToken: response.data.access_token,
      refreshToken,
    });

    return response.data.access_token;
  } catch (error) {
    clearSessionTokens();
    throw error;
  }
}
