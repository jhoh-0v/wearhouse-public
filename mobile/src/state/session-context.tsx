import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  clearApiResponseCache,
  getAuthenticatedUser,
  login,
  refreshAccessToken,
  setAuthSessionFailureHandler,
  setAccessTokenRefreshHandler,
} from '../services/api';
import type { UserProfile } from '../services/types';

type SessionSnapshot = {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserProfile | null;
};

type StoredSessionSnapshot = Pick<SessionSnapshot, 'accessToken' | 'refreshToken'>;

type SessionContextValue = SessionSnapshot & {
  isHydrating: boolean;
  isAuthenticated: boolean;
  loginWithPassword: (identifier: string, password: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  setSessionUser: (user: UserProfile) => void;
  logout: () => void;
};

const SESSION_STORAGE_KEY = 'wearhouse.mobile.session';
const SESSION_STORAGE_TIMEOUT_MS = 2000;

const SessionContext = createContext<SessionContextValue | null>(null);

function parseStoredSession(raw: string | null): SessionSnapshot | null {
  if (!raw) {
    return null;
  }

  try {
    const storedSession = JSON.parse(raw) as Partial<StoredSessionSnapshot>;
    return {
      accessToken: typeof storedSession.accessToken === 'string' ? storedSession.accessToken : null,
      refreshToken: typeof storedSession.refreshToken === 'string' ? storedSession.refreshToken : null,
      user: null,
    };
  } catch {
    return null;
  }
}

function withSessionStorageTimeout<T>(operation: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timeoutId = setTimeout(() => {
      resolve(fallback);
    }, SESSION_STORAGE_TIMEOUT_MS);

    operation
      .then((value) => {
        clearTimeout(timeoutId);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timeoutId);
        resolve(fallback);
      });
  });
}

async function readStoredSession(): Promise<SessionSnapshot | null> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }

    return parseStoredSession(window.localStorage.getItem(SESSION_STORAGE_KEY));
  }

  const secureStoreAvailable = await withSessionStorageTimeout(
    SecureStore.isAvailableAsync(),
    false,
  );

  if (!secureStoreAvailable) {
    return null;
  }

  const rawSession = await withSessionStorageTimeout(
    SecureStore.getItemAsync(SESSION_STORAGE_KEY),
    null,
  );

  return parseStoredSession(rawSession);
}

async function writeStoredSession(snapshot: SessionSnapshot | null) {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }

    if (!snapshot?.accessToken || !snapshot.refreshToken) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }

    const storedSession: StoredSessionSnapshot = {
      accessToken: snapshot.accessToken,
      refreshToken: snapshot.refreshToken,
    };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(storedSession));
    return;
  }

  const secureStoreAvailable = await withSessionStorageTimeout(
    SecureStore.isAvailableAsync(),
    false,
  );

  if (!secureStoreAvailable) {
    return;
  }

  if (!snapshot?.accessToken || !snapshot.refreshToken) {
    await SecureStore.deleteItemAsync(SESSION_STORAGE_KEY);
    return;
  }

  const storedSession: StoredSessionSnapshot = {
    accessToken: snapshot.accessToken,
    refreshToken: snapshot.refreshToken,
  };
  await SecureStore.setItemAsync(SESSION_STORAGE_KEY, JSON.stringify(storedSession));
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [isHydrating, setIsHydrating] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);

  const clearSession = useCallback(() => {
    clearApiResponseCache();
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const hydrateSession = async () => {
      try {
        const storedSession = await readStoredSession();

        if (cancelled) {
          return;
        }

        if (storedSession) {
          setAccessToken(storedSession.accessToken);
          setRefreshToken(storedSession.refreshToken);
          setUser(storedSession.user);
        }
      } finally {
        if (!cancelled) {
          setIsHydrating(false);
        }

      }
    };

    void hydrateSession();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isHydrating) {
      return;
    }

    void writeStoredSession({
      accessToken,
      refreshToken,
      user,
    });
  }, [accessToken, refreshToken, user, isHydrating]);

  const loginWithPassword = useCallback(async (identifier: string, password: string) => {
    const response = await login(identifier, password);
    const nextAccessToken = response.data.access_token;
    const profileResponse = await getAuthenticatedUser(nextAccessToken);

    setAccessToken(nextAccessToken);
    setRefreshToken(response.data.refresh_token);
    setUser(profileResponse.data);
  }, []);

  const refreshSession = useCallback(async () => {
    if (!refreshToken) {
      return;
    }

    const response = await refreshAccessToken(refreshToken);
    const nextAccessToken = response.data.access_token;
    const profileResponse = await getAuthenticatedUser(nextAccessToken);

    setAccessToken(nextAccessToken);
    setUser(profileResponse.data);
  }, [refreshToken]);

  useEffect(() => {
    setAccessTokenRefreshHandler(async () => {
      if (!refreshToken) {
        return null;
      }

      try {
        const response = await refreshAccessToken(refreshToken);
        setAccessToken(response.data.access_token);
        return response.data.access_token;
      } catch {
        clearSession();
        return null;
      }
    });

    return () => {
      setAccessTokenRefreshHandler(null);
    };
  }, [clearSession, refreshToken]);

  useEffect(() => {
    setAuthSessionFailureHandler(() => {
      clearSession();
    });

    return () => {
      setAuthSessionFailureHandler(null);
    };
  }, [clearSession]);

  useEffect(() => {
    if (isHydrating || !accessToken) {
      return;
    }

    let cancelled = false;

    const syncAuthenticatedUser = async () => {
      try {
        const response = await getAuthenticatedUser(accessToken);

        if (!cancelled) {
          setUser(response.data);
        }
      } catch {
        // Token refresh/logout paths handle auth failures; keep the current snapshot while offline.
      }
    };

    void syncAuthenticatedUser();

    return () => {
      cancelled = true;
    };
  }, [accessToken, isHydrating]);

  const setSessionUser = useCallback((nextUser: UserProfile) => {
    setUser(nextUser);
  }, []);

  const logout = clearSession;

  const value = useMemo<SessionContextValue>(
    () => ({
      accessToken,
      refreshToken,
      user,
      isHydrating,
      isAuthenticated: Boolean(accessToken),
      loginWithPassword,
      refreshSession,
      setSessionUser,
      logout,
    }),
    [accessToken, refreshToken, user, isHydrating, loginWithPassword, refreshSession, setSessionUser, logout]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);

  if (!context) {
    throw new Error('useSession must be used within SessionProvider.');
  }

  return context;
}
