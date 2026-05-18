import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import * as Sentry from "@sentry/react-native";
import { Pressable, Text, View } from "react-native";
import { AuthProvider } from "./src/context/AuthContext";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { OfflineBanner } from "./src/components/OfflineBanner";
import { ToastProvider } from "./src/components/Toast";

try {
  Sentry.init({
    dsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? "",
    enabled: !__DEV__,
    tracesSampleRate: 0.2,
  });
} catch {
  // Sentry init is best-effort; version mismatches should not crash the app
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type EBState = { error: Error | null };

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, EBState> {
  state: EBState = { error: null };

  static getDerivedStateFromError(error: Error): EBState {
    return { error };
  }

  componentDidCatch(error: Error) {
    try { Sentry.captureException(error); } catch {}
  }

  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: "#0f0f0f", padding: 24, paddingTop: 80 }}>
          <Text style={{ color: "#E23744", fontSize: 18, fontWeight: "bold", marginBottom: 12 }}>
            Something went wrong
          </Text>
          <Text style={{ color: "#fff", fontSize: 13, marginBottom: 20 }}>
            {this.state.error.message}
          </Text>
          <Pressable
            onPress={() => this.setState({ error: null })}
            style={{ backgroundColor: "#E23744", borderRadius: 8, paddingVertical: 12, alignItems: "center" }}
          >
            <Text style={{ color: "#fff", fontWeight: "600" }}>Try Again</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <NavigationContainer>
            <RootNavigator />
            <OfflineBanner />
          </NavigationContainer>
        </AuthProvider>
      </ToastProvider>
    </AppErrorBoundary>
  );
}
