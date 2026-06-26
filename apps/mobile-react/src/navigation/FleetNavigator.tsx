import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { FleetTabParamList } from "./types";
import { FleetScreen } from "../screens/delivery-admin/FleetScreen";
import { AdminProfileScreen } from "../screens/admin/ProfileScreen";

const Tab = createBottomTabNavigator<FleetTabParamList>();

export function FleetNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: "#32D74B", tabBarStyle: { backgroundColor: "#0A0A0A", borderTopColor: "#1E1E1E" }, tabBarInactiveTintColor: "#FFFFFF" }}>
      <Tab.Screen name="Fleet" component={FleetScreen} options={{ title: "Fleet" }} />
      <Tab.Screen name="FleetProfile" component={AdminProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
