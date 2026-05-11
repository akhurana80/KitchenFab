import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { AdminTabParamList } from "./types";
import { AdminDashboardScreen } from "../screens/admin/DashboardScreen";
import { AdminUsersScreen } from "../screens/admin/UsersScreen";
import { AdminOrdersScreen } from "../screens/admin/OrdersScreen";

const Tab = createBottomTabNavigator<AdminTabParamList>();

export function AdminNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: "#E23744" }}>
      <Tab.Screen name="AdminDashboard" component={AdminDashboardScreen} options={{ title: "Dashboard" }} />
      <Tab.Screen name="AdminUsers" component={AdminUsersScreen} options={{ title: "Users" }} />
      <Tab.Screen name="AdminOrders" component={AdminOrdersScreen} options={{ title: "Orders" }} />
    </Tab.Navigator>
  );
}
