import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api, UserProfile } from '../api';

const TOKEN_KEY = 'amberkitchen.customer.token';

type AuthState = {
  token: string;
  userId: string;
  phone: string;
  profile: UserProfile | null;
  isLoading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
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
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const p = await api.getProfile();
      setProfile(p);
    } catch { /* silently ignore */ }
  }, []);

  async function registerPushToken() {
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('orders', {
          name: 'Orders',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          vibrationPattern: [0, 250, 250, 250],
        }).catch(() => {});
      }
      const { status } = await Notifications.requestPermissionsAsync();
      if (status === 'granted') {
        const projectId = Constants.expoConfig?.extra?.eas?.projectId;
        if (!projectId) {
          console.warn('EAS projectId not configured in app.json');
          return;
        }
        const pushToken = await Notifications.getExpoPushTokenAsync({ projectId });
        if (!pushToken?.data) {
          console.warn('Failed to get push token from Expo');
          return;
        }
        await api.registerPushToken(pushToken.data);
        console.log('✓ Push token registered:', pushToken.data.substring(0, 30) + '...');
      } else {
        console.warn('Notification permissions denied');
      }
    } catch (error) {
      console.error('Push token registration error:', error);
    }
  }

  useEffect(() => {
    api.setUnauthorizedHandler(async () => {
      await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
      api.clearToken();
      setToken('');
      setUserId('');
      setPhone('');
      setProfile(null);
    });

    SecureStore.getItemAsync(TOKEN_KEY).then(async saved => {
      if (saved) {
        const claims = decodeJwt(saved);
        api.setToken(saved);
        setToken(saved);
        setUserId(claims.sub ?? '');
        setPhone(claims.phone ?? '');
        try { setProfile(await api.getProfile()); } catch { /* ignore */ }
        registerPushToken();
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
    try { setProfile(await api.getProfile()); } catch { /* ignore */ }
    await registerPushToken();
  }

  async function logout() {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    api.clearToken();
    setToken('');
    setUserId('');
    setPhone('');
    setProfile(null);
  }

  return (
    <AuthContext.Provider value={{ token, userId, phone, profile, isLoading, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
