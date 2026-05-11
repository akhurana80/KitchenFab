import React from "react";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { AuthNavigator } from "./AuthNavigator";
import { CustomerNavigator } from "./CustomerNavigator";
import { DriverNavigator } from "./DriverNavigator";
import { RestaurantNavigator } from "./RestaurantNavigator";
import { AdminNavigator } from "./AdminNavigator";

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
    case "customer":
      return <CustomerNavigator />;
    case "driver":
      return <DriverNavigator />;
    case "restaurant":
      return <RestaurantNavigator />;
    case "admin":
    case "super_admin":
    case "delivery_admin":
      return <AdminNavigator />;
    default:
      return <AuthNavigator />;
  }
}
