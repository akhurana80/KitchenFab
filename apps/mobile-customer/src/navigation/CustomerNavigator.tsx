import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Animated, Pressable, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import type { HomeStackParamList, MainTabParamList, TrackExploreStackParamList } from './types';

import HomeScreen from '../screens/customer/HomeScreen';
import DineInScreen from '../screens/customer/DineInScreen';
import RestaurantDetailScreen from '../screens/customer/RestaurantDetailScreen';
import CheckoutScreen from '../screens/customer/CheckoutScreen';
import QuickDineInTableScreen from '../screens/customer/QuickDineInTableScreen';
import RewardsScreen from '../screens/customer/RewardsScreen';
import TrackExploreScreen from '../screens/customer/TrackExploreScreen';
import OrderDetailScreen from '../screens/customer/OrderDetailScreen';
import ProfileScreen from '../screens/customer/ProfileScreen';
import WalletScreen from '../screens/customer/WalletScreen';
import { useCart } from '../context/CartContext';
import { useActiveOrder } from '../hooks/useActiveOrder';
import type { ProfileStackParamList } from './types';

const HomeStack = createNativeStackNavigator<HomeStackParamList>();
const TrackExploreStack = createNativeStackNavigator<TrackExploreStackParamList>();
const ProfileStack = createNativeStackNavigator<ProfileStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const stackScreenOptions = {
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.text,
  headerTitleStyle: { fontWeight: '700' as const, color: colors.text },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.bg },
};

function HomeStackNavigator() {
  return (
    <HomeStack.Navigator screenOptions={stackScreenOptions}>
      <HomeStack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <HomeStack.Screen name="DineIn" component={DineInScreen} options={{ headerShown: false }} />
      {/* No header title — the restaurant name + address are shown in the screen body. */}
      <HomeStack.Screen name="RestaurantDetail" component={RestaurantDetailScreen}
        options={{ title: '' }} />
      <HomeStack.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
      <HomeStack.Screen name="QuickDineInTable" component={QuickDineInTableScreen} options={{ title: 'Set Table', headerShown: false }} />
    </HomeStack.Navigator>
  );
}

function TrackExploreStackNavigator() {
  return (
    <TrackExploreStack.Navigator screenOptions={stackScreenOptions}>
      <TrackExploreStack.Screen name="TrackExplore" component={TrackExploreScreen} options={{ headerShown: false }} />
      <TrackExploreStack.Screen
        name="OrderDetail"
        component={OrderDetailScreen}
        options={({ navigation }) => ({
          title: 'Order Details',
          headerLeft: () => (
            <Pressable
              onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('TrackExplore')}
              hitSlop={12}
              style={{ paddingRight: 8 }}
            >
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
          ),
        })}
      />
    </TrackExploreStack.Navigator>
  );
}

function ProfileStackNavigator() {
  return (
    <ProfileStack.Navigator screenOptions={stackScreenOptions}>
      <ProfileStack.Screen name="ProfileHome" component={ProfileScreen} options={{ headerShown: false }} />
      <ProfileStack.Screen
        name="OGMoney"
        component={WalletScreen}
        options={({ navigation }) => ({
          title: 'OG Money',
          headerLeft: () => (
            <Pressable
              onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ProfileHome')}
              hitSlop={12}
              style={{ paddingRight: 8 }}
            >
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
          ),
        })}
      />
    </ProfileStack.Navigator>
  );
}

function CartBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <View style={{
      position: 'absolute', top: -4, right: -8,
      backgroundColor: colors.primary, borderRadius: 10,
      minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
    }}>
      <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

function LiveDot() {
  const scaleAnim = React.useRef(new Animated.Value(1)).current;
  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scaleAnim, { toValue: 1.8, duration: 800, useNativeDriver: true }),
        Animated.timing(scaleAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scaleAnim]);

  return (
    <View style={{ position: 'absolute', top: -2, right: -6, width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{
        position: 'absolute', width: 10, height: 10, borderRadius: 5,
        backgroundColor: 'rgba(245,158,11,0.4)', transform: [{ scale: scaleAnim }],
      }} />
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary }} />
    </View>
  );
}

export function CustomerNavigator() {
  const { totalItems } = useCart();
  const { hasActiveOrder } = useActiveOrder();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const, marginTop: 1 },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeStackNavigator}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            e.preventDefault();
            (navigation as any).navigate('HomeTab', { screen: 'Home' });
          },
        })}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size, focused }) => (
            <View>
              <Ionicons name={focused ? 'restaurant' : 'restaurant-outline'} size={size} color={color} />
              <CartBadge count={totalItems} />
            </View>
          ),
        }}
      />

      <Tab.Screen
        name="WalletTab"
        component={RewardsScreen}
        options={{
          tabBarLabel: 'Rewards',
          tabBarActiveTintColor: colors.primary,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'ribbon' : 'ribbon-outline'} size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="TrackExploreTab"
        component={TrackExploreStackNavigator}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            e.preventDefault();
            (navigation as any).navigate('TrackExploreTab', { screen: 'TrackExplore' });
          },
        })}
        options={{
          tabBarLabel: hasActiveOrder ? 'Track' : 'Explore',
          tabBarActiveTintColor: hasActiveOrder ? colors.primary : colors.info,
          tabBarIcon: ({ color, size, focused }) => (
            <View>
              <Ionicons
                name={hasActiveOrder
                  ? (focused ? 'navigate' : 'navigate-outline')
                  : (focused ? 'compass' : 'compass-outline')}
                size={size}
                color={hasActiveOrder ? (focused ? colors.primary : colors.textMuted) : color}
              />
              {hasActiveOrder && <LiveDot />}
            </View>
          ),
        }}
      />

      <Tab.Screen
        name="ProfileTab"
        component={ProfileStackNavigator}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
