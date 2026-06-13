import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export const colors = {
  bg: '#0f0f0f',
  surface: '#1a1a1a',
  card: '#1e1e1e',
  border: '#2a2a2a',
  primary: '#F59E0B',
  primaryDark: '#D97706',
  primaryFaded: 'rgba(245,158,11,0.12)',
  text: '#ffffff',
  textSub: '#9ca3af',
  textMuted: '#6b7280',
  success: '#22c55e',
  successFaded: 'rgba(34,197,94,0.12)',
  error: '#ef4444',
  errorFaded: 'rgba(239,68,68,0.12)',
  warning: '#f59e0b',
  info: '#3b82f6',
  infoFaded: 'rgba(59,130,246,0.12)',

  // --- Semantic surface / structure tokens ---
  surfaceElevated: '#222222',
  surfaceSunken: '#141414',
  borderStrong: '#3a3a3a',
  borderFaint: '#232323',
  overlay: 'rgba(0,0,0,0.6)',

  // --- Text-on-color tokens ---
  onPrimary: '#000000',
  onDark: '#ffffff',

  // --- Brand gold gradient accent pair ---
  goldStart: '#FBBF24',
  goldEnd: '#D97706',
  goldSoft: '#FCD34D',
  goldDeep: '#92400E',
  goldTint: 'rgba(245,158,11,0.08)',

  // --- Accent palette (replaces scattered hard-coded hexes) ---
  accentIndigo: '#6366F1',
  accentIndigoFaded: 'rgba(99,102,241,0.14)',
  accentPurple: '#a855f7',
  accentPurpleFaded: 'rgba(168,85,247,0.14)',
  accentPink: '#ec4899',
  accentPinkFaded: 'rgba(236,72,153,0.14)',
  accentPinkDeep: '#DB2777',
  accentTeal: '#0891b2',
  accentTealFaded: 'rgba(8,145,178,0.14)',
  accentRose: '#E23744',
  accentEmerald: '#059669',
  accentEmeraldBright: '#10B981',
  accentViolet: '#7C3AED',
  accentBlue: '#1D4ED8',
  accentBlueBright: '#0A84FF',
  accentBlueBrightFaded: 'rgba(10,132,255,0.27)',
  accentMagenta: '#c026d3',
  accentRed: '#dc2626',
  accentGreen: '#16a34a',
  accentAmberDeep: '#b45309',
  infoBright: '#60a5fa',
  star: '#FBBF24',

  // --- Card network brand colors ---
  brandVisa: '#1a1f71',
  brandMastercard: '#eb001b',
  brandRupay: '#097939',
  brandAmex: '#006FCF',

  // --- Loyalty tier colors ---
  tierBronze: '#CD7F32',
  tierBronzeFaded: 'rgba(205,127,50,0.18)',
  tierSilver: '#A8A9AD',
  tierSilverFaded: 'rgba(168,169,173,0.18)',
  tierGold: '#FFD700',
  tierGoldFaded: 'rgba(255,215,0,0.18)',
  tierPlatinum: '#67e8f9',
  tierPlatinumFaded: 'rgba(103,232,249,0.18)',
};

/**
 * Mode identity tokens — ONE unified product across all eating modes.
 * Same icon + color per mode everywhere an order type renders.
 */
export type OrderMode = 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';

export const modeMeta: Record<OrderMode, {
  label: string;
  color: string;
  faded: string;
  icon: IoniconName;
}> = {
  delivery: {
    label: 'Delivery',
    color: colors.primary,
    faded: colors.primaryFaded,
    icon: 'bicycle',
  },
  pickup: {
    label: 'Pickup',
    color: colors.success,
    faded: colors.successFaded,
    icon: 'bag-handle',
  },
  dine_in: {
    label: 'Dine-in',
    color: colors.accentIndigo,
    faded: colors.accentIndigoFaded,
    icon: 'restaurant',
  },
  quick_dine_in: {
    label: 'Quick Dine-in',
    color: colors.primaryDark,
    faded: colors.goldTint,
    icon: 'flash',
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
};

export const typography = {
  xs: { fontSize: 11, lineHeight: 16 },
  sm: { fontSize: 13, lineHeight: 18 },
  base: { fontSize: 15, lineHeight: 22 },
  lg: { fontSize: 17, lineHeight: 24 },
  xl: { fontSize: 20, lineHeight: 28 },
  xxl: { fontSize: 24, lineHeight: 32 },
  xxxl: { fontSize: 28, lineHeight: 36 },
};

/**
 * Semantic font-weight scale. RN expects string literals for fontWeight,
 * so each value is typed as its literal.
 */
export const fontWeights = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
  heavy: '800' as const,
  black: '900' as const,
};

// Inter typeface (loaded in App.tsx via expo-font). Four weights are bundled;
// medium maps to SemiBold and black maps to ExtraBold so every weight token
// resolves to a real loaded face. The global patch in utils/fontPatch.ts maps
// numeric fontWeight values to these families automatically, so most styles
// need no change — these tokens exist for explicit use.
export const fonts = {
  regular: { fontFamily: 'Inter_400Regular' },
  medium: { fontFamily: 'Inter_600SemiBold' },
  semibold: { fontFamily: 'Inter_600SemiBold' },
  bold: { fontFamily: 'Inter_700Bold' },
  heavy: { fontFamily: 'Inter_800ExtraBold' },
  black: { fontFamily: 'Inter_800ExtraBold' },
} as const;

/**
 * Letter-spacing scale. Negative tracking for large display headings,
 * positive wide tracking for uppercase section labels / badges.
 */
export const letterSpacing = {
  tighter: -1,
  tight: -0.5,
  snug: -0.3,
  normal: 0,
  wide: 0.5,
  wider: 0.8,
  widest: 1.2,
};

/**
 * Elevation / shadow scale tuned for a dark AMOLED surface.
 * `glow` family casts a tinted halo instead of a dark drop shadow —
 * use for primary CTAs and active/selected states.
 */
export const shadows = {
  none: {
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  sm: {
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  md: {
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  lg: {
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  glow: {
    shadowColor: colors.primary,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  glowSoft: {
    shadowColor: colors.primary,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  glowSuccess: {
    shadowColor: colors.success,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  glowIndigo: {
    shadowColor: colors.accentIndigo,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
};
