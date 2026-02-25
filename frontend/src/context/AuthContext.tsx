import { createContext, useContext, useState, useCallback, useEffect } from 'react';

export type User = { id: string; email: string; role: string };

const AUTH_API = '';
const TOKEN_KEY = 'collector_token';

type AuthContextType = {
  token: string | null;
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
  authHeaders: () => Record<string, string>;
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!token);

  const setToken = useCallback((t: string | null) => {
    setTokenState(t);
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${AUTH_API}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          setToken(null);
          return;
        }
        const data = await res.json();
        if (!cancelled) setUser(data);
      } catch {
        if (!cancelled) setToken(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token, setToken]);

  const authHeaders = useCallback((): Record<string, string> => {
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
  }, [token]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch(`${AUTH_API || ''}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      const msg = d?.message ?? (res.status >= 500 ? 'Erreur serveur. Vérifiez que Docker est démarré (docker compose ps).' : 'Connexion impossible');
      throw new Error(Array.isArray(msg) ? msg.join(', ') : msg);
    }
    const { access_token, user: u } = await res.json();
    setToken(access_token);
    setUser(u);
  }, [setToken]);

  const register = useCallback(async (email: string, password: string) => {
    const res = await fetch(`${AUTH_API || ''}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      const msg = d?.message ?? (res.status >= 500 ? 'Erreur serveur. Vérifiez que Docker est démarré (docker compose ps).' : 'Inscription impossible');
      throw new Error(Array.isArray(msg) ? msg.join(', ') : msg);
    }
    const { access_token, user: u } = await res.json();
    setToken(access_token);
    setUser(u);
  }, [setToken]);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, [setToken]);

  return (
    <AuthContext.Provider value={{ token, user, loading, login, register, logout, authHeaders }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
