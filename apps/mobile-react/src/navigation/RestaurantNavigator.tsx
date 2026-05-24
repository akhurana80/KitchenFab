import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { RestaurantTabParamList } from "./types";
import { RestaurantOrdersScreen } from "../screens/restaurant/OrdersScreen";
import { RestaurantMenuScreen } from "../screens/restaurant/MenuScreen";
import { RestaurantProfileScreen } from "../screens/restaurant/ProfileScreen";

const Tab = createBottomTabNavigator<RestaurantTabParamList>();

export function RestaurantNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: "#FF3B30", tabBarStyle: { backgroundColor: "#0A0A0A", borderTopColor: "#1E1E1E" }, tabBarInactiveTintColor: "#48484A" }}>
      <Tab.Screen name="RestaurantOrders" component={RestaurantOrdersScreen} options={{ title: "Orders" }} />
      <Tab.Screen name="RestaurantMenu" component={RestaurantMenuScreen} options={{ title: "Menu" }} />
      <Tab.Screen name="RestaurantProfile" component={RestaurantProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
