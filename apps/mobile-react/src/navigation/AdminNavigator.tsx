import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { AdminTabParamList } from "./types";
import { AdminDashboardScreen } from "../screens/admin/DashboardScreen";
import { AdminUsersScreen } from "../screens/admin/UsersScreen";
import { AdminOrdersScreen } from "../screens/admin/OrdersScreen";
import { AdminRestaurantsScreen } from "../screens/admin/RestaurantsScreen";
import { AdminFinancialsScreen } from "../screens/admin/FinancialsScreen";
import { AdminProfileScreen } from "../screens/admin/ProfileScreen";

const Tab = createBottomTabNavigator<AdminTabParamList>();

export function AdminNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: "#FF3B30", tabBarStyle: { backgroundColor: "#0A0A0A", borderTopColor: "#1E1E1E" }, tabBarInactiveTintColor: "#FFFFFF" }}>
      <Tab.Screen name="AdminDashboard" component={AdminDashboardScreen} options={{ title: "Dashboard" }} />
      <Tab.Screen name="AdminUsers" component={AdminUsersScreen} options={{ title: "Users" }} />
      <Tab.Screen name="AdminOrders" component={AdminOrdersScreen} options={{ title: "Orders" }} />
      <Tab.Screen name="AdminRestaurants" component={AdminRestaurantsScreen} options={{ title: "Restaurants" }} />
      <Tab.Screen name="AdminFinancials" component={AdminFinancialsScreen} options={{ title: "Financials" }} />
      <Tab.Screen name="AdminProfile" component={AdminProfileScreen} options={{ title: "Profile" }} />
    </Tab.Navigator>
  );
}
