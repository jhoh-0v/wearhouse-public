const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(
  /\/$/,
  "",
);

export interface ApiErrorPayload {
  code: string;
  message: string;
}

export class ApiRequestError extends Error {
  code: string | null;
  status: number;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string | null;
  signal?: AbortSignal;
}

export function buildApiUrl(path: string) {
  return `${API_BASE_URL}${path}`;
}

export function resolveBackendAssetUrl(value: string | null) {
  if (!value) {
    return null;
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  if (!value.startsWith("/")) {
    return value;
  }

  if (!API_BASE_URL) {
    return value;
  }

  return `${new URL(API_BASE_URL, window.location.origin).origin}${value}`;
}

function isJsonResponse(contentType: string | null) {
  return contentType?.includes("application/json") ?? false;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers = new Headers({
    Accept: "application/json",
  });

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (options.accessToken) {
    headers.set("Authorization", `Bearer ${options.accessToken}`);
  }

  const response = await fetch(buildApiUrl(path), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const contentType = response.headers.get("content-type");
  const responseBody = isJsonResponse(contentType)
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
}

export function getApiErrorPayload(value: unknown): ApiErrorPayload | null {
  if (
    value &&
    typeof value === "object" &&
    "error" in value &&
    value.error &&
    typeof value.error === "object" &&
    "code" in value.error &&
    "message" in value.error &&
    typeof value.error.code === "string" &&
    typeof value.error.message === "string"
  ) {
    return value.error as ApiErrorPayload;
  }

  return null;
}

export function isAuthErrorCode(code: string | null) {
  return (
    code === "AUTH_UNAUTHORIZED" ||
    code === "AUTH_TOKEN_INVALID" ||
    code === "AUTH_TOKEN_EXPIRED"
  );
}

export function getErrorMessage(error: unknown) {
  if (error instanceof ApiRequestError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected error occurred.";
}
