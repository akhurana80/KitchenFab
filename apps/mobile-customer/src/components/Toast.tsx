import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../theme';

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

const typeConfig: Record<ToastType, { bg: string; icon: string }> = {
  success: { bg: colors.success, icon: '✓' },
  error: { bg: colors.error, icon: '✕' },
  info: { bg: colors.info, icon: 'i' },
};

export function ToastProvider() {
  const [current, setCurrent] = useState<ToastData | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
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
    opacity.setValue(0);
    Animated.spring(opacity, { toValue: 1, useNativeDriver: true, speed: 20 }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => {
        setCurrent(null);
        setTimeout(showNext, 120);
      });
    }, next.duration ?? 3000);
  }, [opacity]);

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
  const cfg = typeConfig[current.type];

  return (
    <Animated.View style={[styles.container, { opacity }]} pointerEvents="none">
      <View style={[styles.toast, { backgroundColor: cfg.bg }]}>
        <View style={styles.icon}>
          <Text style={styles.iconText}>{cfg.icon}</Text>
        </View>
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
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  icon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  message: { flex: 1, color: '#fff', fontWeight: '600', fontSize: 14 },
});
