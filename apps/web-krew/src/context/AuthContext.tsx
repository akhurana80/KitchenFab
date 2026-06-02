import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../api';
import type { Role } from '../types';

function parseRole(token: string): Role {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return (payload.role as Role) ?? 'restaurant';
  } catch { return 'restaurant'; }
}

type AuthCtx = {
  token: string | null;
  role: Role;
  isLoading: boolean;
  login: (token: string, refreshToken?: string) => void;
  logout: () => void;
};

const Ctx = createContext<AuthCtx>({} as AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token,     setToken]     = useState<string | null>(null);
  const [role,      setRole]      = useState<Role>('restaurant');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const t = localStorage.getItem('krew.token');
    const rt = localStorage.getItem('krew.refresh');
    if (t) { setToken(t); setRole(parseRole(t)); }
    setIsLoading(false);

    api.setOnRefresh(async () => {
      if (!rt) return null;
      try {
        const res = await api.refreshSession(rt);
        localStorage.setItem('krew.token', res.token);
        localStorage.setItem('krew.refresh', res.refreshToken);
        setToken(res.token);
        setRole(parseRole(res.token));
        return res.token;
      } catch {
        localStorage.removeItem('krew.token');
        localStorage.removeItem('krew.refresh');
        setToken(null);
        return null;
      }
    });
  }, []);

  const login = useCallback((t: string, rt?: string) => {
    localStorage.setItem('krew.token', t);
    if (rt) localStorage.setItem('krew.refresh', rt);
    setToken(t);
    setRole(parseRole(t));
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('krew.token');
    localStorage.removeItem('krew.refresh');
    setToken(null);
    setRole('restaurant');
  }, []);

  return <Ctx.Provider value={{ token, role, isLoading, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
