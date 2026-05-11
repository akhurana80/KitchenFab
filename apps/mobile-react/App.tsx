import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import { Text, View } from "react-native";
import { AuthProvider } from "./src/context/AuthContext";
import { RootNavigator } from "./src/navigation/RootNavigator";

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: "#0f0f0f", padding: 24, paddingTop: 80 }}>
          <Text style={{ color: "#E23744", fontSize: 18, fontWeight: "bold", marginBottom: 12 }}>
            Runtime Error
          </Text>
          <Text style={{ color: "#ffffff", fontSize: 13, marginBottom: 8 }}>
            {this.state.error.message}
          </Text>
          <Text style={{ color: "#888888", fontSize: 11 }}>
            {this.state.error.stack?.split("\n").slice(0, 8).join("\n")}
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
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

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
      </AuthProvider>
    </ErrorBoundary>
  );
}
