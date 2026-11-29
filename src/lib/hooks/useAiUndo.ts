'use client';

import { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { inventoryApi, menuApi, qk } from '@/src/lib/api/vendor';

/** A reversible action pushed onto the per-session undo stack. */
export interface UndoAction {
  id: string;
  label: string;
  /** Runs the reversal. Throws on failure; caller surfaces the error. */
  undo: () => Promise<void>;
}

/**
 * Manages a short-lived undo stack for AI-applied changes.
 * Not persisted — survives only while the component is mounted.
 */
export function useAiUndo(opts: {
  queryClient: ReturnType<typeof useQueryClient>;
  date: string;
}) {
  const { queryClient, date } = opts;
  const [stack, setStack] = useState<UndoAction[]>([]);

  const push = useCallback((action: UndoAction) => {
    setStack((prev) => [action, ...prev].slice(0, 50));
  }, []);

  const remove = useCallback((id: string) => {
    setStack((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const undo = useMutation({
    mutationFn: (action: UndoAction) => action.undo(),
    onSuccess: (_data, action) => {
      remove(action.id);
      queryClient.invalidateQueries({ queryKey: qk.menuItems() });
      queryClient.invalidateQueries({ queryKey: qk.inventory(date) });
    },
  });

  return { stack, push, runUndo: undo.mutate, undoError: undo.error, undoPending: undo.isPending };
}

export function priceUndoAction({
  menuItemId,
  itemName,
  beforePriceKobo,
}: {
  menuItemId: string;
  itemName: string;
  beforePriceKobo: number;
}): UndoAction {
  return {
    id: crypto.randomUUID(),
    label: `Undo price change for ${itemName}`,
    undo: async () => {
      await menuApi.update(menuItemId, { priceKobo: beforePriceKobo });
    },
  };
}

export function inventorySetUndoAction({
  inventoryId,
  itemName,
  beforeQuantity,
  appliedVersion,
}: {
  inventoryId: string;
  itemName: string;
  beforeQuantity: number;
  appliedVersion: number;
}): UndoAction {
  return {
    id: crypto.randomUUID(),
    label: `Undo stock set for ${itemName}`,
    undo: async () => {
      await inventoryApi.update(inventoryId, {
        quantityTotal: beforeQuantity,
        expectedVersion: appliedVersion,
      });
    },
  };
}

export function inventoryAdjustUndoAction({
  inventoryId,
  itemName,
  adjustmentQuantity,
}: {
  inventoryId: string;
  itemName: string;
  adjustmentQuantity: number;
}): UndoAction {
  return {
    id: crypto.randomUUID(),
    label: `Undo stock adjust for ${itemName}`,
    undo: async () => {
      await inventoryApi.adjust(inventoryId, {
        adjustmentQuantity: -adjustmentQuantity,
        reason: 'Undo AI assistant change',
        metadata: { source: 'vendor_ai_assistant_undo' },
      });
    },
  };
}

export function menuCreateUndoAction({
  menuItemId,
  itemName,
}: {
  menuItemId: string;
  itemName: string;
}): UndoAction {
  return {
    id: crypto.randomUUID(),
    label: `Undo created item ${itemName}`,
    undo: async () => {
      await menuApi.deactivate(menuItemId);
    },
  };
}

export function menuStatusUndoAction({
  menuItemId,
  itemName,
  beforeActive,
}: {
  menuItemId: string;
  itemName: string;
  beforeActive: boolean;
}): UndoAction {
  return {
    id: crypto.randomUUID(),
    label: `Undo status change for ${itemName}`,
    undo: async () => {
      if (beforeActive) await menuApi.activate(menuItemId);
      else await menuApi.deactivate(menuItemId);
    },
  };
}
