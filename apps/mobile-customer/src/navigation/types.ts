import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
};

export type HomeStackParamList = {
  Home: undefined;
  RestaurantDetail: { restaurantId: string; restaurantName: string };
  Checkout: undefined;
};

export type OrdersStackParamList = {
  Orders: undefined;
  OrderDetail: { orderId: string };
};

export type MainTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined;
  OrdersTab: NavigatorScreenParams<OrdersStackParamList> | undefined;
  ProfileTab: undefined;
};

export type HomeScreenProps = NativeStackScreenProps<HomeStackParamList, 'Home'>;
export type RestaurantDetailScreenProps = NativeStackScreenProps<HomeStackParamList, 'RestaurantDetail'>;
export type CheckoutScreenProps = NativeStackScreenProps<HomeStackParamList, 'Checkout'>;
export type OrdersScreenProps = NativeStackScreenProps<OrdersStackParamList, 'Orders'>;
export type OrderDetailScreenProps = NativeStackScreenProps<OrdersStackParamList, 'OrderDetail'>;
export type ProfileScreenProps = BottomTabScreenProps<MainTabParamList, 'ProfileTab'>;
