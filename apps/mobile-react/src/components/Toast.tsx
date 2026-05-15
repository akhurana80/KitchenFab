import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

type ToastType = "success" | "error" | "info";
type ToastOptions = { type?: ToastType; text1: string; text2?: string; position?: "top" | "bottom"; visibilityTime?: number };

type ToastContextValue = { show: (opts: ToastOptions) => void };

const ToastContext = createContext<ToastContextValue>({ show: () => {} });

let globalShow: ((opts: ToastOptions) => void) | null = null;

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

  const bgColor = opts.type === "error" ? "#b91c1c" : opts.type === "info" ? "#1e40af" : "#14532d";
  const isBottom = (opts.position ?? "bottom") === "bottom";

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {visible && (
        <Animated.View style={[styles.toast, isBottom ? styles.bottom : styles.top, { backgroundColor: bgColor, opacity }]}>
          <Text style={styles.text1} numberOfLines={1}>{opts.text1}</Text>
          {opts.text2 ? <Text style={styles.text2} numberOfLines={1}>{opts.text2}</Text> : null}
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
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    zIndex: 9998,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 6,
  },
  top: { top: 60 },
  bottom: { bottom: 40 },
  text1: { color: "#fff", fontWeight: "700", fontSize: 14 },
  text2: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 },
});
