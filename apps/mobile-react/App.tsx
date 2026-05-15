import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import * as Sentry from "@sentry/react-native";
import { Pressable, Text, View } from "react-native";
import Toast from "react-native-toast-message";
import { AuthProvider } from "./src/context/AuthContext";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { OfflineBanner } from "./src/components/OfflineBanner";

Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? "",
  enabled: !__DEV__,
  tracesSampleRate: 0.2,
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function FallbackScreen({ error, resetError }: { error: Error; resetError: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#0f0f0f", padding: 24, paddingTop: 80 }}>
      <Text style={{ color: "#E23744", fontSize: 18, fontWeight: "bold", marginBottom: 12 }}>
        Something went wrong
      </Text>
      <Text style={{ color: "#ffffff", fontSize: 13, marginBottom: 16 }}>
        {error.message}
      </Text>
      <Pressable
        onPress={resetError}
        style={{ backgroundColor: "#E23744", borderRadius: 8, paddingVertical: 12, alignItems: "center" }}
      >
        <Text style={{ color: "#fff", fontWeight: "600" }}>Try Again</Text>
      </Pressable>
    </View>
  );
}

export default function App() {
  return (
    <Sentry.ErrorBoundary fallback={({ error, resetError }) => (
      <FallbackScreen error={error as Error} resetError={resetError} />
    )}>
      <AuthProvider>
        <NavigationContainer>
          <RootNavigator />
          <OfflineBanner />
        </NavigationContainer>
      </AuthProvider>
      <Toast />
    </Sentry.ErrorBoundary>
  );
}
