import React, { useEffect, useState } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DriverTabParamList } from "./types";
import { DriverOrdersScreen } from "../screens/driver/OrdersScreen";
import { DriverEarningsScreen } from "../screens/driver/EarningsScreen";
import { DriverOnboardingScreen } from "../screens/driver/OnboardingScreen";
import { DriverProfileScreen } from "../screens/driver/ProfileScreen";
import { api } from "../api";
import { useAuth } from "../context/AuthContext";

const Tab = createBottomTabNavigator<DriverTabParamList>();

export function DriverNavigator() {
  const { token } = useAuth();
  const [initialTab, setInitialTab] = useState<keyof DriverTabParamList | null>(null);

  useEffect(() => {
    api.myDriverOnboarding(token).then((app: { approval_status: string } | null) => {
      const approved = app?.approval_status === "approved";
      setInitialTab(approved ? "DriverOrders" : "DriverOnboarding");
    }).catch(() => {
      setInitialTab("DriverOnboarding");
    });
  }, [token]);

  if (!initialTab) return null;

  return (
    <Tab.Navigator
      initialRouteName={initialTab}
      screenOptions={{ headerShown: false, tabBarActiveTintColor: "#FF3B30", tabBarStyle: { backgroundColor: "#0A0A0A", borderTopColor: "#1E1E1E" }, tabBarInactiveTintColor: "#FFFFFF" }}
    >
      <Tab.Screen name="DriverOrders" component={DriverOrdersScreen} options={{ title: "Orders" }} />
      <Tab.Screen name="DriverEarnings" component={DriverEarningsScreen} options={{ title: "Earnings" }} />
      <Tab.Screen name="DriverOnboarding" component={DriverOnboardingScreen} options={{ title: "Onboarding" }} />
      <Tab.Screen name="DriverProfile" component={DriverProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
