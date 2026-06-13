import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { Pressable, Text, View } from "react-native";
import * as Notifications from "expo-notifications";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});
import {
  useFonts,
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from "@expo-google-fonts/inter";
import { AuthProvider } from "./src/context/AuthContext";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { OfflineBanner } from "./src/components/OfflineBanner";
import { ToastProvider } from "./src/components/Toast";
import { applyInterFont } from "./src/utils/fontPatch";

// Route every Text/TextInput through Inter (weight → family) before first render.
applyInterFont();

// Sentry is disabled in dev and its promise polyfill causes Metro bundle failures
// in the monorepo setup. Use a no-op stub here; re-enable for production builds.
const Sentry = { captureException: (_e: unknown) => {} };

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
  // Load Inter in the background — never blocks render; text swaps in when ready.
  useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });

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
