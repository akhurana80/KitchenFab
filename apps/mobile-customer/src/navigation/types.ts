import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Auth: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
};

export type AuthStackParamList = {
  Login: undefined;
};

export type HomeStackParamList = {
  Home: undefined;
  DineIn: undefined;
  RestaurantDetail: {
    restaurantId: string; restaurantName: string; editOrderId?: string;
    /** Preselect an order mode (table QR deep links open Instant Table). */
    initialMode?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
    /** Optional header meta passed from list screens (rating/distance/eta/cuisine).
     *  numeric values may arrive as strings (Postgres numeric serializes as text). */
    restaurantRating?: number | string;
    restaurantDistanceKm?: number | string;
    restaurantEtaMinutes?: number | string;
    restaurantCuisine?: string;
  };
  Checkout: undefined;
  QuickDineInTable: { orderId: string; totalPaise: number; prefillTable?: string };
};

export type TrackExploreStackParamList = {
  TrackExplore: undefined;
  OrderDetail: { orderId: string };
};

export type ProfileStackParamList = {
  ProfileHome: undefined;
  OGMoney: undefined;
};

export type MainTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined;
  WalletTab: undefined;
  TrackExploreTab: NavigatorScreenParams<TrackExploreStackParamList> | undefined;
  ProfileTab: NavigatorScreenParams<ProfileStackParamList> | undefined;
};

export type HomeScreenProps = NativeStackScreenProps<HomeStackParamList, 'Home'>;
export type RestaurantDetailScreenProps = NativeStackScreenProps<HomeStackParamList, 'RestaurantDetail'>;
export type CheckoutScreenProps = NativeStackScreenProps<HomeStackParamList, 'Checkout'>;
export type QuickDineInTableScreenProps = NativeStackScreenProps<HomeStackParamList, 'QuickDineInTable'>;
export type TrackExploreScreenProps = NativeStackScreenProps<TrackExploreStackParamList, 'TrackExplore'>;
export type OrderDetailScreenProps = NativeStackScreenProps<TrackExploreStackParamList, 'OrderDetail'>;
export type ProfileScreenProps = NativeStackScreenProps<ProfileStackParamList, 'ProfileHome'>;
export type OGMoneyScreenProps = NativeStackScreenProps<ProfileStackParamList, 'OGMoney'>;
