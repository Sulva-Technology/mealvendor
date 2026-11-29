import { afterEach, describe, expect, it, vi } from 'vitest';
import { inventoryApi } from '@/src/lib/api/vendor';
import { inventoryAdjustUndoAction, inventorySetUndoAction } from './useAiUndo';

afterEach(() => vi.restoreAllMocks());

describe('assistant inventory undo', () => {
  it.each([7, -7])('reverses the applied adjustment of %i units', async (adjustmentQuantity) => {
    const adjust = vi.spyOn(inventoryApi, 'adjust').mockImplementation(async () => ({
      id: 'lunch-stock',
    }) as Awaited<ReturnType<typeof inventoryApi.adjust>>);
    const action = inventoryAdjustUndoAction({
      inventoryId: 'lunch-stock', itemName: 'Jollof', adjustmentQuantity,
    });

    await action.undo();

    expect(adjust).toHaveBeenCalledWith('lunch-stock', expect.objectContaining({
      adjustmentQuantity: -adjustmentQuantity,
    }));
  });

  it('uses the version returned by the applied stock change', async () => {
    const update = vi.spyOn(inventoryApi, 'update').mockImplementation(async () => ({
      id: 'lunch-stock',
    }) as Awaited<ReturnType<typeof inventoryApi.update>>);
    const action = inventorySetUndoAction({
      inventoryId: 'lunch-stock', itemName: 'Jollof', beforeQuantity: 12, appliedVersion: 4,
    });

    await action.undo();

    expect(update).toHaveBeenCalledWith('lunch-stock', { quantityTotal: 12, expectedVersion: 4 });
  });
});
