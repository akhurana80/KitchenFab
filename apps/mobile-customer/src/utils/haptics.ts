// Safe wrapper — silently no-ops if expo-haptics is not yet installed.
// Run `npm install && expo run:ios` to activate.

export function lightImpact(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const H = require('expo-haptics');
    H.impactAsync(H.ImpactFeedbackStyle.Light);
  } catch {}
}

export function successFeedback(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const H = require('expo-haptics');
    H.notificationAsync(H.NotificationFeedbackType.Success);
  } catch {}
}

export function errorFeedback(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const H = require('expo-haptics');
    H.notificationAsync(H.NotificationFeedbackType.Error);
  } catch {}
}
