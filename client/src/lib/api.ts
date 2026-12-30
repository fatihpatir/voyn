import type { AuthResponse } from '../types';

const API = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:4000/api');

let accessToken: string | null = localStorage.getItem('voyn_access');
let refreshToken: string | null = localStorage.getItem('voyn_refresh');

export function getAccessToken() { return accessToken; }
export function setTokens(tokens: { access: string; refresh: string } | null) {
  accessToken = tokens?.access ?? null;
  refreshToken = tokens?.refresh ?? null;
  if (tokens) {
    localStorage.setItem('voyn_access', tokens.access);
    localStorage.setItem('voyn_refresh', tokens.refresh);
  } else {
    localStorage.removeItem('voyn_access');
    localStorage.removeItem('voyn_refresh');
  }
}

async function refresh(): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (res.status === 401 || res.status === 403) { setTokens(null); return false; }
    if (!res.ok) return false; // server/network issue, keep tokens
    const data = await res.json();
    setTokens({ access: data.access, refresh: data.refresh });
    return true;
  } catch {
    return false; // network error, keep tokens
  }
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(`${API}${path}`, { ...init, headers });
  if (res.status === 401 && retry && refreshToken) {
    const ok = await refresh();
    if (ok) return api<T>(path, init, false);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || 'İstek başarısız.';
    throw new Error(msg);
  }
  return data as T;
}

export const authApi = {
  register: (body: any) => api<AuthResponse>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: any) => api<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => api<{ user: any }>('/auth/me'),
  logout: () => api<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  recover: (body: any) => api<{ ok: boolean; message?: string }>('/auth/recover', { method: 'POST', body: JSON.stringify(body) }),
  regenerateRecovery: (body: any) => api<{ recoveryKey: string }>('/auth/recovery-key/regenerate', { method: 'POST', body: JSON.stringify(body) }),
};

export { API };
