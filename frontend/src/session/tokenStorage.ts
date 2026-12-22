const ACCESS_TOKEN_KEY = "wearhouse.access_token";
const REFRESH_TOKEN_KEY = "wearhouse.refresh_token";

export interface StoredSessionTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

function getSessionStorage() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.sessionStorage;
}

export function readSessionTokens(): StoredSessionTokens {
  const storage = getSessionStorage();

  if (!storage) {
    return {
      accessToken: null,
      refreshToken: null,
    };
  }

  return {
    accessToken: storage.getItem(ACCESS_TOKEN_KEY),
    refreshToken: storage.getItem(REFRESH_TOKEN_KEY),
  };
}

export function writeSessionTokens(tokens: StoredSessionTokens) {
  const storage = getSessionStorage();

  if (!storage) {
    return;
  }

  if (tokens.accessToken) {
    storage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  } else {
    storage.removeItem(ACCESS_TOKEN_KEY);
  }

  if (tokens.refreshToken) {
    storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  } else {
    storage.removeItem(REFRESH_TOKEN_KEY);
  }
}

export function clearSessionTokens() {
  writeSessionTokens({
    accessToken: null,
    refreshToken: null,
  });
}
