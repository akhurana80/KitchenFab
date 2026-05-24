import { useCallback, useState } from "react";
import { Alert } from "react-native";

export const TEAL = "#0f766e";

export function formatCurrency(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

export function titleCase(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

export function fmtTs(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleString([], {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtDate(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts as string;
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

export function timeAgo(ts: string | null | undefined): string {
  if (!ts) return "—";
  const diff = Date.now() - new Date(ts).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function orderStatusColor(status: string): string {
  const map: Record<string, string> = {
    pending: "#f59e0b",
    accepted: "#3b82f6",
    preparing: "#8b5cf6",
    ready: "#06b6d4",
    picked_up: "#0ea5e9",
    out_for_delivery: "#10b981",
    delivered: "#22c55e",
    cancelled: "#ef4444",
    refunded: "#f87171",
  };
  return map[status] ?? "#6b7280";
}

export function useOperation() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T>(label: string, work: () => Promise<T>): Promise<T | null> => {
    setError(null);
    setLoading(true);
    try {
      return await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unexpected error.";
      setError(message);
      Alert.alert(label + " failed", message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, error, run };
}
