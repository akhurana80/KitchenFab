/**
 * KREW central design system.
 *
 * Single source of truth for colors, spacing, radii, typography and shadows.
 * Screens may keep short local aliases (e.g. `const RED = colors.danger`)
 * but every raw hex must trace back to this file.
 */
import { Platform, TextStyle, ViewStyle } from "react-native";

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

export const colors = {
  // Neutral surfaces (darkest → lightest)
  bg: "#0A0A0A",
  surface: "#141414",
  card: "#1E1E1E",
  cardAlt: "#1A1A1A",
  inset: "#0F0F0F",
  border: "#1E1E1E",
  borderLight: "#2A2A2A",
  borderStrong: "#3A3A3C",

  // Text
  text: "#FFFFFF",
  sub: "#8E8E93",
  muted: "#636366",
  faint: "#48484A",

  // Status / semantic
  success: "#34C759",
  successAlt: "#30D158",
  pending: "#FF9F0A",
  warning: "#FF9F0A",
  preparing: "#BF5AF2",
  ready: "#34C759",
  error: "#FF3B30",
  danger: "#FF3B30",
  info: "#0A84FF",
  purple: "#BF5AF2",
  teal: "#32D74B",

  // Brand
  brand: "#E23744",
  brandAlt: "#FF6B35",

  // Overlays
  backdrop: "rgba(0,0,0,0.7)",
  backdropHeavy: "rgba(0,0,0,0.85)",
} as const;

/** Per-role accent colors used for highlights, glows and active states. */
export const roleAccent = {
  restaurant: colors.brand,
  driver: colors.info,
  customer: colors.brandAlt,
  admin: colors.purple,
  superAdmin: colors.purple,
  deliveryAdmin: colors.teal,
} as const;

export type RoleKey = keyof typeof roleAccent;

/** Resolve a server-side role string ("super_admin") to its accent color. */
export function accentForRole(role?: string | null): string {
  switch (role) {
    case "restaurant": return roleAccent.restaurant;
    case "driver": return roleAccent.driver;
    case "customer": return roleAccent.customer;
    case "admin": return roleAccent.admin;
    case "super_admin": return roleAccent.superAdmin;
    case "delivery_admin": return roleAccent.deliveryAdmin;
    default: return colors.sub;
  }
}

/** Append a hex alpha to a 6-digit hex color, e.g. alpha(colors.success, "20"). */
export function alpha(hex: string, a: string): string {
  return hex + a;
}

// ---------------------------------------------------------------------------
// Spacing & radii
// ---------------------------------------------------------------------------

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 14,
  xl: 16,
  xxl: 20,
  sheet: 24,
  pill: 999,
} as const;

// ---------------------------------------------------------------------------
// Typography
// ---------------------------------------------------------------------------

export const type = {
  /** Large screen heading — negative tracking for a premium feel. */
  hero: {
    fontSize: 28,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.8,
  } as TextStyle,
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.5,
  } as TextStyle,
  heading: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
    letterSpacing: -0.3,
  } as TextStyle,
  body: {
    fontSize: 14,
    fontWeight: "400",
    color: colors.text,
    letterSpacing: 0,
  } as TextStyle,
  sub: {
    fontSize: 13,
    fontWeight: "400",
    color: colors.sub,
    letterSpacing: 0,
  } as TextStyle,
  caption: {
    fontSize: 11,
    fontWeight: "500",
    color: colors.muted,
    letterSpacing: 0.2,
  } as TextStyle,
  /** Uppercase micro label — used by SectionLabel. */
  label: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.muted,
    letterSpacing: 1.5,
    textTransform: "uppercase",
  } as TextStyle,
  /** Big stat numbers — tabular-feel via tightened tracking. */
  stat: {
    fontSize: 30,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  } as TextStyle,
} as const;

// ---------------------------------------------------------------------------
// Shadows / elevation
// ---------------------------------------------------------------------------

export const shadows = {
  sm: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  } as ViewStyle,
  md: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
    elevation: 5,
  } as ViewStyle,
  lg: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 9,
  } as ViewStyle,
  /** Soft colored glow — pass a status / accent color. */
  glow(color: string): ViewStyle {
    return {
      shadowColor: color,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: Platform.OS === "ios" ? 0.45 : 0.6,
      shadowRadius: 12,
      elevation: 7,
    };
  },
} as const;

export const theme = { colors, roleAccent, spacing, radius, type, shadows, alpha, accentForRole };
export default theme;
