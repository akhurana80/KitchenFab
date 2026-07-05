import type { UserProfile } from '../api';

/**
 * Whether the customer's Veg Mode is active right now.
 * Active when dietary_pref === 'veg' AND today is one of the selected veg_days
 * (null/empty veg_days = every day). Weekday indices are 0=Mon .. 6=Sun.
 */
export function isVegModeActive(profile?: UserProfile | null): boolean {
  if (!profile || profile.dietary_pref !== 'veg') return false;
  const days = profile.veg_days;
  if (!days || days.length === 0) return true;
  const monIdx = (new Date().getDay() + 6) % 7; // JS 0=Sun..6=Sat -> 0=Mon..6=Sun
  return days.includes(monIdx);
}

/** Restrict discovery to pure-veg restaurants (only meaningful while Veg Mode is active). */
export function vegOnlyRestaurantsActive(profile?: UserProfile | null): boolean {
  return isVegModeActive(profile) && !!profile?.veg_only_restaurants;
}
