'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authApi } from '@/src/lib/api/vendor';
import { useAuthStore } from '@/src/lib/auth/session';

const UNUSABLE_LINK = 'This link may have already been used or may have expired. If you already confirmed your email, sign in. Otherwise, request a new confirmation email.';
const SIGN_IN_FAILED = 'We could not sign you in from this link. Please sign in again.';

export default function AuthCallbackPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const initialized = useRef(false);
  const [tokenHash, setTokenHash] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canResend, setCanResend] = useState(false);
  const [email, setEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');

  const finishSignIn = useCallback(async (path: string, payload: object) => {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const json = await response.json().catch(() => null);
    if (response.ok && json?.data?.authed) {
      setSession({ authed: true, user: json.data.user ?? null, vendorId: json.data.vendorId ?? null });
      router.replace('/');
      return null;
    }
    return response.status;
  }, [router, setSession]);

  useEffect(() => {
    function readLink() {
      const { hash, search, pathname } = window.location;
      const params = new URLSearchParams(hash.slice(1) || search);
      if (hash || search) window.history.replaceState(null, '', pathname);
      setError(null);
      setTokenHash(null);
      setCanResend(false);
      setResendMessage('');

      const confirmationToken = params.get('token_hash');
      if (confirmationToken) {
        // Email scanners can open the page without redeeming the one-time token.
        setTokenHash(confirmationToken);
        return;
      }
      if (params.has('error') || params.has('error_code')) {
        const mayBeUsed = params.get('error_code') === 'otp_expired';
        setError(mayBeUsed ? UNUSABLE_LINK : SIGN_IN_FAILED);
        setCanResend(mayBeUsed);
        return;
      }

      // Keep support for previously sent emails and other implicit redirects.
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      if (accessToken && refreshToken) {
        const expiresIn = Number(params.get('expires_in')) || 0;
        void finishSignIn('/api/auth/callback', { accessToken, refreshToken, expiresIn })
          .then((status) => { if (status !== null) setError(SIGN_IN_FAILED); })
          .catch(() => setError(SIGN_IN_FAILED));
        return;
      }

      setError('This link is missing confirmation information. Open the link from your email again or sign in.');
    }

    // Preserve the parsed result if React repeats the effect after URL cleanup.
    if (!initialized.current) {
      initialized.current = true;
      readLink();
    }
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, [finishSignIn]);

  async function confirmEmail() {
    if (!tokenHash || confirming) return;
    setConfirming(true);
    setError(null);
    try {
      const status = await finishSignIn('/api/auth/confirm-email', { tokenHash });
      if (status === null) {
        setTokenHash(null);
      } else if (status === 400 || status === 410) {
        setTokenHash(null);
        setError(UNUSABLE_LINK);
        setCanResend(true);
      } else if (status === 403) {
        setTokenHash(null);
        setError('We could not confirm this account. Try signing in or contact support.');
      } else {
        setError('We could not confirm your email right now. Please try again.');
      }
    } catch {
      setError('We could not reach the server. Please try again.');
    } finally {
      setConfirming(false);
    }
  }

  async function resendConfirmation(event: React.FormEvent) {
    event.preventDefault();
    if (resending) return;
    setResending(true);
    setResendMessage('');
    try {
      await authApi.resendConfirmation(email.trim());
      setResendMessage('If your email still needs confirming, check your inbox and spam folder for a new link.');
    } catch {
      setResendMessage('We could not request a new email. Please try again in a moment.');
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-background)] p-4">
      <div className="w-full max-w-sm space-y-6 glass p-8 rounded-[var(--radius-xl)] shadow-lg text-center">
        <Image
          src="/logo.png"
          alt="Meal Direct"
          width={64}
          height={64}
          priority
          className="mx-auto h-16 w-16 rounded-3xl shadow-sm"
        />
        {tokenHash && (
          <div className="space-y-3">
            <h1 className="text-xl font-semibold">Confirm your email</h1>
            <p className="text-sm text-[var(--color-muted-foreground)]">Confirm your email to finish setting up your vendor account.</p>
            <button
              type="button"
              onClick={confirmEmail}
              disabled={confirming}
              className="w-full rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {confirming ? 'Confirming…' : 'Confirm email'}
            </button>
          </div>
        )}
        {error && (
          <>
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-[var(--color-error)]/20 bg-[var(--color-error)]/10 p-3 text-left text-sm text-[var(--color-error)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {canResend && (
              <form onSubmit={resendConfirmation} className="space-y-2 text-left">
                <label htmlFor="confirmation-email" className="text-sm font-medium">Email address</label>
                <input
                  id="confirmation-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
                />
                <button type="submit" disabled={resending} className="text-sm font-medium text-[var(--color-primary)] hover:underline disabled:opacity-50">
                  {resending ? 'Resending…' : 'Resend confirmation email'}
                </button>
                {resendMessage && <p role="status" className="text-sm text-[var(--color-muted-foreground)]">{resendMessage}</p>}
              </form>
            )}
            <Link
              href="/login"
              className="inline-flex w-full justify-center py-2.5 px-4 rounded-lg shadow-sm text-sm font-medium text-white bg-[var(--color-primary)] hover:bg-[var(--color-primary)]/90 transition-all"
            >
              Back to sign in
            </Link>
          </>
        )}
        {!tokenHash && !error && (
          <div className="flex flex-col items-center gap-3 text-[var(--color-muted-foreground)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--color-primary)]" />
            <p className="text-sm">Signing you in…</p>
          </div>
        )}
      </div>
    </div>
  );
}
