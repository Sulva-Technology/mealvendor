/**
 * Group rows by service date + delivery slot, ordered the way the admin
 * dashboard does: soonest slot time first, unknown slots last.
 */
export interface SlotInfo {
  name: string;
  /** "HH:MM" delivery time, or '' when unknown. */
  time: string;
  /** Sortable "HH:MM"; unknown slots sort last. */
  sort: string;
}

export interface SlotGroup<T> {
  key: string;
  serviceDate: string;
  slotId: string | null;
  info: SlotInfo;
  items: T[];
}

export interface SlotLike {
  id: string;
  name: string;
  deliveryTime: string;
}

export function buildSlotInfo(
  slots: SlotLike[],
  fallbackNames: Record<string, string | undefined> = {},
): (id: string | null | undefined) => SlotInfo {
  const map = new Map(slots.map((s) => [s.id, s]));
  return (id) => {
    if (!id) return { name: 'No delivery slot', time: '', sort: '99:99' };
    const s = map.get(id);
    if (s) return { name: s.name, time: s.deliveryTime.slice(0, 5), sort: s.deliveryTime.slice(0, 5) };
    return { name: fallbackNames[id] || `Slot ${id.slice(0, 8)}`, time: '', sort: '98:98' };
  };
}

export function groupBySlot<T extends { serviceDate: string; deliverySlotId?: string | null }>(
  items: T[],
  slotInfo: (id: string | null | undefined) => SlotInfo,
  fallbackNameOf?: (item: T) => string | undefined,
): SlotGroup<T>[] {
  const groups = new Map<string, SlotGroup<T>>();
  for (const item of items) {
    const slotId = item.deliverySlotId ?? null;
    const key = `${item.serviceDate}:${slotId ?? 'none'}`;
    let g = groups.get(key);
    if (!g) {
      const info = slotInfo(slotId);
      const fallback = fallbackNameOf?.(item);
      g = {
        key,
        serviceDate: item.serviceDate,
        slotId,
        info: fallback && !info.time && slotId ? { ...info, name: fallback } : info,
        items: [],
      };
      groups.set(key, g);
    }
    g.items.push(item);
  }
  // Newest service date first, then earliest slot within the day.
  return Array.from(groups.values()).sort(
    (a, b) => b.serviceDate.localeCompare(a.serviceDate) || a.info.sort.localeCompare(b.info.sort),
  );
}
