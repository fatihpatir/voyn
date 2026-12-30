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

const USER_CACHE_KEY = 'voyn_user_cache';

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const cached = (() => { try { return JSON.parse(localStorage.getItem(USER_CACHE_KEY) || 'null'); } catch { return null; } })();
  const [user, setUser] = useState<User | null>(cached);
  const [loading, setLoading] = useState(true);

  function setUserAndCache(u: User | null) {
    setUser(u);
    if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_CACHE_KEY);
  }

  async function refreshMe() {
    try {
      if (!getAccessToken()) { setUserAndCache(null); return; }
      const r = await authApi.me();
      setUserAndCache(r.user);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('oturum') || msg.includes('401') || msg.includes('403') || msg.toLowerCase().includes('geçersiz')) {
        setTokens(null);
        setUserAndCache(null);
      }
      // network/server error: keep cached user + tokens
    }
  }

  useEffect(() => { (async () => { await refreshMe(); setLoading(false); })(); }, []);

  async function login(username: string, password: string) {
    const r = await authApi.login({ username, password, deviceName: navigator.userAgent.includes('Mobile') ? 'Mobil Cihaz' : 'Masaüstü', platform: 'web' });
    setTokens(r.tokens);
    setUserAndCache(r.user);
    return r;
  }
  async function register(payload: { username: string; password: string; displayName?: string }) {
    const r = await authApi.register({ ...payload, deviceName: navigator.userAgent.includes('Mobile') ? 'Mobil Cihaz' : 'Masaüstü', platform: 'web' });
    setTokens(r.tokens);
    setUserAndCache(r.user);
    return r;
  }
  async function logout() {
    try { await authApi.logout(); } catch {}
    setTokens(null);
    setUserAndCache(null);
  }

  return <Ctx.Provider value={{ user, loading, login, register, logout, refreshMe }}>{children}</Ctx.Provider>;
}

export function useSession() { return useContext(Ctx); }
