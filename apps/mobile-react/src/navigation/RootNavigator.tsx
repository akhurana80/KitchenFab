import React from "react";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { AuthNavigator } from "./AuthNavigator";
import { DriverNavigator } from "./DriverNavigator";
import { RestaurantNavigator } from "./RestaurantNavigator";
import { AdminNavigator } from "./AdminNavigator";
import { FleetNavigator } from "./FleetNavigator";

export function RootNavigator() {
  const { token, role, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#0f0f0f" }}>
        <ActivityIndicator color="#E23744" size="large" />
      </View>
    );
  }

  if (!token) return <AuthNavigator />;

  switch (role) {
    case "driver":
      return <DriverNavigator />;
    case "restaurant":
      return <RestaurantNavigator />;
    case "delivery_admin":
      return <FleetNavigator />;
    case "admin":
    case "super_admin":
      return <AdminNavigator />;
    default:
      return <AuthNavigator />;
  }
}
