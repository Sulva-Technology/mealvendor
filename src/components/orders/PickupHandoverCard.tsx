'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { TonalCard } from '@/src/components/shared/Cards';
import { ordersApi } from '@/src/lib/api/vendor';
import { handoverErrorMessage } from '@/src/lib/handover-errors';
import type { OrderDetail } from '@/src/lib/api/types';

const CODE_LENGTH = 4;

/**
 * Pickup orders: the customer shows the 4-digit code from their order and the vendor enters it
 * here. A correct code completes the order (ready -> delivered).
 */
export function PickupHandoverCard({
  order,
  onHandedOver,
}: {
  order: Pick<OrderDetail, 'id' | 'orderNumber'>;
  onHandedOver: (updated: OrderDetail) => void;
}) {
  const [code, setCode] = useState('');

  const handover = useMutation({
    mutationFn: () => ordersApi.handover(order.id, code),
    onSuccess: (updated) => {
      setCode('');
      onHandedOver(updated);
    },
    onError: () => setCode(''),
  });

  const ready = code.length === CODE_LENGTH && !handover.isPending;

  return (
    <TonalCard className="border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 shadow-sm">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--color-primary)]">
        <KeyRound className="h-4 w-4" /> Hand over to customer
      </div>
      <p className="mb-4 text-sm text-[var(--color-foreground)]">
        Ask the customer for the 4-digit pickup code on their order {order.orderNumber}, then enter it to hand the food over.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) handover.mutate();
        }}
      >
        <label className="sr-only" htmlFor="pickup-code">
          Pickup code
        </label>
        <input
          id="pickup-code"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]*"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          placeholder="••••"
          className="mb-3 w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-3 text-center text-2xl font-semibold tracking-[0.5em] tabular-nums"
        />
        <button
          type="submit"
          disabled={!ready}
          className="w-full rounded-lg bg-[var(--color-primary)] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary)]/90 disabled:opacity-60"
        >
          {handover.isPending ? 'Checking...' : 'Confirm handover'}
        </button>
      </form>
      {handover.isError && (
        <p role="alert" className="mt-3 text-xs text-[var(--color-error)]">
          {handoverErrorMessage(handover.error)}
        </p>
      )}
    </TonalCard>
  );
}
