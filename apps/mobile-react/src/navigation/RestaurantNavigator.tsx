import React, { useEffect, useState } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { RestaurantTabParamList } from "./types";
import { RestaurantOrdersScreen } from "../screens/restaurant/OrdersScreen";
import { RestaurantMenuScreen } from "../screens/restaurant/MenuScreen";
import { RestaurantDriversScreen } from "../screens/restaurant/DriversScreen";
import { RestaurantFinanceScreen } from "../screens/restaurant/FinanceScreen";
import { RestaurantProfileScreen } from "../screens/restaurant/ProfileScreen";
import { api } from "../api";
import { useAuth } from "../context/AuthContext";

const Tab = createBottomTabNavigator<RestaurantTabParamList>();

export function RestaurantNavigator() {
  const { token } = useAuth();
  const [initialTab, setInitialTab] = useState<keyof RestaurantTabParamList | null>(null);

  useEffect(() => {
    api.myRestaurants(token).then(restaurants => {
      const r = restaurants?.[0];
      const onboarded = r && ["submitted", "approved"].includes(r.onboarding_status);
      setInitialTab(onboarded ? "RestaurantOrders" : "RestaurantProfile");
    }).catch(() => {
      setInitialTab("RestaurantProfile");
    });
  }, [token]);

  if (!initialTab) return null;

  return (
    <Tab.Navigator
      initialRouteName={initialTab}
      screenOptions={{ headerShown: false, tabBarActiveTintColor: "#FF3B30", tabBarStyle: { backgroundColor: "#0A0A0A", borderTopColor: "#1E1E1E" }, tabBarInactiveTintColor: "#FFFFFF" }}
    >
      <Tab.Screen name="RestaurantOrders" component={RestaurantOrdersScreen} options={{ title: "Orders" }} />
      <Tab.Screen name="RestaurantMenu" component={RestaurantMenuScreen} options={{ title: "Menu" }} />
      <Tab.Screen name="RestaurantDrivers" component={RestaurantDriversScreen} options={{ title: "Drivers" }} />
      <Tab.Screen name="RestaurantFinance" component={RestaurantFinanceScreen} options={{ title: "Finance" }} />
      <Tab.Screen name="RestaurantProfile" component={RestaurantProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
