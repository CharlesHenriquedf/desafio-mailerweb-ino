import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { getCurrentUser, login, type AuthSession, type AuthUser } from "../features/auth/api";
import { setUnauthorizedHandler } from "../shared/lib/http/api-client";

type AuthContextValue = {
  isReady: boolean;
  token: string | null;
  user: AuthUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
};

const STORAGE_KEY = "mailerweb-booking-auth-session";
const AuthContext = createContext<AuthContextValue | null>(null);

// sessao salva
function readStoredSession(): AuthSession | null {
  const rawValue = window.localStorage.getItem(STORAGE_KEY);

  if (!rawValue) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue) as AuthSession;
    if (!parsed.accessToken || !parsed.user) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session: AuthSession) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

function clearStoredSession() {
  window.localStorage.removeItem(STORAGE_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => readStoredSession()?.accessToken ?? null);
  const [user, setUser] = useState<AuthUser | null>(() => readStoredSession()?.user ?? null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    function handleUnauthorized() {
      clearStoredSession();
      setToken(null);
      setUser(null);
    }

    setUnauthorizedHandler(handleUnauthorized);

    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  // bootstrap da sessao
  useEffect(() => {
    let cancelled = false;
    const storedSession = readStoredSession();

    async function bootstrap() {
      if (!storedSession?.accessToken) {
        if (!cancelled) {
          setIsReady(true);
        }
        return;
      }

      try {
        const currentUser = await getCurrentUser(storedSession.accessToken);
        if (!cancelled) {
          const nextSession = {
            accessToken: storedSession.accessToken,
            user: currentUser,
          };

          setToken(nextSession.accessToken);
          setUser(nextSession.user);
          writeStoredSession(nextSession);
        }
      } catch {
        if (!cancelled) {
          clearStoredSession();
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setIsReady(true);
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  // acoes de auth
  const value = useMemo<AuthContextValue>(
    () => ({
      isReady,
      token,
      user,
      async signIn(email: string, password: string) {
        const session = await login(email, password);
        writeStoredSession(session);
        setToken(session.accessToken);
        setUser(session.user);
      },
      signOut() {
        clearStoredSession();
        setToken(null);
        setUser(null);
      },
    }),
    [isReady, token, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
