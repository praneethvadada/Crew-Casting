import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, post, refreshSession, tokenStore } from './api';

export interface User {
  id: string; email: string; firstName: string; lastName: string;
  role: 'talent' | 'casting' | 'admin' | 'super_admin'; status: string; emailVerified: boolean;
}

/** Whether the sign-up verification code went out (the account is created either way). */
export type VerificationEmail = { sent: true } | { sent: false; message: string; reason: string };

interface AuthState {
  user: User | null;
  ready: boolean;
  login(email: string, password: string): Promise<User>;
  signup(input: { email: string; password: string; firstName: string; lastName: string; consents: { documentType: string; documentVersion: string }[] }): Promise<{ user: User; verificationEmail: VerificationEmail }>;
  logout(): Promise<void>;
  reload(): Promise<void>;
  setSession(token: string, user: User): void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    try { setUser((await api<{ user: User }>('/auth/me')).user); } catch { setUser(null); }
  }, []);

  useEffect(() => {
    (async () => {
      if (await refreshSession()) await reload();
      setReady(true);
    })();
    // Proactively refresh shortly before the 15-minute access token expires.
    const t = setInterval(() => { if (tokenStore.get()) refreshSession(); }, 12 * 60 * 1000);
    return () => clearInterval(t);
  }, [reload]);

  const value = useMemo<AuthState>(() => ({
    user,
    ready,
    async login(email, password) {
      const d = await post<{ accessToken: string; user: User }>('/auth/login', { email, password });
      tokenStore.set(d.accessToken);
      setUser(d.user);
      return d.user;
    },
    async signup(input) {
      const d = await post<{ accessToken: string; user: User; verificationEmail?: VerificationEmail }>('/auth/signup', input);
      tokenStore.set(d.accessToken);
      setUser(d.user);
      return { user: d.user, verificationEmail: d.verificationEmail ?? { sent: true } };
    },
    async logout() {
      await post('/auth/logout').catch(() => undefined);
      tokenStore.set(null);
      setUser(null);
    },
    reload,
    setSession(token, u) { tokenStore.set(token); setUser(u); },
  }), [user, ready, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

export const isStaff = (u?: User | null) => !!u && ['admin', 'super_admin', 'casting'].includes(u.role);
export const isAdminUser = (u?: User | null) => !!u && ['admin', 'super_admin'].includes(u.role);
