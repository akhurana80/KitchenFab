import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { CustomerTabParamList } from "./types";
import { CustomerHomeScreen } from "../screens/customer/HomeScreen";
import { CustomerOrdersScreen } from "../screens/customer/OrdersScreen";
import { CustomerTrackingScreen } from "../screens/customer/TrackingScreen";
import { CustomerProfileScreen } from "../screens/customer/ProfileScreen";

const Tab = createBottomTabNavigator<CustomerTabParamList>();

export function CustomerNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: "#E23744" }}>
      <Tab.Screen name="CustomerHome" component={CustomerHomeScreen} options={{ title: "Home" }} />
      <Tab.Screen name="CustomerOrders" component={CustomerOrdersScreen} options={{ title: "Orders" }} />
      <Tab.Screen name="CustomerTracking" component={CustomerTrackingScreen} options={{ title: "Track" }} />
      <Tab.Screen name="CustomerProfile" component={CustomerProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
