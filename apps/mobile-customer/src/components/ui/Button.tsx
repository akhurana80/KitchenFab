import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing } from '../../theme';
import { PressableScale, PressableScaleProps } from './PressableScale';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableScaleProps, 'children'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Optional element (e.g. an Ionicons icon) rendered before the label. */
  leftIcon?: React.ReactNode;
  /** Optional element rendered after the label. */
  rightIcon?: React.ReactNode;
  /** Stretch to fill the row. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

const SIZE_STYLES: Record<ButtonSize, { container: ViewStyle; text: TextStyle }> = {
  sm: {
    container: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.sm, minHeight: 34 },
    text: { fontSize: 13 },
  },
  md: {
    container: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.md, minHeight: 44 },
    text: { fontSize: 15 },
  },
  lg: {
    container: { paddingVertical: spacing.lg, paddingHorizontal: spacing.xl, borderRadius: radius.lg, minHeight: 54 },
    text: { fontSize: 16 },
  },
};

const VARIANT_STYLES: Record<ButtonVariant, { container: ViewStyle; text: TextStyle; spinner: string }> = {
  primary: {
    container: { backgroundColor: colors.primary, ...shadows.glowSoft },
    text: { color: colors.onPrimary },
    spinner: colors.onPrimary,
  },
  secondary: {
    container: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.borderStrong },
    text: { color: colors.text },
    spinner: colors.text,
  },
  ghost: {
    container: { backgroundColor: 'transparent' },
    text: { color: colors.primary },
    spinner: colors.primary,
  },
  danger: {
    container: { backgroundColor: colors.error },
    text: { color: colors.onDark },
    spinner: colors.onDark,
  },
};

/**
 * Premium app button. Press-scale + optional haptic via PressableScale,
 * loading state with inline spinner, four variants, three sizes.
 */
export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  style,
  textStyle,
  disabled,
  haptic = true,
  ...rest
}: ButtonProps) {
  const v = VARIANT_STYLES[variant];
  const s = SIZE_STYLES[size];
  const isDisabled = disabled || loading;

  return (
    <PressableScale
      {...rest}
      haptic={haptic}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.base, s.container, v.container, fullWidth ? styles.fullWidth : null, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.spinner} style={styles.spinner} />
      ) : leftIcon ? (
        <View style={styles.icon}>{leftIcon}</View>
      ) : null}
      <Text style={[styles.text, s.text, v.text, textStyle]} numberOfLines={1}>
        {label}
      </Text>
      {rightIcon && !loading ? <View style={styles.icon}>{rightIcon}</View> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  fullWidth: { alignSelf: 'stretch' },
  text: {
    fontWeight: fontWeights.heavy,
    letterSpacing: letterSpacing.snug,
  },
  spinner: { marginRight: 2 },
  icon: { alignItems: 'center', justifyContent: 'center' },
});

export default Button;
