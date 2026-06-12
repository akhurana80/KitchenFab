import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors, fontWeights, letterSpacing, spacing, typography } from '../../theme';
import { Button, ButtonProps } from './Button';
import { FadeSlideIn } from './FadeSlideIn';

export interface EmptyStateProps {
  /** Icon element (e.g. <Ionicons .../>) or an emoji string. */
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  /** Optional CTA — pass Button props (label, onPress, etc). */
  cta?: Pick<ButtonProps, 'label' | 'onPress' | 'variant' | 'leftIcon' | 'loading'>;
  /** Tint for the circular icon container. Defaults to brand amber. */
  tint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Premium empty state: icon inside a soft layered circular tint,
 * title + subtitle hierarchy and an optional CTA button.
 */
export function EmptyState({ icon, title, subtitle, cta, tint = colors.primary, style }: EmptyStateProps) {
  return (
    <FadeSlideIn style={[styles.container, style]}>
      <View style={[styles.haloOuter, { backgroundColor: fade(tint, 0.06) }]}>
        <View style={[styles.haloInner, { backgroundColor: fade(tint, 0.12), borderColor: fade(tint, 0.25) }]}>
          {typeof icon === 'string' ? <Text style={styles.emoji}>{icon}</Text> : icon}
        </View>
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {cta ? (
        <Button
          variant={cta.variant ?? 'primary'}
          label={cta.label}
          onPress={cta.onPress}
          leftIcon={cta.leftIcon}
          loading={cta.loading}
          style={styles.cta}
        />
      ) : null}
    </FadeSlideIn>
  );
}

function fade(color: string, alpha: number): string {
  if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    let hex = color.slice(1);
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return color;
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: spacing.xxxl + spacing.lg,
    paddingHorizontal: spacing.xxl,
  },
  haloOuter: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
  },
  haloInner: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  emoji: { fontSize: 36 },
  title: {
    ...typography.lg,
    color: colors.text,
    fontWeight: fontWeights.heavy,
    letterSpacing: letterSpacing.snug,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.sm,
    color: colors.textSub,
    textAlign: 'center',
    marginTop: spacing.sm,
    maxWidth: 280,
  },
  cta: { marginTop: spacing.xl, minWidth: 180 },
});

export default EmptyState;
