'use client';

import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/src/lib/api/client';
import { qk, withdrawalsApi } from '@/src/lib/api/vendor';
import { formatNaira } from '@/src/lib/format';
import { TonalCard } from '@/src/components/shared/Cards';

type Notice = { tone: 'success' | 'info' | 'error'; text: string };

function whyBlocked(balance: {
  payoutAccountReady: boolean;
  availableKobo: number;
  minimumKobo: number;
  dailyRemainingKobo: number | null;
}): string {
  if (!balance.payoutAccountReady) {
    return 'An admin-approved payout bank account is required. Add one in Settings.';
  }
  if (balance.availableKobo < balance.minimumKobo) {
    return `Minimum withdrawal is ${formatNaira(balance.minimumKobo)}.`;
  }
  if (balance.dailyRemainingKobo !== null && balance.availableKobo > balance.dailyRemainingKobo) {
    return `This is above your daily limit. You can withdraw up to ${formatNaira(balance.dailyRemainingKobo)} more today; contact support for a larger amount.`;
  }
  return '';
}

/** Lets the vendor send their available earnings straight to their approved bank account. */
export function WithdrawalCard() {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // A ref (not state) so a fast double tap can never start two requests.
  const inFlight = useRef(false);

  const query = useQuery({ queryKey: qk.withdrawalBalance(), queryFn: withdrawalsApi.balance });
  const withdraw = useMutation({
    mutationFn: withdrawalsApi.request,
    onSuccess: (result) => {
      const amount = formatNaira(result.amountKobo);
      setNotice(
        result.status === 'success'
          ? { tone: 'success', text: `${amount} was sent to your bank account.` }
          : { tone: 'info', text: `${amount} is on its way. Follow it in the settlement history below.` },
      );
    },
    onError: (error) => {
      setNotice({
        tone: 'error',
        text:
          error instanceof ApiError
            ? error.message
            : 'We could not confirm the withdrawal. Check settlement history before trying again.',
      });
    },
    onSettled: () => {
      inFlight.current = false;
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: qk.withdrawalBalance() });
      void queryClient.invalidateQueries({ queryKey: qk.settlements() });
    },
  });

  const balance = query.data;
  // Hidden until withdrawals are switched on (or one is still in flight to the bank).
  if (!balance || (!balance.enabled && balance.processingKobo === 0)) return null;

  const submit = () => {
    if (!balance.canWithdraw || inFlight.current) return;
    inFlight.current = true;
    setNotice(null);
    withdraw.mutate();
  };
  const blocked = balance.enabled && !balance.canWithdraw ? whyBlocked(balance) : '';
  const noticeColour =
    notice?.tone === 'error' ? 'text-red-600' : notice?.tone === 'success' ? 'text-green-700' : 'text-[var(--color-muted-foreground)]';

  return (
    <TonalCard className="space-y-4 p-5">
      <div>
        <h2 id="withdrawal-heading" className="text-sm font-medium text-[var(--color-foreground)]">
          Withdraw earnings
        </h2>
        <p className="text-xs text-[var(--color-muted-foreground)]">
          Earnings are withdrawable {Math.round(balance.holdMinutes / 60) >= 1 ? `${Math.round(balance.holdMinutes / 60)}h` : `${balance.holdMinutes}m`} after delivery.
        </p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-[var(--color-muted-foreground)]">Available</dt>
          <dd className="text-lg font-semibold">{formatNaira(balance.availableKobo)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--color-muted-foreground)]">Pending (in hold)</dt>
          <dd className="text-lg font-semibold">{formatNaira(balance.pendingKobo)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--color-muted-foreground)]">On its way to bank</dt>
          <dd className="text-lg font-semibold">{formatNaira(balance.processingKobo)}</dd>
        </div>
      </dl>
      {balance.availableKobo > 0 && balance.withdrawalFeeKobo > 0 && (
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Withdrawing now: {formatNaira(balance.withdrawalFeeKobo)} transfer fee, you receive{' '}
          <span className="font-semibold text-[var(--color-foreground)]">{formatNaira(balance.receiveKobo)}</span>.
        </p>
      )}
      {blocked && <p className="text-sm text-[var(--color-muted-foreground)]">{blocked}</p>}
      {notice && (
        <p role="status" className={`text-sm ${noticeColour}`}>
          {notice.text}
        </p>
      )}
      {balance.canWithdraw &&
        (confirming ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Send {formatNaira(balance.receiveKobo)} to your approved payout account
              {balance.withdrawalFeeKobo > 0 ? ` (${formatNaira(balance.withdrawalFeeKobo)} transfer fee deducted)` : ''}?
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={submit}
                disabled={withdraw.isPending}
                className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {withdraw.isPending ? 'Submitting…' : 'Confirm withdrawal'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={withdraw.isPending}
                className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white"
          >
            Withdraw available balance
          </button>
        ))}
    </TonalCard>
  );
}
