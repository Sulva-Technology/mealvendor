import { describe, expect, it } from 'vitest';
import { buildSlotInfo, groupBySlot } from './slot-groups';

describe('groupBySlot', () => {
  const info = buildSlotInfo([
    { id: 'a', name: 'Lunch', deliveryTime: '13:00:00' },
    { id: 'b', name: 'Breakfast', deliveryTime: '08:30:00' },
  ]);
  it('groups per date+slot, earliest slot first, newest date first', () => {
    const rows = [
      { id: 1, serviceDate: '2026-12-04', deliverySlotId: 'a' },
      { id: 2, serviceDate: '2026-12-04', deliverySlotId: 'b' },
      { id: 3, serviceDate: '2026-12-04', deliverySlotId: 'a' },
      { id: 4, serviceDate: '2026-12-05', deliverySlotId: 'a' },
      { id: 5, serviceDate: '2026-12-04', deliverySlotId: 'zzz' },
    ];
    const g = groupBySlot(rows, info);
    expect(g.map((x) => [x.serviceDate, x.info.name, x.items.length])).toEqual([
      ['2026-12-05', 'Lunch', 1],
      ['2026-12-04', 'Breakfast', 1],
      ['2026-12-04', 'Lunch', 2],
      ['2026-12-04', 'Slot zzz', 1],
    ]);
  });
});
