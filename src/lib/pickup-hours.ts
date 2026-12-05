/**
 * Pickup hours helpers. The API stores a daily window as 24h "HH:MM" (Africa/Lagos);
 * both set or both empty.
 */
export type PickupHoursResult =
  | { ok: true; opensAt: string | null; closesAt: string | null }
  | { ok: false; error: string };

export function validatePickupHours(opensAt: string, closesAt: string): PickupHoursResult {
  const opens = opensAt.trim();
  const closes = closesAt.trim();
  if (!opens && !closes) return { ok: true, opensAt: null, closesAt: null };
  if (!opens || !closes) {
    return { ok: false, error: 'Set both an opening and a closing time, or clear both.' };
  }
  if (opens >= closes) {
    return { ok: false, error: 'Closing time must be after the opening time.' };
  }
  return { ok: true, opensAt: opens, closesAt: closes };
}

/** "10:00–18:00", or null when the vendor has not set hours. */
export function formatPickupHours(opensAt?: string | null, closesAt?: string | null): string | null {
  return opensAt && closesAt ? `${opensAt}–${closesAt}` : null;
}
