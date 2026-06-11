// Safe wrappers — silently no-op if expo-haptics is unavailable
// (e.g. web, simulator without haptic engine, or module not installed).

function getHaptics(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-haptics');
  } catch {
    return null;
  }
}

/** Very light tick — use for selection changes (tabs, filters, pickers, toggles). */
export function selectionTap(): void {
  try {
    const H = getHaptics();
    H?.selectionAsync();
  } catch {}
}

/** Light tap — use for button presses, quantity steppers, add-to-cart. */
export function lightImpact(): void {
  try {
    const H = getHaptics();
    H?.impactAsync(H.ImpactFeedbackStyle.Light);
  } catch {}
}

/** Medium thunk — use for significant actions (copy, milestone reached). */
export function mediumImpact(): void {
  try {
    const H = getHaptics();
    H?.impactAsync(H.ImpactFeedbackStyle.Medium);
  } catch {}
}

/** Success notification — order placed, coupon applied, payment success. */
export function successFeedback(): void {
  try {
    const H = getHaptics();
    H?.notificationAsync(H.NotificationFeedbackType.Success);
  } catch {}
}

/** Warning notification — destructive confirmations, soft errors. */
export function warningFeedback(): void {
  try {
    const H = getHaptics();
    H?.notificationAsync(H.NotificationFeedbackType.Warning);
  } catch {}
}

/** Error notification — failed actions, validation errors. */
export function errorFeedback(): void {
  try {
    const H = getHaptics();
    H?.notificationAsync(H.NotificationFeedbackType.Error);
  } catch {}
}
