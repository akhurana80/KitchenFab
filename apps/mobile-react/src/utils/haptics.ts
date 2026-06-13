/**
 * Thin, crash-safe wrappers around expo-haptics.
 *
 * Every helper is fire-and-forget and swallows errors so haptics can never
 * break a flow (e.g. on web, simulators or devices with haptics disabled).
 */
import * as Haptics from "expo-haptics";

/** Light tap — buttons, chips, list row presses. */
export function light(): void {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {}
}

/** Medium tap — primary actions (accept order, advance status). */
export function medium(): void {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {}
}

/** Heavy tap — high-urgency alerts (new incoming order). */
export function heavy(): void {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  } catch {}
}

/** Selection tick — tab switches, segmented controls, toggles, pickers. */
export function selection(): void {
  try {
    Haptics.selectionAsync().catch(() => {});
  } catch {}
}

/** Success notification — order accepted, saved, payout requested. */
export function success(): void {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {}
}

/** Warning notification — confirmations, pending states. */
export function warning(): void {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  } catch {}
}

/** Error notification — declines, failures, destructive actions. */
export function error(): void {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  } catch {}
}

export const haptics = { light, medium, heavy, selection, success, warning, error };
export default haptics;
