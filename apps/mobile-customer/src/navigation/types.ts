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
  DineIn: undefined;
  RestaurantDetail: { restaurantId: string; restaurantName: string; editOrderId?: string };
  Checkout: undefined;
  QuickDineInTable: { orderId: string; totalPaise: number };
};

export type TrackExploreStackParamList = {
  TrackExplore: undefined;
  OrderDetail: { orderId: string };
};

export type MainTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined;
  WalletTab: undefined;
  TrackExploreTab: NavigatorScreenParams<TrackExploreStackParamList> | undefined;
  ProfileTab: undefined;
};

export type HomeScreenProps = NativeStackScreenProps<HomeStackParamList, 'Home'>;
export type RestaurantDetailScreenProps = NativeStackScreenProps<HomeStackParamList, 'RestaurantDetail'>;
export type CheckoutScreenProps = NativeStackScreenProps<HomeStackParamList, 'Checkout'>;
export type QuickDineInTableScreenProps = NativeStackScreenProps<HomeStackParamList, 'QuickDineInTable'>;
export type TrackExploreScreenProps = NativeStackScreenProps<TrackExploreStackParamList, 'TrackExplore'>;
export type OrderDetailScreenProps = NativeStackScreenProps<TrackExploreStackParamList, 'OrderDetail'>;
export type ProfileScreenProps = BottomTabScreenProps<MainTabParamList, 'ProfileTab'>;
