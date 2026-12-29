import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User } from '../types';
import { authApi, setTokens, getAccessToken } from './api';

type SessionState = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<any>;
  register: (payload: { username: string; password: string; displayName?: string }) => Promise<any>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const Ctx = createContext<SessionState>(null as any);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  async function refreshMe() {
    try {
      if (!getAccessToken()) { setUser(null); return; }
      const r = await authApi.me();
      setUser(r.user);
    } catch {
      setTokens(null);
      setUser(null);
    }
  }

  useEffect(() => { (async () => { await refreshMe(); setLoading(false); })(); }, []);

  async function login(username: string, password: string) {
    const r = await authApi.login({ username, password, deviceName: navigator.userAgent.includes('Mobile') ? 'Mobil Cihaz' : 'Masaüstü', platform: 'web' });
    setTokens(r.tokens);
    setUser(r.user);
    return r;
  }
  async function register(payload: { username: string; password: string; displayName?: string }) {
    const r = await authApi.register({ ...payload, deviceName: navigator.userAgent.includes('Mobile') ? 'Mobil Cihaz' : 'Masaüstü', platform: 'web' });
    setTokens(r.tokens);
    setUser(r.user);
    return r;
  }
  async function logout() {
    try { await authApi.logout(); } catch {}
    setTokens(null);
    setUser(null);
  }

  return <Ctx.Provider value={{ user, loading, login, register, logout, refreshMe }}>{children}</Ctx.Provider>;
}

export function useSession() { return useContext(Ctx); }
