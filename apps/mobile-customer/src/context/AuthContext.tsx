import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api } from '../api';

const TOKEN_KEY = 'amberkitchen.customer.token';

type AuthState = {
  token: string;
  userId: string;
  phone: string;
  isLoading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

function decodeJwt(token: string): Record<string, string> {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(atob(payload));
  } catch {
    return {};
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState('');
  const [userId, setUserId] = useState('');
  const [phone, setPhone] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    api.setUnauthorizedHandler(async () => {
      await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
      api.clearToken();
      setToken('');
      setUserId('');
      setPhone('');
    });

    SecureStore.getItemAsync(TOKEN_KEY).then(saved => {
      if (saved) {
        const claims = decodeJwt(saved);
        api.setToken(saved);
        setToken(saved);
        setUserId(claims.sub ?? '');
        setPhone(claims.phone ?? '');
      }
    }).finally(() => setIsLoading(false));
  }, []);

  async function login(t: string) {
    const claims = decodeJwt(t);
    await SecureStore.setItemAsync(TOKEN_KEY, t);
    api.setToken(t);
    setToken(t);
    setUserId(claims.sub ?? '');
    setPhone(claims.phone ?? '');
  }

  async function logout() {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    api.clearToken();
    setToken('');
    setUserId('');
    setPhone('');
  }

  return (
    <AuthContext.Provider value={{ token, userId, phone, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
