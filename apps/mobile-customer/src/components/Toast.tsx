import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing } from '../theme';

type ToastType = 'success' | 'error' | 'info';

type ToastData = {
  message: string;
  type: ToastType;
  duration?: number;
};

let globalShow: ((data: ToastData) => void) | null = null;

export function showToast(data: ToastData) {
  globalShow?.(data);
}

type ToastConfig = { accent: string; icon: keyof typeof Ionicons.glyphMap };

const typeConfig: Record<ToastType, ToastConfig> = {
  success: { accent: colors.success, icon: 'checkmark-circle' },
  error: { accent: colors.error, icon: 'alert-circle' },
  info: { accent: colors.info, icon: 'information-circle' },
};

const defaultConfig: ToastConfig = { accent: colors.primary, icon: 'information-circle' };

export function ToastProvider() {
  const [current, setCurrent] = useState<ToastData | null>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<ToastData[]>([]);
  const active = useRef(false);

  const showNext = useCallback(() => {
    const next = queue.current.shift();
    if (!next) {
      active.current = false;
      return;
    }
    active.current = true;
    setCurrent(next);
    progress.setValue(0);
    Animated.spring(progress, {
      toValue: 1,
      useNativeDriver: true,
      speed: 18,
      bounciness: 6,
    }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      Animated.timing(progress, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        setCurrent(null);
        setTimeout(showNext, 120);
      });
    }, next.duration ?? 3000);
  }, [progress]);

  useEffect(() => {
    globalShow = (data) => {
      queue.current.push(data);
      if (!active.current) showNext();
    };
    return () => {
      globalShow = null;
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [showNext]);

  if (!current) return null;
  const cfg = typeConfig[current.type] ?? defaultConfig;

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-14, 0],
  });

  return (
    <Animated.View
      style={[styles.container, { opacity: progress, transform: [{ translateY }] }]}
      pointerEvents="none"
    >
      <View style={styles.toast}>
        <View style={[styles.accentBar, { backgroundColor: cfg.accent }]} />
        <Ionicons name={cfg.icon} size={20} color={cfg.accent} style={styles.icon} />
        <Text style={styles.message} numberOfLines={2}>{current.message}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 60,
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 9999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    overflow: 'hidden',
    ...shadows.lg,
  },
  accentBar: {
    width: 4,
    alignSelf: 'stretch',
    borderRadius: radius.full,
  },
  icon: {
    flexShrink: 0,
  },
  message: {
    flex: 1,
    color: colors.text,
    fontWeight: fontWeights.semibold,
    fontSize: 14,
    letterSpacing: letterSpacing.snug,
  },
});
