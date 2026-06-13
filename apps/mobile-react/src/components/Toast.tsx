import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadows, alpha } from "../theme";

type ToastType = "success" | "error" | "info";
type ToastOptions = { type?: ToastType; text1: string; text2?: string; position?: "top" | "bottom"; visibilityTime?: number };

type ToastContextValue = { show: (opts: ToastOptions) => void };

const ToastContext = createContext<ToastContextValue>({ show: () => {} });

let globalShow: ((opts: ToastOptions) => void) | null = null;

const TOAST_META: Record<ToastType, { color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  success: { color: colors.success, icon: "checkmark-circle" },
  error:   { color: colors.danger,  icon: "alert-circle" },
  info:    { color: colors.info,    icon: "information-circle" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [opts, setOpts] = useState<ToastOptions>({ text1: "" });
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((options: ToastOptions) => {
    if (timer.current) clearTimeout(timer.current);
    setOpts(options);
    setVisible(true);
    Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    timer.current = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setVisible(false));
    }, options.visibilityTime ?? 3000);
  }, [opacity]);

  useEffect(() => {
    globalShow = show;
    return () => { globalShow = null; };
  }, [show]);

  const meta = TOAST_META[opts.type ?? "success"];
  const isBottom = (opts.position ?? "bottom") === "bottom";

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {visible && (
        <Animated.View
          style={[
            styles.toast,
            isBottom ? styles.bottom : styles.top,
            { borderColor: alpha(meta.color, "40"), opacity },
          ]}
        >
          {/* Left accent bar by type */}
          <View style={[styles.accent, { backgroundColor: meta.color }]} />
          <View style={[styles.iconWrap, { backgroundColor: alpha(meta.color, "1A") }]}>
            <Ionicons name={meta.icon} size={18} color={meta.color} />
          </View>
          <View style={styles.textCol}>
            <Text style={styles.text1} numberOfLines={1}>{opts.text1}</Text>
            {opts.text2 ? <Text style={styles.text2} numberOfLines={1}>{opts.text2}</Text> : null}
          </View>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export const Toast = {
  show: (opts: ToastOptions) => {
    if (globalShow) globalShow(opts);
  },
};

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingRight: 16,
    paddingVertical: 12,
    gap: 10,
    overflow: "hidden",
    zIndex: 9998,
    ...shadows.lg,
  },
  accent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 13,
  },
  textCol: { flex: 1 },
  top: { top: 60 },
  bottom: { bottom: 40 },
  text1: { color: colors.text, fontWeight: "700", fontSize: 14, letterSpacing: -0.2 },
  text2: { color: colors.sub, fontSize: 12, marginTop: 2 },
});
