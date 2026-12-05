'use client';

import React, { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { notificationsApi } from '@/src/lib/api/vendor';
import {
  getBrowserPushReadiness,
  getCurrentPushToken,
  requestPushToken,
} from '@/src/lib/push-notifications';

const DISMISS_KEY = 'md:vendor-order-alerts-dismissed';

/**
 * Makes sure a vendor actually receives "new paid order" pushes.
 *
 * The backend only sends when (a) a device token is registered and (b) the
 * account-level push_enabled preference is true (default false). Browsers also
 * require a user gesture to grant permission, so we:
 *  - silently re-register the token on every app open when permission is already
 *    granted (FCM tokens rotate; the endpoint is an idempotent upsert), and
 *  - otherwise show a one-tap banner to turn order alerts on.
 */
export function OrderAlertsPrompt() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const readiness = getBrowserPushReadiness();
      if (!readiness.ready) return;
      if (Notification.permission === 'granted') {
        try {
          const token = await getCurrentPushToken();
          if (token) {
            await notificationsApi.registerDeviceToken({ token, platform: 'web' });
            await notificationsApi.updatePreferences({ pushEnabled: true });
          }
        } catch {
          // Best-effort; Settings → Push Notifications shows the real state.
        }
        return;
      }
      if (Notification.permission === 'default' && !localStorage.getItem(DISMISS_KEY) && !cancelled) {
        setVisible(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible) return null;

  const enable = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await requestPushToken();
      await notificationsApi.registerDeviceToken({ token, platform: 'web' });
      await notificationsApi.updatePreferences({ pushEnabled: true });
      setVisible(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Order alerts"
      className="flex items-start gap-3 rounded-lg border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5 px-4 py-3"
    >
      <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-primary)]" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--color-foreground)]">Get notified the moment an order is placed</p>
        <p className="text-xs text-[var(--color-muted-foreground)]">Turn on push alerts so you never miss a new paid order.</p>
        {error && <p className="mt-1 text-xs text-[var(--color-error)]">{error}</p>}
      </div>
      <button
        onClick={enable}
        disabled={busy}
        className="rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
      >
        {busy ? 'Enabling...' : 'Turn on'}
      </button>
      <button onClick={dismiss} aria-label="Dismiss" className="text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
