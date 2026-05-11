import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DriverTabParamList } from "./types";
import { DriverOrdersScreen } from "../screens/driver/OrdersScreen";
import { DriverEarningsScreen } from "../screens/driver/EarningsScreen";
import { DriverOnboardingScreen } from "../screens/driver/OnboardingScreen";
import { DriverProfileScreen } from "../screens/driver/ProfileScreen";

const Tab = createBottomTabNavigator<DriverTabParamList>();

export function DriverNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: "#E23744" }}>
      <Tab.Screen name="DriverOrders" component={DriverOrdersScreen} options={{ title: "Orders" }} />
      <Tab.Screen name="DriverEarnings" component={DriverEarningsScreen} options={{ title: "Earnings" }} />
      <Tab.Screen name="DriverOnboarding" component={DriverOnboardingScreen} options={{ title: "Onboarding" }} />
      <Tab.Screen name="DriverProfile" component={DriverProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
