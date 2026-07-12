import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { BottomTabScreenProps } from "@react-navigation/bottom-tabs";

export type AuthStackParamList = {
  Login: undefined;
};

export type CustomerTabParamList = {
  CustomerHome: undefined;
  CustomerOrders: undefined;
  CustomerTracking: undefined;
  CustomerProfile: undefined;
};

export type DriverTabParamList = {
  DriverOrders: undefined;
  DriverEarnings: undefined;
  DriverOnboarding: undefined;
  DriverProfile: undefined;
};

export type RestaurantTabParamList = {
  RestaurantOrders: undefined;
  RestaurantMenu: undefined;
  RestaurantDrivers: undefined;
  RestaurantFinance: undefined;
  RestaurantProfile: undefined;
};

export type AdminTabParamList = {
  AdminDashboard: undefined;
  AdminUsers: undefined;
  AdminOrders: { initialFilter?: string };
  AdminRestaurants: undefined;
  AdminReports: undefined;
  AdminCharges: undefined;
  AdminProfile: undefined;
};

export type FleetTabParamList = {
  Fleet: undefined;
  FleetProfile: undefined;
};

export type AuthStackScreenProps<T extends keyof AuthStackParamList> =
  NativeStackScreenProps<AuthStackParamList, T>;

export type CustomerTabScreenProps<T extends keyof CustomerTabParamList> =
  BottomTabScreenProps<CustomerTabParamList, T>;

export type DriverTabScreenProps<T extends keyof DriverTabParamList> =
  BottomTabScreenProps<DriverTabParamList, T>;

export type RestaurantTabScreenProps<T extends keyof RestaurantTabParamList> =
  BottomTabScreenProps<RestaurantTabParamList, T>;

export type AdminTabScreenProps<T extends keyof AdminTabParamList> =
  BottomTabScreenProps<AdminTabParamList, T>;
