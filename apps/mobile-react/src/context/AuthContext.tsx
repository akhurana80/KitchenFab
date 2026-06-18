import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { api } from "../api";
import { Role } from "../types";

const ROLE_OPTIONS: Role[] = ["customer", "driver", "restaurant", "admin", "super_admin", "delivery_admin"];

type AuthContextValue = {
  token: string;
  role: Role;
  isLoading: boolean;
  setRole: (role: Role) => void;
  saveToken: (token: string, refreshToken?: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState("");
  const [role, setRole] = useState<Role>("driver");
  const [isLoading, setIsLoading] = useState(true);

  const saveToken = useCallback(async (nextToken: string, nextRefreshToken?: string) => {
    setToken(nextToken);
    await SecureStore.setItemAsync("amberkitchen.token", nextToken);
    if (nextRefreshToken) {
      await SecureStore.setItemAsync("amberkitchen.refresh_token", nextRefreshToken);
    }
    // Register push token so backend can notify restaurant/driver of new orders.
    // Expo Go (SDK 53+) removed push support, so getExpoPushTokenAsync throws there —
    // skip silently (login already completed above). Real push needs a dev build.
    if (Constants.appOwnership === "expo") {
      console.log("Skipping push token registration in Expo Go (needs a dev build)");
      return;
    }
    try {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("orders", {
          name: "New Orders",
          importance: Notifications.AndroidImportance.MAX,
          sound: "default",
          vibrationPattern: [0, 250, 250, 250],
        }).catch(() => {});
      }
      const { status } = await Notifications.requestPermissionsAsync();
      if (status === "granted") {
        const projectId = Constants.expoConfig?.extra?.eas?.projectId;
        if (!projectId) {
          console.warn("EAS projectId not configured in app.json");
          return;
        }
        const pushToken = await Notifications.getExpoPushTokenAsync({ projectId });
        if (!pushToken?.data) {
          console.warn("Failed to get push token from Expo");
          return;
        }
        await api.registerDeviceToken(nextToken, pushToken.data);
        console.log("✓ Push token registered:", pushToken.data.substring(0, 30) + "...");
      } else {
        console.warn("Notification permissions denied");
      }
    } catch (error) {
      // Non-fatal: never block login on push registration.
      console.warn("Push token registration skipped:", error);
    }
  }, []);

  const silentRefresh = useCallback(async (): Promise<string | null> => {
    const stored = await SecureStore.getItemAsync("amberkitchen.refresh_token");
    if (!stored) return null;
    try {
      const result = await api.refreshSession(stored);
      await Promise.all([
        SecureStore.setItemAsync("amberkitchen.token", result.token),
        SecureStore.setItemAsync("amberkitchen.refresh_token", result.refreshToken),
      ]);
      setToken(result.token);
      return result.token;
    } catch {
      setToken("");
      await Promise.all([
        SecureStore.deleteItemAsync("amberkitchen.token"),
        SecureStore.deleteItemAsync("amberkitchen.refresh_token"),
      ]);
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    setToken("");
    setRole("driver");
    await Promise.all([
      SecureStore.deleteItemAsync("amberkitchen.token"),
      SecureStore.deleteItemAsync("amberkitchen.refresh_token"),
    ]);
  }, []);

  useEffect(() => {
    api.setOnRefresh(silentRefresh);
  }, [silentRefresh]);

  useEffect(() => {
    SecureStore.getItemAsync("amberkitchen.token")
      .then(saved => {
        if (!saved) return;
        try {
          const payload = JSON.parse(atob(saved.split(".")[1]));
          if (payload?.role && ROLE_OPTIONS.includes(payload.role)) {
            setRole(payload.role as Role);
          }
        } catch {
          // malformed token — role stays at default
        }
        setToken(saved);
      })
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <AuthContext.Provider value={{ token, role, isLoading, setRole, saveToken, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
